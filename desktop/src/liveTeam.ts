// Live-Team: mehrere Leute arbeiten am gleichen Projekt und sehen sich gegenseitig. Teil 1: Team gründen, Einladung,
// Beitritt bestätigen, Mitglieder, Entfernen. Alles ist Ende-zu-Ende verschlüsselt; das Relay (desktop/relay) leitet nur weiter.
//
// Schlüssel:
// - Jedes Mitglied hat ein eigenes Schlüsselpaar (ECDH P-256). Der private Teil verlässt den Rechner nie.
// - Das Team hat einen gemeinsamen Schlüssel (AES-GCM), mit dem alle Team-Nachrichten verschlüsselt sind.
// - Der Einladungslink enthält Raum, Relay, ein Einladungsgeheimnis und den Fingerabdruck des Gründers, aber NICHT den
//   Team-Schlüssel. Den bekommt man erst, wenn der Gründer den Beitritt bestätigt, verschlüsselt nur für einen selbst.
// - Wird jemand entfernt, erzeugt der Gründer einen neuen Team-Schlüssel und gibt ihn nur den übrigen.
const subtle = globalThis.crypto.subtle;

export interface PublicMember { id: string; name: string; pub: JsonWebKey }
export interface TeamState {
  room: string;
  relay: string;
  name: string;
  me: { id: string; name: string; pub: JsonWebKey; priv: JsonWebKey };
  ownerId: string;
  ownerPub: JsonWebKey;
  /** Nur beim Gründer */
  inviteSecret?: string;
  /** Fehlt, solange der Beitritt noch nicht bestätigt ist */
  teamKey?: string;
  epoch: number;
  members: PublicMember[];
  /** Beim Beitretenden: Geheimnis aus dem Link, damit der Gründer die Anfrage prüfen kann */
  joinSecret?: string;
  /** Beim Beitretenden: Fingerabdruck des Gründers aus dem Link */
  ownerFp?: string;
}
export interface Invite { relay: string; room: string; secret: string; owner: string; name: string }
export interface JoinRequest { id: string; name: string; pub: JsonWebKey }

// ---- Hilfen ----
export const b64 = (buf: ArrayBuffer | Uint8Array) => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
export const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const rand = (n: number) => b64(globalThis.crypto.getRandomValues(new Uint8Array(n)));
const enc = new TextEncoder();
const dec = new TextDecoder();

/** Kurzer Fingerabdruck eines öffentlichen Schlüssels (steht im Link und in der Mitgliederliste) */
export async function fingerprint(pub: JsonWebKey): Promise<string> {
  return b64(await subtle.digest("SHA-256", enc.encode(`${pub.x}.${pub.y}`))).slice(0, 22);
}

async function newIdentity() {
  const kp = await subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveKey"]);
  return { pub: await subtle.exportKey("jwk", kp.publicKey), priv: await subtle.exportKey("jwk", kp.privateKey) };
}
const importPub = (k: JsonWebKey) => subtle.importKey("jwk", k, { name: "ECDH", namedCurve: "P-256" }, false, []);
const importPriv = (k: JsonWebKey) => subtle.importKey("jwk", k, { name: "ECDH", namedCurve: "P-256" }, false, ["deriveKey"]);
const aes = (raw: string) => subtle.importKey("raw", unb64(raw), "AES-GCM", false, ["encrypt", "decrypt"]);

