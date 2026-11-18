// Live-Team, Teil 4: gemeinsam bearbeiten wie in Google Docs. Ein Yjs-Dokument pro Datei (Pfad im Projekt).
// Änderungen und Cursor gehen als kleine Updates über die verschlüsselten Team-Nachrichten (liveTeam.ts);
// gleichzeitige Änderungen fügt Yjs ohne Konflikte zusammen.
//
// Wer «Gemeinsam bearbeiten» startet, ist Gastgeber: sein Dateiinhalt ist der Anfang, er speichert in seine Datei.
// Wer mitmacht, startet leer und holt sich den Stand (co-req → co-state). Eigene Kopie speichern geht jederzeit.
import * as Y from "yjs";
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate, removeAwarenessStates } from "y-protocols/awareness";
import { b64, unb64 } from "./liveTeam";

export type CoMsg =
  | { k: "co-open"; from: string; doc: string; title: string; host: string }
  | { k: "co-close"; from: string; doc: string }
  | { k: "co-req"; from: string; doc: string; sv: string }
  | { k: "co-state"; from: string; to: string; doc: string; update: string }
  | { k: "co-up"; from: string; doc: string; update: string }
  | { k: "co-aw"; from: string; doc: string; update: string };

export interface Presence { name: string; color: string }
const REMOTE = Symbol("remote");
export const isCoMsg = (m: { k: string }): m is CoMsg => m.k.startsWith("co-");

/** Farben für Cursor der anderen (gut lesbar auf hell und dunkel, ohne Verlauf) */
const COLORS = ["#007aff", "#ff9500", "#34c759", "#af52de", "#ff2d55", "#5ac8fa", "#ffcc00", "#5856d6"];
export function colorFor(id: string): string {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return COLORS[h % COLORS.length];
}

export class CoDoc {
  doc = new Y.Doc();
  text = this.doc.getText("text");
  awareness = new Awareness(this.doc);
  private closed = false;

  constructor(public id: string, private me: string, private send: (m: CoMsg) => void, presence: Presence) {
    this.doc.on("update", (u: Uint8Array, origin: unknown) => {
      if (origin !== REMOTE && !this.closed) this.send({ k: "co-up", from: me, doc: id, update: b64(u) });
    });
    this.awareness.on("update", ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
      if (origin === REMOTE) return;
      const changed = [...added, ...updated, ...removed];
      if (changed.length) this.send({ k: "co-aw", from: me, doc: id, update: b64(encodeAwarenessUpdate(this.awareness, changed)) });
    });
    this.awareness.setLocalStateField("user", presence);
  }

  /** Gastgeber: Inhalt der eigenen Datei als Anfang (nur in ein leeres Dokument) */
  seed(content: string) { if (this.text.length === 0 && content) this.text.insert(0, content); }
  /** Mitmachen: Stand bei den anderen anfragen */
  requestSync() { this.send({ k: "co-req", from: this.me, doc: this.id, sv: b64(Y.encodeStateVector(this.doc)) }); }

  receive(m: CoMsg) {
    if (m.doc !== this.id || m.from === this.me || this.closed) return;
    if (m.k === "co-up") Y.applyUpdate(this.doc, unb64(m.update), REMOTE);
    else if (m.k === "co-state" && m.to === this.me) Y.applyUpdate(this.doc, unb64(m.update), REMOTE);
    else if (m.k === "co-req") {
      // Nur was dem anderen fehlt, und gleich die eigenen Cursor dazu
      this.send({ k: "co-state", from: this.me, to: m.from, doc: this.id, update: b64(Y.encodeStateAsUpdate(this.doc, unb64(m.sv))) });
      this.send({ k: "co-aw", from: this.me, doc: this.id, update: b64(encodeAwarenessUpdate(this.awareness, [this.doc.clientID])) });
    } else if (m.k === "co-aw") applyAwarenessUpdate(this.awareness, unb64(m.update), REMOTE);
  }

  /** Wer gerade mitmacht (ohne mich) */
  peers(): (Presence & { client: number })[] {
    return [...this.awareness.getStates().entries()]
      .filter(([client, s]) => client !== this.doc.clientID && s.user)
      .map(([client, s]) => ({ client, ...(s.user as Presence) }));
  }

  close() {
    if (this.closed) return;
    removeAwarenessStates(this.awareness, [this.doc.clientID], "local");
    this.closed = true;
    this.awareness.destroy();
    this.doc.destroy();
  }
}
