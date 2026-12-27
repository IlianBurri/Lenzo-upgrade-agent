// Leitung zwischen Handy und Laptop: Kopplung, Verschlüsselung und die Verbindung zum Vermittler (relay/mailbox.mjs).
// Läuft auf beiden Seiten (Lenzo und die Handy-Seite in desktop/handy), darum ohne alles, was nur eine davon hat.
//
// Kopplung: Lenzo zeigt einen Code (QR oder zum Abtippen). Daraus entstehen der Treffpunkt beim Vermittler und ein
// Geheimnis, mit dem sich beide ausweisen. Dann tauschen sie frische Schlüssel (ECDH P-256). Der Code selbst schützt also
// keine Inhalte: wer ihn später findet, kann damit nichts mehr lesen.
// Danach: jedes Handy hat seinen eigenen Raum und Schlüssel. Jede Richtung hat einen eigenen Schlüssel, und jede Nachricht
// ist fest an ihr Fach oder ihre Nummer gebunden. Vertauschen oder Verändern fällt darum auf.
import { b64, unb64 } from "./liveTeam";

const subtle = globalThis.crypto.subtle, enc = new TextEncoder(), dec = new TextDecoder();
export interface Link { room: string; key: string }

// ---------- Code ----------
/** Ohne I und O (sehen aus wie 1 und 0), 1 und 0 kommen nicht vor */
const SIGNS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
export const CODE_TTL = 5 * 60_000;
export const newCode = () => showCode([...crypto.getRandomValues(new Uint8Array(12))].map((b) => SIGNS[b % 32]).join(""));
export const showCode = (c: string) => c.replace(/(.{4})(?=.)/g, "$1-");
/** Abgetippt mit oder ohne Striche, gross oder klein. null: kein ganzer Code. */
export function readCode(text: string): string | null {
  const c = text.toUpperCase().replace(/[\s–—-]/g, "");
  return c.length === 12 && [...c].every((x) => SIGNS.includes(x)) ? c : null;
}
/** Treffpunkt und Geheimnis aus dem Code. Langsam gerechnet, damit sich ein Code nicht durchprobieren lässt. */
export async function meeting(code: string): Promise<{ room: string; secret: string }> {
  const k = await subtle.importKey("raw", enc.encode(readCode(code) ?? ""), "PBKDF2", false, ["deriveBits"]);
  const bits = new Uint8Array(await subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode("lenzo-handy-1"), iterations: 300_000 }, k, 384));
  return { room: b64(bits.slice(0, 16)), secret: b64(bits.slice(16)) };
}

// ---------- Schlüsseltausch ----------
const EC = { name: "ECDH", namedCurve: "P-256" };
export interface Half { pub: string; priv: CryptoKey }
export async function newHalf(): Promise<Half> {
  const kp = await subtle.generateKey(EC, false, ["deriveBits"]) as CryptoKeyPair;
  return { pub: b64(await subtle.exportKey("raw", kp.publicKey)), priv: kp.privateKey };
}
const macKey = (secret: string) => subtle.importKey("raw", unb64(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
export const sign = async (secret: string, ...parts: string[]) => b64(await subtle.sign("HMAC", await macKey(secret), enc.encode(JSON.stringify(parts))));
export async function signed(secret: string, mac: unknown, ...parts: string[]): Promise<boolean> {
  try { return typeof mac === "string" && await subtle.verify("HMAC", await macKey(secret), unb64(mac), enc.encode(JSON.stringify(parts))); } catch { return false; }
}
/** Der gemeinsame Raum und Schlüssel. Auf beiden Seiten gleich, der Vermittler kann ihn nicht ausrechnen. */
export async function linkOf(mine: Half, theirs: string, secret: string, phonePub: string, laptopPub: string): Promise<Link> {
  const bits = await subtle.deriveBits({ name: "ECDH", public: await subtle.importKey("raw", unb64(theirs), EC, false, []) }, mine.priv, 256);
  const out = new Uint8Array(await hkdf(new Uint8Array(bits), unb64(secret), `lenzo-handy|${phonePub}|${laptopPub}`, 48));
  return { room: b64(out.slice(0, 16)), key: b64(out.slice(16)) };
}
export async function hkdf(raw: Uint8Array, salt: Uint8Array, info: string | Uint8Array, bytes: number): Promise<ArrayBuffer> {
  const k = await subtle.importKey("raw", raw as BufferSource, "HKDF", false, ["deriveBits"]);
  return subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: salt as BufferSource, info: (typeof info === "string" ? enc.encode(info) : info) as BufferSource }, k, bytes * 8);
}

