// Geräte-Sync: Einstellungen und Agenten über lenzo.fun (lenzo.rs sync_get/sync_put), damit Lenzo auf jedem
// Rechner gleich eingerichtet ist. Nur, was nicht vom Gerät abhängt und nichts Geheimes enthält.
// Ablauf: Beim Start holt Lenzo einen neueren Stand vom Server (vor dem ersten Bild), danach legt es Änderungen
// alle 30 Sekunden ab. shortcut: wer zuletzt ablegt, gewinnt. Reicht, solange man nicht auf zwei Rechnern gleichzeitig ändert.
import { invoke } from "@tauri-apps/api/core";

/** Was mitreist. Nicht dabei: Projektpfade, Schlüssel, Sleepless, eigenes Hintergrundbild, Verbrauch, Ausgaben. */
const KEYS = ["lenzo.appearance", "lenzo.user", "lenzo.usage", "lenzo.agents", "lenzo.defaultPerms", "lenzo.defaultTeam",
  "lenzo.customSkills", "lenzo.autoReview", "lenzo.telegramResults", "lenzo.onboarded", "lenzo.agent", "lenzo.profile"];
const PREFIXES = ["lenzo.model."];
/** Nur auf diesem Gerät: Zeitpunkt des letzten Abgleichs und was zuletzt abgelegt wurde */
const AT = "lenzo.syncAt";
const LAST = "lenzo.syncLast";

type Store = Pick<Storage, "getItem" | "setItem" | "key" | "length">;

export const synced = (k: string) => KEYS.includes(k) || PREFIXES.some((p) => k.startsWith(p));

export function snapshot(s: Store): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < s.length; i++) {
    const k = s.key(i);
    const v = k && synced(k) ? s.getItem(k) : null;
    if (k && v !== null) out[k] = v;
  }
  return out;
}

/** Stand vom Server übernehmen, wenn er neuer ist als der letzte Abgleich dieses Geräts. Gibt true zurück, wenn etwas übernommen wurde. */
export function applyRemote(s: Store, remote: { data: Record<string, string>; updatedAt: string }): boolean {
  if (!remote.updatedAt || remote.updatedAt <= (s.getItem(AT) ?? "")) return false;
  for (const [k, v] of Object.entries(remote.data)) if (synced(k) && typeof v === "string") s.setItem(k, v);
  s.setItem(AT, remote.updatedAt);
  s.setItem(LAST, JSON.stringify(snapshot(s)));
  return true;
}

/** Beim Start, vor dem ersten Bild. Höchstens 3 Sekunden, ohne Verbindung geht es einfach weiter. */
export async function pullOnStart(): Promise<void> {
  try {
    const remote = await Promise.race([
      invoke<{ data: Record<string, string>; updatedAt: string }>("sync_get"),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("zu langsam")), 3000)),
    ]);
    applyRemote(localStorage, remote);
  } catch { /* nicht verbunden oder offline */ }
}

async function pushIfChanged() {
  const now = JSON.stringify(snapshot(localStorage));
  if (now === localStorage.getItem(LAST)) return;
  try {
    const { updatedAt } = await invoke<{ updatedAt: string }>("sync_put", { data: JSON.parse(now) });
    localStorage.setItem(AT, updatedAt);
    localStorage.setItem(LAST, now);
  } catch { /* nicht verbunden oder offline: beim nächsten Mal */ }
}

/** Änderungen regelmässig ablegen und beim Schliessen ein letztes Mal */
export function startSync(): () => void {
  const id = setInterval(() => void pushIfChanged(), 30_000);
  const bye = () => void pushIfChanged();
  addEventListener("beforeunload", bye);
  return () => { clearInterval(id); removeEventListener("beforeunload", bye); };
}
