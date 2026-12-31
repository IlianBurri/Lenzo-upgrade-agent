// «Lenzo passt auf»: schaut bei den Pull Requests nach, bei denen du es eingeschaltet hast. Wird eine Prüfung rot, bekommt
// ein Agent den Auftrag, sie zu beheben, und du erfährst es. Übernehmen, hochladen und mergen bleiben deine Knöpfe.
// Ohne Fenster, die Befehle kommen von aussen, damit es sich prüfen lässt.
import { checkPrompt, logExcerpt, sortChecks, type GhCheck } from "./ghTasks";
import { prReviewPrompt } from "./prReview";
import type { PhoneProject } from "./phone";
import { t } from "./i18n";

/** Antwort von gh_pr (github.rs) */
export interface PullInfo {
  number: number; title: string; author: string; branch: string; base: string; url: string; sha: string;
  state: "offen" | "gemergt" | "zu"; draft: boolean; merge: "ja" | "konflikt" | "gesperrt" | "rechnet"; own: boolean;
  files: number; added: number; removed: number; checks: GhCheck[];
}
interface Watched { root: string; n: number; /** Zu diesem Stand ist schon etwas passiert */ done: string; /** Aufträge bisher */ fixes: number }
export interface Review { sha: string; state: "laeuft" | "da" | "fehler"; text: string }
export interface WatchDeps {
  invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T>;
  store: Pick<Storage, "getItem" | "setItem">;
  projects(): PhoneProject[];
  say(text: string): void;
}
const KEY = "lenzo.prWatch", MAX_FIXES = 3, MAX_CHECKS = 3;
export const WATCH_EVERY = 120_000;

/** Ein Auftrag für alle roten Prüfungen zusammen */
export const fixPrompt = (p: PullInfo, red: { c: GhCheck; log: string }[]) =>
  red.map(({ c, log }) => checkPrompt(c, { branch: p.branch, sha: p.sha, checks: null }, log)).join("\n\n---\n\n");

