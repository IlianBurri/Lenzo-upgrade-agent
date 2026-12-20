// Was die Seitenleiste zeigt (Sidebar.tsx): pro Projekt seine Leute und in einem Wort, was sie gerade tun.
import type { ChatStatus } from "./Chat";
import { t } from "./i18n";

export type Side = "links" | "rechts";

/** Wer unter einem Projekt steht: allgemeiner Chat (""), Buddy, Team, danach offene Chats von anderen. Jeder einmal, Gelöschte fehlen. */
export function peopleOf(profiles: { id: string; personal?: boolean }[], team: string[], chats: string[]): string[] {
  const known = new Set(profiles.map((p) => p.id));
  const buddy = profiles.find((p) => p.personal)?.id;
  return ["", ...new Set([...(buddy ? [buddy] : []), ...profiles.filter((p) => team.includes(p.id)).map((p) => p.id), ...chats].filter((id) => id && known.has(id)))];
}

export type Mark = "frage" | "fehler" | "arbeitet" | "wartet" | "fertig";
export const MARK_LABEL: Record<Mark, string> = { frage: t("braucht dich"), fehler: t("Fehler"), arbeitet: t("arbeitet"), wartet: t("wartet"), fertig: t("fertig") };
const ORDER: Mark[] = ["frage", "fehler", "arbeitet", "wartet", "fertig"];

/** Ein Wort pro Agent. Ruhige Agenten haben keins. */
export function markOf(status: ChatStatus | undefined, asks = 0): Mark | null {
  if (asks > 0 || status === "freigabe") return "frage";
  if (status === "denkt" || status === "schreibt" || status === "arbeitet") return "arbeitet";
  return status === "fehler" || status === "wartet" || status === "fertig" ? status : null;
}
/** Zugeklapptes Projekt: das Wichtigste aller Agenten */
export const topMark = (marks: (Mark | null)[]): Mark | null => ORDER.find((m) => marks.includes(m)) ?? null;

type Store = Pick<Storage, "getItem" | "setItem">;
const FOLD_KEY = "lenzo.sideFolded";
export function loadFolded(s: Pick<Storage, "getItem"> = localStorage): string[] {
  try { const v = JSON.parse(s.getItem(FOLD_KEY) ?? "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string") : []; } catch { return []; }
}
export const saveFolded = (roots: string[], s: Store = localStorage) => s.setItem(FOLD_KEY, JSON.stringify([...new Set(roots)]));

// Früher standen hier auch Aktivitäts- und Statusleiste. Von den alten Einstellungen gilt nur noch die Seite.
const SIDE_KEY = "lenzo.layout";
export function loadSide(s: Pick<Storage, "getItem"> = localStorage): Side {
  try { return JSON.parse(s.getItem(SIDE_KEY) ?? "null")?.sidebarSide === "rechts" ? "rechts" : "links"; } catch { return "links"; }
}
export const saveSide = (side: Side, s: Store = localStorage) => s.setItem(SIDE_KEY, JSON.stringify({ sidebarSide: side }));
