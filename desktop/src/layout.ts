// Aufbau der Leisten, wie in VS Code und IntelliJ per Rechtsklick einstellbar: welche Knöpfe zu sehen sind, in welcher
// Reihenfolge, auf welcher Seite, und wo Aktivitäts- und Seitenleiste stehen. Gemerkt pro Rechner.

export type ActId = "uebersicht" | "projekte" | "posteingang" | "team" | "wissen" | "agenten" | "befehle" | "konto" | "einstellungen";
export type SbId = "branch" | "freigaben" | "agenten" | "team" | "abo" | "update" | "befehle" | "theme";
export type ToolId = "sidebar" | "split" | "dock";
export type Side = "links" | "rechts";

export interface Layout {
  /** Oben (Bereiche) und unten (Konto, Einstellungen) in der Aktivitätsleiste */
  actTop: ActId[];
  actBottom: ActId[];
  actHidden: ActId[];
  actSide: Side;
  actShow: boolean;
  sidebarSide: Side;
  sbLeft: SbId[];
  sbRight: SbId[];
  sbHidden: SbId[];
  sbShow: boolean;
  toolsHidden: ToolId[];
}

export const ACT_LABEL: Record<ActId, string> = { uebersicht: "Übersicht", projekte: "Projekte", posteingang: "Posteingang", team: "Team", wissen: "Wissen", agenten: "Agenten", befehle: "Befehle", konto: "Konto", einstellungen: "Einstellungen" };
export const SB_LABEL: Record<SbId, string> = { branch: "Git-Branch", freigaben: "Freigaben", agenten: "Arbeitende Agenten", team: "Team online", abo: "Abo & Limits", update: "Update", befehle: "Befehle", theme: "Hell / Dunkel" };
export const TOOL_LABEL: Record<ToolId, string> = { sidebar: "Seitenleiste ein/aus", split: "Wissen daneben", dock: "Chat andocken" };

export const DEFAULT_LAYOUT: Layout = {
  actTop: ["uebersicht", "projekte", "posteingang", "team", "wissen", "agenten", "befehle"], actBottom: ["konto", "einstellungen"], actHidden: [], actSide: "links", actShow: true,
  sidebarSide: "links",
  sbLeft: ["branch", "freigaben", "agenten", "team"], sbRight: ["abo", "update", "befehle", "theme"], sbHidden: [], sbShow: true,
  toolsHidden: [],
};

const ALL_ACT = [...DEFAULT_LAYOUT.actTop, ...DEFAULT_LAYOUT.actBottom];
const ALL_SB = [...DEFAULT_LAYOUT.sbLeft, ...DEFAULT_LAYOUT.sbRight];
const ALL_TOOLS: ToolId[] = ["sidebar", "split", "dock"];

/** Gespeichertes in Ordnung bringen: Unbekanntes fällt weg, Fehlendes (neue Knöpfe) kommt an seinen Standardplatz */
export function normalize(raw: unknown): Layout {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<Layout>;
  const pick = <T extends string>(v: unknown, all: readonly T[]) => (Array.isArray(v) ? [...new Set(v.filter((x): x is T => all.includes(x)))] : null);
  const side = (v: unknown, d: Side): Side => (v === "links" || v === "rechts" ? v : d);
  let actTop = pick(r.actTop, ALL_ACT) ?? DEFAULT_LAYOUT.actTop;
  let actBottom = (pick(r.actBottom, ALL_ACT) ?? DEFAULT_LAYOUT.actBottom).filter((x) => !actTop.includes(x));
  for (const id of ALL_ACT) if (!actTop.includes(id) && !actBottom.includes(id)) (DEFAULT_LAYOUT.actBottom.includes(id) ? actBottom : actTop).push(id);
  let sbLeft = pick(r.sbLeft, ALL_SB) ?? DEFAULT_LAYOUT.sbLeft;
  const sbRight = (pick(r.sbRight, ALL_SB) ?? DEFAULT_LAYOUT.sbRight).filter((x) => !sbLeft.includes(x));
  for (const id of ALL_SB) if (!sbLeft.includes(id) && !sbRight.includes(id)) (DEFAULT_LAYOUT.sbRight.includes(id) ? sbRight : sbLeft).push(id);
  actTop = [...actTop]; actBottom = [...actBottom]; sbLeft = [...sbLeft];
  return {
    actTop, actBottom, actHidden: pick(r.actHidden, ALL_ACT) ?? [], actSide: side(r.actSide, "links"), actShow: r.actShow !== false,
    sidebarSide: side(r.sidebarSide, "links"),
    sbLeft, sbRight, sbHidden: pick(r.sbHidden, ALL_SB) ?? [], sbShow: r.sbShow !== false,
    toolsHidden: pick(r.toolsHidden, ALL_TOOLS) ?? [],
  };
}

