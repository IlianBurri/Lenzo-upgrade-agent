// Netz weg mitten in der Arbeit: der Auftrag gilt nicht als gescheitert. Lenzo wartet, bis es wieder da ist, und macht weiter.
import { fence } from "./fence";
import { invoke } from "./invoke";

/** So oft hintereinander macht Lenzo von selbst weiter, dann sagt es ehrlich, dass es nicht geht */
export const MAX_RESUMES = 3;

// Claude Code: «Can't reach the API server — check your internet or DNS (ENOTFOUND)», «Connection refused (ECONNREFUSED)»; Codex und die eigenen API-Aufrufe: «error sending request».
const LOST = /\b(ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENETUNREACH|ENETDOWN|EHOSTUNREACH|EPIPE|UND_ERR_\w+)\b|connection error|can't reach the api server|unable to connect to api|fetch failed|error sending request|stream disconnected before completion|network is unreachable|dns error/i;
/** Nur für Fehlermeldungen, nie für das, was ein Agent schreibt */
export const isNetError = (text: string) => LOST.test(text);
/** Codex wartet selbst auf das Netz und meldet jeden Versuch */
export const isReconnect = (text: string) => /^reconnecting\b/i.test(text.trim());

/** Wartet, bis das Netz da ist. false, wenn es niemand mehr braucht. */
export async function waitOnline(gone: () => boolean, every = 5000, online = () => invoke<boolean>("net_online").catch(() => false)): Promise<boolean> {
  for (;;) {
    await new Promise((r) => setTimeout(r, every));
    if (gone()) return false;
    if (await online()) return !gone();
  }
}

/** Auftrag nach der Pause. Der Wortlaut geht nochmals mit, falls die erste Nachricht gar nicht ankam. */
export const resumePrompt = (task: string) => [
  "Die Internetverbindung war weg, darum wurdest du mitten in der Arbeit unterbrochen. Jetzt ist sie wieder da.",
  "Prüf zuerst, was schon gemacht ist (deine Dateien, und ob der letzte Befehl durchlief), und mach dort weiter. Fang nicht von vorn an. Was nach aussen wirkt, zum Beispiel Pushen oder Senden, wiederholst du nur, wenn du sicher bist, dass es nicht schon passiert ist.",
  `Zur Erinnerung, das war der letzte Auftrag:\n${fence("auftrag", task.slice(0, 12_000))}`,
].join("\n\n");