export function createWatch(d: WatchDeps) {
  let list: Watched[] = [];
  try { const v = JSON.parse(d.store.getItem(KEY) ?? "[]"); if (Array.isArray(v)) list = v.filter((x) => typeof x?.root === "string" && Number.isInteger(x?.n)).map((x) => ({ root: x.root, n: x.n, done: String(x.done ?? ""), fixes: Number(x.fixes) || 0 })); } catch { /* beginnt leer */ }
  const listeners = new Set<() => void>(), reviews = new Map<string, Review>();
  let version = 0, busy = false;
  const changed = () => { version++; for (const l of listeners) l(); };
  const save = () => { try { d.store.setItem(KEY, JSON.stringify(list)); } catch { /* gilt bis zum Schliessen */ } changed(); };
  const find = (root: string, n: number) => list.find((w) => w.root === root && w.n === n);
  const key = (root: string, n: number) => `${n}\n${root}`;
  const remove = (w: Watched) => { list = list.filter((x) => x !== w); save(); };

  /** Die Änderungen lesen lassen. Kostet vom Abo, darum nur auf Wunsch und beim Einschalten einmal. */
  const review = async (root: string, p: Pick<PullInfo, "number" | "title" | "sha">): Promise<void> => {
    const k = key(root, p.number), old = reviews.get(k);
    if (old?.sha === p.sha && old.state !== "fehler") return;
    const put = (r: Review) => { if (reviews.get(k) === mine || r === mine) { reviews.set(k, r); changed(); } }, mine: Review = { sha: p.sha, state: "laeuft", text: "" };
    put(mine);
    try {
      const diff = await d.invoke<string>("gh_pr_diff", { dir: root, number: p.number });
      put({ sha: p.sha, state: "da", text: (await d.invoke<string>("ai_suggest", { prompt: prReviewPrompt(p.title, diff), project: root })).trim() });
    } catch (e) { put({ sha: p.sha, state: "fehler", text: String(e).slice(0, 300) }); }
  };

  const look = async (w: Watched): Promise<void> => {
    const p = d.projects().find((x) => x.root === w.root);
    if (!p || p.locked) return;
    // Kein Netz oder abgemeldet: beim nächsten Mal wieder
    const pr = await d.invoke<PullInfo>("gh_pr", { dir: w.root, number: w.n }).catch(() => null);
    if (!pr || !list.includes(w)) return;
    const name = `«${pr.title}» (Pull Request ${pr.number})`;
    if (pr.state !== "offen") { remove(w); d.say(pr.state === "gemergt" ? t("{name} ist gemergt.", { name }) : t("{name} ist geschlossen. Lenzo passt nicht mehr darauf auf.", { name })); return; }
    // Fremder Code: die Ausgabe seiner Prüfungen soll hier keinen Auftrag auslösen
    if (!pr.own) { remove(w); return; }
    if (w.done === pr.sha || pr.checks.some((c) => c.state === "laeuft")) return;
    const red = sortChecks(pr.checks).filter((c) => c.state === "rot");
    if (!red.length) {
      if (!pr.checks.some((c) => c.state === "gut")) return;
      w.done = pr.sha; save();
      d.say(pr.merge === "konflikt" ? t("{name}: Alle Prüfungen sind grün, aber es gibt Konflikte mit «{base}».", { name, base: pr.base }) : t("{name}: Alle Prüfungen sind grün. Du kannst mergen.", { name }));
      return;
    }
    const names = red.map((c) => c.name).slice(0, 4).join(", ");
    if (w.fixes >= MAX_FIXES) { remove(w); d.say(t("{name} ist nach {n} Versuchen immer noch rot: {checks}. Schau es dir an. Lenzo versucht es nicht weiter.", { name, n: MAX_FIXES, checks: names })); return; }
    const branch = (await d.invoke<{ branch: string }>("git_status", { dir: w.root }).catch(() => null))?.branch;
    if (!branch || !list.includes(w)) return;
    if (branch !== pr.branch) { w.done = pr.sha; save(); d.say(t("{name} ist rot: {checks}. Dein Projekt ist gerade auf «{branch}». Wechsle am Laptop auf «{want}», dann kann ein Agent es beheben.", { name, checks: names, branch, want: pr.branch })); return; }
    const logs = await Promise.all(red.slice(0, MAX_CHECKS).map(async (c) => ({ c, log: c.log ? logExcerpt(await d.invoke<string>("gh_check_log", { dir: w.root, id: c.id }).catch(() => "")) : "" })));
    if (!list.includes(w)) return;
    // Zuerst merken, dann vergeben: bricht etwas ab, bleibt es lieber einmal liegen, als dass zwei daran arbeiten
    w.done = pr.sha; w.fixes++; save();
    const text = fixPrompt(pr, logs), shown = t("Pull Request {n}: rote Prüfung beheben ({checks})", { n: pr.number, checks: names });
    let r = await p.handle.order(text, true, shown);
    if (r.kind === "wahl") r = p.handle.give(r.people[0]?.id ?? "", text, shown);
    d.say(t("{name} ist rot: {checks}. {agent} behebt es und meldet sich.", { name, checks: names, agent: r.kind === "agent" ? r.name : "Lenzo" }));
  };
  const tick = async () => {
    if (busy) return;
    busy = true;
    try { for (const w of [...list]) await look(w).catch((e) => console.warn("Pull Request:", e)); } finally { busy = false; }
  };
  return {
    tick, review,
    on: (root: string, n: number) => !!find(root, n),
    /** Einschalten schaut gleich nach und lässt die Änderungen einmal lesen */
    set(root: string, p: PullInfo, on: boolean) {
      const w = find(root, p.number);
      if (on && !w && p.own && p.state === "offen") { list = [...list, { root, n: p.number, done: "", fixes: 0 }].slice(-20); save(); void review(root, p); void tick(); }
      if (!on && w) remove(w);
    },
    reviewOf: (root: string, p: Pick<PullInfo, "number" | "sha">): Review | null => { const r = reviews.get(key(root, p.number)); return r?.sha === p.sha ? r : null; },
    any: () => list.length > 0,
    version: () => version,
    subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
  };
}
export type Watch = ReturnType<typeof createWatch>;
/** Warum es gerade nicht geht, in Worten. "": mergen geht. */
export const mergeHint = (p: PullInfo): string => p.state === "gemergt" ? t("Schon gemergt.") : p.state === "zu" ? t("Dieser Pull Request ist geschlossen.") : p.draft ? t("Noch ein Entwurf. Gib ihn zuerst auf GitHub frei.")
  : p.merge === "konflikt" ? t("Passt nicht mehr zu «{base}». Lass zuerst die Konflikte lösen.", { base: p.base }) : p.merge === "rechnet" ? t("GitHub prüft gerade, ob es zusammenpasst.") : p.merge === "gesperrt" ? t("GitHub verlangt noch etwas, zum Beispiel eine Zustimmung oder eine grüne Prüfung.") : "";
/** Diese Hinweise sperren den Knopf nicht: GitHub entscheidet am Schluss selbst */
export const mergeOpen = (p: PullInfo) => p.state === "offen" && !p.draft && p.merge !== "konflikt" && p.merge !== "rechnet";
