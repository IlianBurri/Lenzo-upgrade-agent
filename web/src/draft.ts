// Der Auftrag von der Startseite muss die Anmeldung überstehen. Clerk schreibt
// dabei die Adresse um, deshalb liegt er im Browser statt in der URL.
const KEY = "relvo:auftrag";
/** Ein vergessener Entwurf soll nicht Tage später plötzlich wieder auftauchen */
const MAX_AGE_MS = 24 * 3600 * 1000;
export const MAX_TASK_CHARS = 4000;

export function saveDraft(text: string) {
  try { localStorage.setItem(KEY, JSON.stringify({ text: text.slice(0, MAX_TASK_CHARS), at: Date.now() })); } catch { /* privater Modus */ }
}

export function readDraft(): string | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as { text?: string; at?: number } | null;
    if (!saved?.text || !saved.at || Date.now() - saved.at > MAX_AGE_MS) return null;
    return saved.text;
  } catch {
    return null;
  }
}

export function clearDraft() {
  try { localStorage.removeItem(KEY); } catch { /* egal */ }
}
