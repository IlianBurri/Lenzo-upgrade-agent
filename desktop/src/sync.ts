// Geräte-Sync: Einstellungen und Agenten über lenzo.fun (lenzo.rs sync_get/sync_put), damit Lenzo auf jedem
// Rechner gleich eingerichtet ist. Nur, was nicht vom Gerät abhängt und nichts Geheimes enthält.
// Ablauf: Beim Start holt Lenzo den Stand vom Server und führt ihn mit lokalen Änderungen zusammen (vor dem ersten Bild).
// Danach legt es Änderungen alle 30 Sekunden ab, immer mit dem zuletzt bekannten Server-Stand als Basis.
// War ein anderes Gerät schneller (409), führt Lenzo zusammen und legt erneut ab. Abgelegt wird erst nach einem
// erfolgreichen Abgleich, damit ein neues oder langsames Gerät nie den Stand der anderen überschreibt.
// shortcut: was ein anderes Gerät während der Laufzeit ändert, zeigt die Oberfläche erst nach einem Neustart, und eine
// spätere Änderung am selben Wert hier kann es wieder überschreiben. Reicht für eine Person, die ein Gerät nach dem anderen nutzt.
// shortcut: Löscht ein Gerät alle synchronisierten Werte, legt es nichts ab (der Server nimmt nichts Leeres an).
import { invoke } from "@tauri-apps/api/core";

/** Was mitreist. Nicht dabei: Projektpfade, Schlüssel, Sleepless, eigenes Hintergrundbild, Verbrauch, Ausgaben. */
const KEYS = ["lenzo.appearance", "lenzo.user", "lenzo.usage", "lenzo.agents", "lenzo.defaultPerms", "lenzo.defaultTeam",
  "lenzo.customSkills", "lenzo.autoReview", "lenzo.telegramResults", "lenzo.onboarded", "lenzo.agent", "lenzo.profile"];
const PREFIXES = ["lenzo.model."];
/** Nur auf diesem Gerät: Server-Stand des letzten Abgleichs (Zeit und Inhalt) */
const AT = "lenzo.syncAt";
const LAST = "lenzo.syncLast";

type Data = Record<string, string>;
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;
interface Remote { data: Data; updatedAt: string }

export const synced = (k: string) => KEYS.includes(k) || PREFIXES.some((p) => k.startsWith(p));

export function snapshot(s: Pick<Storage, "getItem" | "key" | "length">): Data {
  const out: Data = {};
  for (let i = 0; i < s.length; i++) {
    const k = s.key(i);
    const v = k && synced(k) ? s.getItem(k) : null;
    if (k && v !== null) out[k] = v;
  }
  return out;
}

/** Pro Schlüssel zusammenführen: was hier seit dem letzten Abgleich geändert wurde, gewinnt, sonst der Server.
 *  Auch Löschen zählt als Änderung, auf beiden Seiten. */
export function merge(base: Data, local: Data, remote: Data): Data {
  const out: Data = {};
  for (const k of new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(remote)])) {
    const changedHere = local[k] !== base[k];
    const v = changedHere ? local[k] : remote[k];
    if (v !== undefined && synced(k)) out[k] = v;
  }
  return out;
}

const lastOf = (s: Store): Data => { try { return JSON.parse(s.getItem(LAST) ?? "{}"); } catch { return {}; } };

/** Server-Stand übernehmen und mit lokalen Änderungen zusammenführen. Gibt den neuen lokalen Stand zurück. */
export function adopt(s: Store, remote: Remote): Data {
  const local = snapshot(s);
  // Erster Abgleich dieses Geräts: Bei gleichen Schlüsseln gewinnt der Server, damit Standardwerte nichts überschreiben.
  // Was nur hier existiert, bleibt.
  const merged = s.getItem(LAST) === null ? Object.fromEntries(Object.entries({ ...local, ...remote.data }).filter(([k]) => synced(k))) : merge(lastOf(s), local, remote.data);
  for (const k of Object.keys(local)) if (!(k in merged)) s.removeItem(k);
  for (const [k, v] of Object.entries(merged)) if (local[k] !== v) s.setItem(k, v);
  // updatedAt "" heisst: der Server hat noch nichts. Auch das zählt als erfolgreicher Abgleich.
  s.setItem(AT, remote.updatedAt || "-");
  s.setItem(LAST, JSON.stringify(remote.data));
  return merged;
}

/** Abgelegt wird nur nach einem erfolgreichen Abgleich und nur, wenn sich seit dem Server-Stand etwas geändert hat */
export function pending(s: Store): Data | null {
  if (s.getItem(AT) === null) return null;
  const now = snapshot(s);
  return JSON.stringify(now) === JSON.stringify(lastOf(s)) || Object.keys(now).length === 0 ? null : now;
}

/** Beim Start, vor dem ersten Bild. Höchstens 3 Sekunden, ohne Verbindung geht es einfach weiter (dann wird auch nichts abgelegt). */
export async function pullOnStart(): Promise<void> {
  try {
    const remote = await Promise.race([
      invoke<Remote>("sync_get"),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("zu langsam")), 3000)),
    ]);
    adopt(localStorage, remote);
  } catch { /* nicht verbunden oder offline */ }
}

async function pushIfChanged(retry = true): Promise<void> {
  const data = pending(localStorage);
  if (!data) {
    // Beim Start nicht geklappt? Dann jetzt abgleichen, ablegen erst danach.
    if (localStorage.getItem(AT) === null) await invoke<Remote>("sync_get").then((r) => { adopt(localStorage, r); }, () => {});
    return;
  }
  const base = localStorage.getItem(AT) === "-" ? "" : localStorage.getItem(AT) ?? "";
  try {
    const r = await invoke<{ status: number; body: any }>("sync_put", { data, base });
    if (r.status === 409 && r.body?.current) {
      adopt(localStorage, r.body.current);
      if (retry) await pushIfChanged(false);
      return;
    }
    localStorage.setItem(AT, r.body.updatedAt);
    localStorage.setItem(LAST, JSON.stringify(data));
  } catch { /* nicht verbunden oder offline: beim nächsten Mal */ }
}

/** Änderungen regelmässig ablegen */
export function startSync(): () => void {
  const id = setInterval(() => void pushIfChanged(), 30_000);
  return () => clearInterval(id);
}
