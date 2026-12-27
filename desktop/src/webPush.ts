// Mitteilungen auf dem gesperrten Handy (Web Push, RFC 8291 und 8292). Lenzo verschlüsselt sie selbst für genau dieses Handy
// und schickt sie direkt an den Dienst des Handys (Apple, Google, Mozilla). Der sieht nur, dass etwas kommt, nicht was.
import { b64, unb64 } from "./liveTeam";
import { hkdf } from "./phoneLine";

const subtle = globalThis.crypto.subtle, enc = new TextEncoder();
export interface Sub { endpoint: string; p256dh: string; auth: string }
export interface Vapid { pub: string; priv: JsonWebKey }
export interface Push { endpoint: string; auth: string; body: string }
/** Wer die Mitteilung schickt. Verlangt der Standard; bewusst ohne persönliche Angaben. */
const SENDER = "https://lenzo-ai.vercel.app";

export async function newVapid(): Promise<Vapid> {
  const k = await subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
  return { pub: b64(await subtle.exportKey("raw", k.publicKey)), priv: await subtle.exportKey("jwk", k.privateKey) };
}
const join = (...parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };

export async function seal(sub: Sub, text: string): Promise<Uint8Array> {
  const theirs = unb64(sub.p256dh), EC = { name: "ECDH", namedCurve: "P-256" };
  const mine = await subtle.generateKey(EC, true, ["deriveBits"]) as CryptoKeyPair, pub = new Uint8Array(await subtle.exportKey("raw", mine.publicKey));
  const shared = new Uint8Array(await subtle.deriveBits({ name: "ECDH", public: await subtle.importKey("raw", theirs, EC, false, []) }, mine.privateKey, 256));
  const ikm = new Uint8Array(await hkdf(shared, unb64(sub.auth), join(enc.encode("WebPush: info\0"), theirs, pub), 32));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await subtle.importKey("raw", await hkdf(ikm, salt, "Content-Encoding: aes128gcm\0", 16), "AES-GCM", false, ["encrypt"]);
  const iv = new Uint8Array(await hkdf(ikm, salt, "Content-Encoding: nonce\0", 12));
  // Die 2 am Ende heisst: letztes Stück
  const data = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv }, key, join(enc.encode(text), new Uint8Array([2]))));
  return join(salt, new Uint8Array([0, 0, 16, 0, pub.length]), pub, data);
}
export async function pushFor(sub: Sub, vapid: Vapid, text: string, now = Date.now()): Promise<Push> {
  const part = (v: unknown) => b64(enc.encode(JSON.stringify(v)));
  const head = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: new URL(sub.endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: SENDER })}`;
  const key = await subtle.importKey("jwk", vapid.priv, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const jwt = `${head}.${b64(await subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(head)))}`;
  return { endpoint: sub.endpoint, auth: `vapid t=${jwt}, k=${vapid.pub}`, body: b64(await seal(sub, text)) };
}