// ---------- Umschläge ----------
export type From = "laptop" | "handy";
export interface Box { seal(from: From, name: string, v: unknown): Promise<string>; open<T>(from: From, name: string, d: string): Promise<T | null> }
export async function boxOf(link: Link): Promise<Box> {
  const key = async (from: From) => subtle.importKey("raw", await hkdf(unb64(link.key), enc.encode(link.room), `von-${from}`, 32), "AES-GCM", false, ["encrypt", "decrypt"]);
  const keys = { laptop: await key("laptop"), handy: await key("handy") };
  const aad = (from: From, name: string) => enc.encode(`${link.room}|${from}|${name}`);
  return {
    async seal(from, name, v) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      return `${b64(iv)}.${b64(await subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad(from, name) }, keys[from], enc.encode(JSON.stringify(v))))}`;
    },
    /** null: nicht von der anderen Seite, verändert oder für ein anderes Fach */
    async open(from, name, d) {
      try {
        const [iv, data] = d.split(".");
        return JSON.parse(dec.decode(await subtle.decrypt({ name: "AES-GCM", iv: unb64(iv), additionalData: aad(from, name) }, keys[from], unb64(data))));
      } catch { return null; }
    },
  };
}

// ---------- Schon gesehen? ----------
/** Welche Aufträge schon ausgeführt sind. Ein wiederholter («Erlauben», «Übernehmen») tut nichts mehr. */
export interface Seen { floor: number; list: [number, string][] }
const KEEP = 1000;
/** Neuer Zustand, oder null: kennt Lenzo schon, oder zu alt, um es noch zu wissen */
export function markSeen(s: Seen, n: number, id: string): Seen | null {
  if (!Number.isFinite(n) || n <= s.floor || s.list.some((x) => x[1] === id)) return null;
  const list = [...s.list, [n, id] as [number, string]].sort((a, b) => a[0] - b[0]), over = list.splice(0, Math.max(0, list.length - KEEP));
  return { floor: over.length ? over[over.length - 1][0] : s.floor, list };
}

// ---------- Leitung ----------
export interface Frame { t: string; id?: string; s?: string; d?: string; on?: boolean; at?: number }
interface Socket { readyState: number; send(x: string): void; close(): void; onopen: unknown; onclose: unknown; onmessage: unknown; onerror: unknown }
export type Connect = (url: string) => Socket;
const PING = 20_000, DEAD = 45_000;

/** Adresse der Handy-Seite → Adresse des Vermittlers, wenn beides am selben Ort ist */
export const relayOf = (page: string) => page.replace(/^http/, "ws").replace(/\/+$/, "");

