// Systembenachrichtigungen für Fragen und Freigaben der Agenten: Titel «Projekt · Manager», darunter wer was will.
// Kommt nur, wenn du gerade nicht hinschaust (Lenzo im Hintergrund oder ein anderes Projekt offen).
import { isPermissionGranted, requestPermission, sendNotification } from "@tauri-apps/plugin-notification";
import type { RemoteEvent } from "./remote";
import { senderLine } from "./question";

const MAX_BODY = 240;
const cut = (t: string) => (t.length > MAX_BODY ? `${t.slice(0, MAX_BODY)}…` : t);

/** Inhalt der Benachrichtigung zu einem Ereignis, oder null, wenn es keine braucht */
export function notificationFor(e: RemoteEvent, managerName: (root: string) => string | null): { title: string; body: string; root: string } | null {
  if (e.type === "question") {
    if (e.question.restored) return null;
    const q = e.question;
    return { title: senderLine(q.project, managerName(q.root)), body: cut(`${q.agent} fragt: ${q.text}`), root: q.root };
  }
  if (e.type === "approval" && e.approval.root) {
    const a = e.approval;
    return { title: senderLine(a.project, managerName(a.root!)), body: cut(`${a.critical ? "Wichtig: " : ""}${a.agent} möchte ${a.title}`), root: a.root! };
  }
  return null;
}

let allowed: boolean | null = null;
/** Benachrichtigung zeigen; fragt beim ersten Mal das System um Erlaubnis. Fehler stören nie. */
export async function notify(title: string, body: string) {
  try {
    if (allowed === null) allowed = (await isPermissionGranted()) || (await requestPermission()) === "granted";
    if (allowed) sendNotification({ title, body });
  } catch { /* ohne Benachrichtigung geht es auch */ }
}