const KEY = "lenzo.layout";
export function loadLayout(): Layout { try { return normalize(JSON.parse(localStorage.getItem(KEY) ?? "null")); } catch { return { ...DEFAULT_LAYOUT }; } }
export function saveLayout(l: Layout) { try { localStorage.setItem(KEY, JSON.stringify(l)); } catch { /* egal */ } }

const flip = <T>(list: T[], id: T) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
export const toggleAct = (l: Layout, id: ActId): Layout => ({ ...l, actHidden: flip(l.actHidden, id) });
export const toggleSb = (l: Layout, id: SbId): Layout => ({ ...l, sbHidden: flip(l.sbHidden, id) });
export const toggleTool = (l: Layout, id: ToolId): Layout => ({ ...l, toolsHidden: flip(l.toolsHidden, id) });

/** Innerhalb der eigenen Gruppe eins nach oben (-1) oder unten (+1) */
function shift<T>(list: T[], id: T, by: -1 | 1): T[] {
  const i = list.indexOf(id), j = i + by;
  if (i < 0 || j < 0 || j >= list.length) return list;
  const out = [...list];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}
export function moveAct(l: Layout, id: ActId, by: -1 | 1): Layout {
  return l.actTop.includes(id) ? { ...l, actTop: shift(l.actTop, id, by) } : { ...l, actBottom: shift(l.actBottom, id, by) };
}
/** Zwischen oben und unten wechseln (wie «In den unteren Bereich verschieben») */
export function swapActGroup(l: Layout, id: ActId): Layout {
  return l.actTop.includes(id)
    ? { ...l, actTop: l.actTop.filter((x) => x !== id), actBottom: [id, ...l.actBottom] }
    : { ...l, actBottom: l.actBottom.filter((x) => x !== id), actTop: [...l.actTop, id] };
}
export function moveSb(l: Layout, id: SbId, by: -1 | 1): Layout {
  return l.sbLeft.includes(id) ? { ...l, sbLeft: shift(l.sbLeft, id, by) } : { ...l, sbRight: shift(l.sbRight, id, by) };
}
export function swapSbSide(l: Layout, id: SbId): Layout {
  return l.sbLeft.includes(id)
    ? { ...l, sbLeft: l.sbLeft.filter((x) => x !== id), sbRight: [id, ...l.sbRight] }
    : { ...l, sbRight: l.sbRight.filter((x) => x !== id), sbLeft: [...l.sbLeft, id] };
}

/** Raster des Fensters: Spalten und Bereiche je nach Seiten und dem, was sichtbar ist */
export function gridOf(l: Layout, sidebarOpen: boolean): { areas: string; columns: string; rows: string } {
  const cols: [string, string][] = [["main", "minmax(0, 1fr)"]];
  if (sidebarOpen) l.sidebarSide === "links" ? cols.unshift(["side", "var(--sidebar-w, 240px)"]) : cols.push(["side", "var(--sidebar-w, 240px)"]);
  if (l.actShow) l.actSide === "links" ? cols.unshift(["act", "auto"]) : cols.push(["act", "auto"]);
  const row = cols.map(([a]) => a).join(" ");
  return {
    areas: l.sbShow ? `"${row}" "${cols.map(() => "status").join(" ")}"` : `"${row}"`,
    columns: cols.map(([, c]) => c).join(" "),
    rows: l.sbShow ? "minmax(0, 1fr) auto" : "minmax(0, 1fr)",
  };
}

/** Symbol per Ziehen an eine neue Stelle: in die obere oder untere Gruppe, vor das sichtbare Symbol Nummer `index` */
export function placeAct(l: Layout, id: ActId, group: "top" | "bottom", index: number, visible: (x: ActId) => boolean = (x) => !l.actHidden.includes(x)): Layout {
  const top = l.actTop.filter((x) => x !== id), bottom = l.actBottom.filter((x) => x !== id);
  const list = group === "top" ? top : bottom;
  const shown = list.filter(visible);
  const before = shown[index];
  const at = before === undefined ? list.length : list.indexOf(before);
  list.splice(at, 0, id);
  return { ...l, actTop: top, actBottom: bottom };
}
