// Mehrere Projekte gleichzeitig: welche offen sind (beim nächsten Start wieder da), welches Team pro Projekt arbeitet
// und wer es managt. Dein Buddy gehört zu keinem Team: er ist in jedem Projekt dabei und managt, solange keiner gewählt ist.

type Store = Pick<Storage, "getItem" | "setItem">;
const OPEN_KEY = "lenzo.openProjects";
const teamKey = (root: string) => `lenzo.team:${root}`;
const managerKey = (root: string) => `lenzo.manager:${root}`;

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
const saveTeam = (root: string, ids: string[], s: Store = localStorage) => s.setItem(teamKey(root), JSON.stringify([...new Set(ids)]));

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

/** Gewählter Manager des Projekts (Agenten-ID) oder null */
export const loadManager = (root: string, s: Pick<Storage, "getItem"> = localStorage): string | null => s.getItem(managerKey(root)) || null;
/** null = kein eigener Manager, der Buddy übernimmt */
export const saveManager = (root: string, id: string | null, s: Store = localStorage) => s.setItem(managerKey(root), id ?? "");
/** Wer das Projekt managt: der gewählte Manager, solange er noch existiert und im Team (oder der Buddy) ist, sonst der Buddy */
export function managerOf(root: string, profiles: { id: string; personal?: boolean }[], team: string[], s: Pick<Storage, "getItem"> = localStorage): string | null {
  const chosen = loadManager(root, s);
  const buddy = profiles.find((p) => p.personal)?.id ?? null;
  if (chosen && profiles.some((p) => p.id === chosen) && (team.includes(chosen) || chosen === buddy)) return chosen;
  return buddy;
}

/** Projekt verschoben (Entwurf gespeichert): Team, Manager und Liste der offenen Projekte ziehen mit */
export function moveProject(oldRoot: string, newRoot: string, s: Store = localStorage) {
  saveTeam(newRoot, loadTeam(oldRoot, s), s);
  const m = loadManager(oldRoot, s);
  if (m) saveManager(newRoot, m, s);
  const chats = s.getItem(`lenzo.openChats:${oldRoot}`);
  if (chats) s.setItem(`lenzo.openChats:${newRoot}`, chats);
  const plan = s.getItem(`lenzo.startPlan:${oldRoot}`);
  if (plan) s.setItem(`lenzo.startPlan:${newRoot}`, plan);
  // Läuft gerade das Gespräch zum Businessplan («» = im allgemeinen Chat), geht es weiter
  const talk = s.getItem(`lenzo.businessChat:${oldRoot}`);
  if (talk !== null) s.setItem(`lenzo.businessChat:${newRoot}`, talk);
  saveOpenProjects(loadOpenProjects(s).map((r) => (r === oldRoot ? newRoot : r)), s);
}