/** Hält die Verbindung, solange man sie braucht: verbindet neu, und merkt, wenn die Leitung nur noch scheinbar steht. */
export function openLine(url: string, h: { frame(f: Frame): void; state(open: boolean): void }, connect: Connect = (u) => new WebSocket(u) as unknown as Socket) {
  let sock: Socket | null = null, stopped = false, tries = 0, heard = 0;
  let again: ReturnType<typeof setTimeout> | undefined, probe: ReturnType<typeof setTimeout> | undefined;
  const lost = (s: Socket) => {
    if (sock !== s) return;
    sock = null; clearTimeout(probe); probe = undefined;
    try { s.close(); } catch { /* war schon zu */ }
    h.state(false);
    if (!stopped) again = setTimeout(go, Math.min(15_000, 500 * 2 ** tries++));
  };
  const go = () => {
    clearTimeout(again);
    if (stopped || sock) return;
    let s: Socket;
    try { s = connect(url); } catch { again = setTimeout(go, 15_000); return; }
    sock = s; heard = Date.now();
    s.onopen = () => { if (sock === s) { heard = Date.now(); tries = 0; h.state(true); } };
    s.onmessage = (m: { data: unknown }) => {
      if (sock !== s) return;
      heard = Date.now(); clearTimeout(probe); probe = undefined;
      let f: Frame | null = null;
      try { f = JSON.parse(String(m.data)); } catch { /* Unsinn */ }
      if (f && typeof f === "object" && typeof f.t === "string" && f.t !== "pong") h.frame(f);
    };
    s.onclose = () => lost(s);
    s.onerror = () => lost(s);
  };
  const send = (f: Frame): boolean => { if (sock?.readyState !== 1) return false; try { sock.send(JSON.stringify(f)); return true; } catch { return false; } };
  const beat = setInterval(() => {
    if (!sock) return;
    if (Date.now() - heard > DEAD) lost(sock); else send({ t: "ping" });
  }, PING);
  go();
  return {
    send,
    /** Gerade aufgewacht oder das Netz gewechselt: sofort prüfen statt warten */
    nudge() {
      const s = sock;
      if (stopped) return;
      if (!s) { tries = 0; go(); return; }
      if (s.readyState === 1 && !probe) { send({ t: "ping" }); probe = setTimeout(() => { tries = 0; lost(s); }, 4000); }
    },
    close() { stopped = true; clearInterval(beat); clearTimeout(again); clearTimeout(probe); const s = sock; sock = null; try { s?.close(); } catch { /* zu */ } },
  };
}
export type Line = ReturnType<typeof openLine>;

// ---------- Was hin und her geht ----------
export interface Face { seed: string; color: string }
export interface FileLine { path: string; status: string; added: number | null; removed: number | null }
/** Was eine Nachricht bedeutet, damit die Seite sie als Karte zeigen kann. Die Knöpfe stehen in `rows`. */
export type View =
  | { k: "frage"; name: string; project: string; text: string; context: string }
  | { k: "freigabe"; name: string; project: string; title: string; detail: string; critical: boolean }
  | { k: "plan"; project: string; order: string; steps: { name: string; title: string; after: number[] }[] }
  | { k: "fertig"; name: string; project: string; ok: boolean; text: string; files: FileLine[]; check: { title: string; red: boolean; good?: boolean; asks: boolean } | null; task: string; open: string[]; warn: string; next: string };
export interface Card { id: string; at: number; key: string; to: string; root: string; agent: string; text: string; rows: [string, string][][]; view: View | null }
export interface StandAgent { root: string; id: string; name: string; face: Face; status: string; step: string; since: number }
export interface StandPlan { root: string; id: string; started: boolean; steps: { name: string; title: string; after: number[]; state: string; red: boolean }[] }
export interface Stand {
  lang: string; here: string; at: number; battery: { percent: number; discharging: boolean } | null;
  projects: { root: string; name: string; locked: boolean }[];
  agents: StandAgent[]; plans: StandPlan[]; cards: Card[]; log: { id: string; at: number; text: string }[];
  /** Ausgeführte Aufträge des Handys mit Lenzos kurzer Antwort */
  done: [string, string][];
  /** Öffentlicher Schlüssel für Mitteilungen, und ob sie eingerichtet sind */
  push: string; pushOn: boolean;
}
export interface LiveRow { key: string; type: "step" | "text"; title: string; meta: string; state: string; why: string; peek: string; lines: string; out: string; command: string; added: number; removed: number }
export interface Live { root: string; agent: string; rows: LiveRow[]; at: number }
export interface DiffView { text: string; cut: boolean; error?: string }
/** Fach-Inhalt mit laufender Nummer: ein alter Stand kann einen neueren nicht ersetzen */
export interface Numbered<T> { n: number; v: T }

export type Cmd =
  | { k: "hallo"; name: string }
  | { k: "auftrag"; root: string; text: string }
  | { k: "agent"; root: string; agent: string; text: string }
  | { k: "antwort"; to: string; text: string }
  | { k: "knopf"; data: string }
  | { k: "stopp"; root: string; agent: string }
  | { k: "projekt"; root: string }
  | { k: "gesehen"; card: string }
  | { k: "diff"; act: string }
  | { k: "push"; sub: { endpoint: string; p256dh: string; auth: string } | null }
  | { k: "weg" };
export interface Hey { look: { root: string; agent: string } | null }
