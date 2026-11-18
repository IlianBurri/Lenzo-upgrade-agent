// Mehrere Projekte gleichzeitig: welche offen sind (beim nächsten Start wieder da) und welches Team pro Projekt arbeitet.
// Dein Buddy gehört zu keinem Team: er ist in jedem Projekt dabei.

type Store = Pick<Storage, "getItem" | "setItem">;
const OPEN_KEY = "lenzo.openProjects";
const teamKey = (root: string) => `lenzo.team:${root}`;

const readList = (raw: string | null): string[] => {
  try { const v = JSON.parse(raw ?? "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string") : []; }
  catch { return []; }
};

export const loadOpenProjects = (s: Pick<Storage, "getItem"> = localStorage) => readList(s.getItem(OPEN_KEY));
export const saveOpenProjects = (roots: string[], s: Store = localStorage) => s.setItem(OPEN_KEY, JSON.stringify([...new Set(roots)]));

const DEFAULT_TEAM_KEY = "lenzo.defaultTeam";
/** Standard-Team aus der Einrichtung: gilt für jedes Projekt, das noch kein eigenes Team hat */
export const saveDefaultTeam = (ids: string[], s: Store = localStorage) => s.setItem(DEFAULT_TEAM_KEY, JSON.stringify([...new Set(ids)]));
export const loadTeam = (root: string, s: Pick<Storage, "getItem"> = localStorage) => {
  const own = s.getItem(teamKey(root));
  return readList(own === null ? s.getItem(DEFAULT_TEAM_KEY) : own);
};
export const saveTeam = (root: string, ids: string[], s: Store = localStorage) => s.setItem(teamKey(root), JSON.stringify([...new Set(ids)]));

export function addToTeam(root: string, id: string, s: Store = localStorage): string[] {
  const next = [...new Set([...loadTeam(root, s), id])];
  saveTeam(root, next, s);
  return next;
}
export function removeFromTeam(root: string, id: string, s: Store = localStorage): string[] {
  const next = loadTeam(root, s).filter((x) => x !== id);
  saveTeam(root, next, s);
  return next;
}
/** Projekt verschoben (Entwurf gespeichert): Team und Liste der offenen Projekte ziehen mit */
export function moveProject(oldRoot: string, newRoot: string, s: Store = localStorage) {
  saveTeam(newRoot, loadTeam(oldRoot, s), s);
  saveOpenProjects(loadOpenProjects(s).map((r) => (r === oldRoot ? newRoot : r)), s);
}