/** Schlüssel nur für zwei: mein privater + dein öffentlicher */
async function pairKey(myPriv: JsonWebKey, theirPub: JsonWebKey) {
  return subtle.deriveKey({ name: "ECDH", public: await importPub(theirPub) }, await importPriv(myPriv), { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
async function encrypt(key: CryptoKey, text: string) {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  return { iv: b64(iv), data: b64(await subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(text))) };
}
async function decrypt(key: CryptoKey, box: { iv: string; data: string }) {
  return dec.decode(await subtle.decrypt({ name: "AES-GCM", iv: unb64(box.iv) }, key, unb64(box.data)));
}
async function proof(secret: string, text: string) {
  const k = await subtle.importKey("raw", unb64(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64(await subtle.sign("HMAC", k, enc.encode(text)));
}

// ---- Team und Einladung ----
const memberId = () => rand(9);

export async function createTeam(name: string, myName: string, relay: string): Promise<TeamState> {
  const id = await newIdentity();
  const me = { id: memberId(), name: myName, ...id };
  return {
    room: rand(18), relay, name, me, ownerId: me.id, ownerPub: id.pub, inviteSecret: rand(18), teamKey: rand(32), epoch: 1,
    members: [{ id: me.id, name: myName, pub: id.pub }],
  };
}

export async function inviteLink(t: TeamState): Promise<string> {
  if (!t.inviteSecret) throw new Error("Nur wer das Team gegründet hat, lädt ein.");
  const q = new URLSearchParams({ r: t.room, s: t.inviteSecret, o: await fingerprint(t.ownerPub), h: t.relay, n: t.name });
  return `lenzo://team?${q}`;
}

export function parseInvite(text: string): Invite | null {
  const m = /lenzo:\/\/team\?(\S+)/.exec(text.trim());
  if (!m) return null;
  const q = new URLSearchParams(m[1]);
  const inv = { room: q.get("r") ?? "", secret: q.get("s") ?? "", owner: q.get("o") ?? "", relay: q.get("h") ?? "", name: q.get("n") ?? "Team" };
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(inv.room) || !inv.secret || !inv.owner || !/^wss?:\/\/[^\s/]+/.test(inv.relay)) return null;
  return inv;
}

/** Beitreten: eigenes Schlüsselpaar, noch ohne Team-Schlüssel (kommt mit der Bestätigung) */
export async function joinState(inv: Invite, myName: string): Promise<TeamState> {
  const id = await newIdentity();
  return {
    room: inv.room, relay: inv.relay, name: inv.name, me: { id: memberId(), name: myName, ...id },
    ownerId: "", ownerPub: {}, ownerFp: inv.owner, epoch: 0, members: [], joinSecret: inv.secret,
  };
}

export const isMember = (t: TeamState) => !!t.teamKey;
export const isOwner = (t: TeamState) => t.ownerId === t.me.id && !!t.inviteSecret;

// ---- Nachrichten ----
/** Unverschlüsselte Hüllen (nur für Beitritt und neue Schlüssel) und die verschlüsselte Team-Nachricht */
type Wire =
  | { t: "join"; id: string; name: string; pub: JsonWebKey; proof: string }
  | { t: "welcome"; to: string; ownerId: string; ownerPub: JsonWebKey; epoch: number; key: { iv: string; data: string } }
  | { t: "reject"; to: string }
  | { t: "rekey"; to: string; epoch: number; key: { iv: string; data: string } }
  | { t: "sealed"; epoch: number; iv: string; data: string };
/** Inhalt der verschlüsselten Team-Nachrichten. Weitere Arten kommen in Teil 2 bis 4 (Agenten, Änderungen, Bearbeiten). */
export type TeamMessage =
  | { k: "hello"; from: string }
  | { k: "here"; from: string }
  | { k: "bye"; from: string }
  | { k: "members"; from: string; members: PublicMember[]; name: string }
  | { k: "removed"; from: string; id: string }
  | { k: string; from: string; [x: string]: unknown };

export type TeamEvent =
  | { type: "request"; req: JoinRequest }
  | { type: "welcomed" }
  | { type: "rejected" }
  | { type: "removed" }
  | { type: "changed" }
  | { type: "message"; msg: TeamMessage };

/**
 * Ein Team auf diesem Rechner. Unabhängig vom Transport: `send` schickt Text ans Relay, `receive` nimmt Text entgegen.
 * `save` wird bei jeder Änderung am Zustand aufgerufen (Schlüsselbund), `emit` meldet Ereignisse an die Oberfläche.
 */
export class LiveTeam {
  /** Zuletzt gesehen, je Mitglied (ms) */
  seen = new Map<string, number>();
  requests = new Map<string, JoinRequest>();
  constructor(public state: TeamState, private send: (text: string) => void, private save: (t: TeamState) => void, private emit: (e: TeamEvent) => void = () => {}) {}

  /** Nach dem Verbinden: anmelden (Mitglied) oder Beitritt anfragen (neu) */
  async connected() {
    if (isMember(this.state)) await this.post({ k: "hello", from: this.state.me.id });
    else await this.requestJoin();
  }
  /** Regelmässig aufrufen (alle ~20 s): «bin da» bzw. Anfrage wiederholen, bis der Gründer antwortet */
  async tick() {
    if (isMember(this.state)) await this.post({ k: "here", from: this.state.me.id });
    else await this.requestJoin();
  }
  private async requestJoin() {
    const { me, joinSecret } = this.state;
    if (!joinSecret) return;
    this.wire({ t: "join", id: me.id, name: me.name, pub: me.pub, proof: await proof(joinSecret, me.id + JSON.stringify(me.pub)) });
  }

  private wire(w: Wire) { this.send(JSON.stringify(w)); }

  /** Verschlüsselte Nachricht an alle im Team */
  async post(msg: TeamMessage) {
    if (!this.state.teamKey) throw new Error("Noch nicht im Team.");
    const box = await encrypt(await aes(this.state.teamKey), JSON.stringify(msg));
    this.wire({ t: "sealed", epoch: this.state.epoch, ...box });
  }

  async receive(text: string) {
    let w: Wire;
    try { w = JSON.parse(text); } catch { return; }
    const s = this.state;
    if (w.t === "join") {
      if (!isOwner(s) || s.members.some((m) => m.id === w.id)) return;
      // Nur wer den Link hat, kann eine gültige Anfrage stellen
      if (w.proof !== await proof(s.inviteSecret!, w.id + JSON.stringify(w.pub))) return;
      if (!this.requests.has(w.id)) {
        const req = { id: w.id, name: String(w.name).slice(0, 60), pub: w.pub };
        this.requests.set(w.id, req);
        this.emit({ type: "request", req });
      }
    } else if (w.t === "welcome" && w.to === s.me.id && !isMember(s)) {
      // Nur der Gründer aus dem Link: sein Fingerabdruck muss passen, und nur er kann den Schlüssel für mich verpacken
      if (!s.ownerFp || await fingerprint(w.ownerPub) !== s.ownerFp) return;
      try {
        const key = await decrypt(await pairKey(s.me.priv, w.ownerPub), w.key);
        this.state = { ...s, teamKey: key, epoch: w.epoch, ownerId: w.ownerId, ownerPub: w.ownerPub, joinSecret: undefined, ownerFp: undefined };
        this.save(this.state);
        this.emit({ type: "welcomed" });
        await this.post({ k: "hello", from: s.me.id });
      } catch { /* nicht vom Gründer */ }
    } else if (w.t === "reject" && w.to === s.me.id && !isMember(s)) {
      this.emit({ type: "rejected" });
    } else if (w.t === "rekey" && w.to === s.me.id && isMember(s) && w.epoch > s.epoch) {
      try {
        const key = await decrypt(await pairKey(s.me.priv, s.ownerPub), w.key);
        this.state = { ...s, teamKey: key, epoch: w.epoch };
        this.save(this.state);
      } catch { /* nicht vom Gründer */ }
    } else if (w.t === "sealed" && s.teamKey && w.epoch === s.epoch) {
      let msg: TeamMessage;
      try { msg = JSON.parse(await decrypt(await aes(s.teamKey), w)); } catch { return; }
      this.seen.set(msg.from, Date.now());
      if (msg.k === "members" && msg.from === s.ownerId && Array.isArray((msg as { members?: unknown }).members)) {
        const m = msg as { members: PublicMember[]; name: string };
        this.state = { ...this.state, members: m.members, name: m.name || this.state.name };
        this.save(this.state);
        this.emit({ type: "changed" });
      } else if (msg.k === "removed" && msg.from === s.ownerId && (msg as { id: string }).id === s.me.id) {
        this.emit({ type: "removed" });
      } else if (msg.k === "bye") {
        this.seen.delete(msg.from);
        this.emit({ type: "changed" });
      } else if (msg.k === "hello") {
        // Wer neu da ist, bekommt die aktuelle Liste (vom Gründer) und von allen den eigenen Stand (Teil 2: Agenten)
        if (isOwner(s)) await this.post({ k: "members", from: s.me.id, members: s.members, name: s.name });
        this.emit({ type: "message", msg });
      } else if (msg.k === "here") {
        this.emit({ type: "changed" });
      } else {
        this.emit({ type: "message", msg });
      }
    }
  }

  /** Gründer: Beitritt bestätigen. Der Team-Schlüssel geht verschlüsselt nur an diese Person. */
  async approve(id: string) {
    const s = this.state, req = this.requests.get(id);
    if (!isOwner(s) || !req) return;
    this.requests.delete(id);
    const key = await encrypt(await pairKey(s.me.priv, req.pub), s.teamKey!);
    this.state = { ...s, members: [...s.members, req] };
    this.save(this.state);
    this.wire({ t: "welcome", to: id, ownerId: s.me.id, ownerPub: s.me.pub, epoch: s.epoch, key });
    await this.post({ k: "members", from: s.me.id, members: this.state.members, name: s.name });
    this.emit({ type: "changed" });
  }
  reject(id: string) {
    if (!this.requests.delete(id)) return;
    this.wire({ t: "reject", to: id });
    this.emit({ type: "changed" });
  }

  /** Gründer: jemanden entfernen. Neuer Team-Schlüssel nur für die übrigen, so liest die Person nichts mehr mit. */
  async remove(id: string) {
    const s = this.state;
    if (!isOwner(s) || id === s.me.id) return;
    await this.post({ k: "removed", from: s.me.id, id });
    const members = s.members.filter((m) => m.id !== id);
    const teamKey = rand(32), epoch = s.epoch + 1;
    for (const m of members) {
      if (m.id === s.me.id) continue;
      this.wire({ t: "rekey", to: m.id, epoch, key: await encrypt(await pairKey(s.me.priv, m.pub), teamKey) });
    }
    this.state = { ...s, members, teamKey, epoch };
    this.save(this.state);
    await this.post({ k: "members", from: s.me.id, members, name: s.name });
    this.seen.delete(id);
    this.emit({ type: "changed" });
  }

  /** Gründer: neuer Link, der alte gilt nicht mehr */
  newLink() {
    if (!isOwner(this.state)) return;
    this.state = { ...this.state, inviteSecret: rand(18) };
    this.save(this.state);
  }

  async leave() { if (isMember(this.state)) await this.post({ k: "bye", from: this.state.me.id }); }

  /** Wer gerade da ist (in den letzten 60 Sekunden gemeldet). Ich selbst bin immer da. */
  online(id: string, now = Date.now()) { return id === this.state.me.id || now - (this.seen.get(id) ?? 0) < 60_000; }
}
