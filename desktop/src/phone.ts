// Lenzo vom Handy bedienen: was ankommt, was die Knöpfe tun und was zurückgeht. Ohne Netz und Fenster, damit es sich prüfen lässt.
// Den Transport macht useTelegram.ts (Telegram, Discord, Slack) und phoneHub.ts (die eigene Seite), die Arbeit das Projekt (ProjectView.tsx) und der Chat (chatLink.ts).
//
// - Jede Nachricht mit Knöpfen hat eine Kennung. Dahinter steht, worum es geht: welches Projekt, welcher Agent, welcher Stand.
//   Ein alter Knopf tut nichts mehr, statt etwas Falsches zu tun.
// - Eine Antwort in Telegram («Antworten» auf eine Nachricht) geht an genau den Agenten dieser Nachricht.
// - Ist unklar, ob ein Text eine Antwort oder ein neuer Auftrag ist, fragt Lenzo nach, statt zu raten.
// - Übernommen wird nur mit deinem Knopfdruck, und nur genau der Stand, den die Nachricht zeigte.
import type { ChatLink, Checked } from "./chatLink";
import type { Files } from "./board";
import type { ChatStatus } from "./chatStatus";
import type { InboxItem } from "./inbox";
import type { Job } from "./job-store";
import { optionsOf, withoutOptions } from "./question";
import { parseCommand, type RemoteDone, type RemoteEvent } from "./remote";
import { planDone, type By, type Plan } from "./start";
import type { FileLine, View } from "./phoneLine";
import { t } from "./i18n";

export type Rows = [string, string][][];
export interface Out { text: string; rows?: Rows; to?: string; key?: string; /** Antwortfeld gleich öffnen */ reply?: boolean; /** Gilt nur, solange Lenzo läuft */ brief?: boolean;
  /** Du sitzt davor: steht auf der Seite, aber nichts klingelt */ quiet?: boolean;
  /** Dasselbe als Karte für die eigene Seite */ view?: View; root?: string; agent?: string }

export type Ordered =
  | { kind: "agent"; id: string; name: string; by: By; behind: boolean }
  | { kind: "plan"; plan: Plan }
  | { kind: "wahl"; people: { id: string; name: string }[] };
/** Was das Projekt fürs Handy kann (ein Teil von ProjectHandle) */
export interface PhoneHandle {
  ask(agentId: string, text: string, from: string): void;
  stop(id: string): void;
  /** Auftrag vergeben wie auf «Loslegen». `single`: nicht aufteilen. */
  order(text: string, single: boolean, /** Kurz, für den Verlauf */ shown?: string): Promise<Ordered>;
  give(agentId: string, text: string, shown?: string): Ordered;
  plan(): Plan | null;
  planAct(id: string, what: "start" | "ende" | { again: number }): boolean;
  planChange(id: string, wish: string): Promise<Plan | "alt" | null>;
  /** Chat eines Agenten laden, ohne ihn zu zeigen */
  wake(agentId: string): void;
  /** Board ändern (gibt danach alle Karten zurück) und eine Karte an einen Agenten geben */
  board(change: (files: Files) => Files): Promise<Files>;
  giveCard(name: string, agentName: string): void;
  /** Zeitpläne ändern, und einen gleich laufen lassen */
  jobs(change: (jobs: Job[]) => Job[]): Promise<Job[]>;
  runJob(job: Job): Promise<void>;
}
export interface PhoneProject { root: string; name: string; active: boolean; locked: boolean; agents: { id: string; name: string; status: ChatStatus }[]; handle: PhoneHandle }

export type Shot = "geschickt" | "nein" | "belegt" | { frage: { key: string; command: string } } | { fehler: string };
export interface PhoneDeps {
  send(o: Out): void;
  /** Knöpfe dieser Sache wegnehmen, oder gar nicht erst senden */
  withdraw(key: string): void;
  projects(): PhoneProject[];
  inbox(): InboxItem[];
  link(root: string, agent: string, wait?: number): Promise<ChatLink | null>;
  diff(root: string, agent: string, tree: string): Promise<string>;
  /** Bild der Seite. Ohne Erlaubnis kommt die Frage zurück. */
  shot(a: { root: string; agent: string; tree: string }, caption: string, to: string, allow?: { key: string; always: boolean }): Promise<Shot>;
  /** Gibt es überhaupt etwas zu sehen, und darf Lenzo es schon? */
  canShoot(a: { root: string; agent: string; tree: string }): Promise<"ja" | "fragen" | "nein">;
  store: Pick<Storage, "getItem" | "setItem">;
  /** Ist die eigene Seite verbunden? Dann gehört auch dorthin, was gerade nicht klingeln soll. */
  page?(): boolean;
}

interface Who { root: string; agent: string; name: string; project: string }
type Act =
  | ({ k: "frage"; text: string; options: string[] } & Who)
  | ({ k: "fertig"; tree?: string; files: number; step?: { plan: string; at: number } } & Who)
  | ({ k: "agent" } & Who)
  | { k: "plan"; root: string; plan: string }
  | { k: "wohin"; root: string; text: string; to: { label: string; act?: string; single?: boolean }[] }
  | { k: "wer"; root: string; text: string; people: { id: string; name: string }[] }
  | { k: "projekt"; roots: string[] }
  | ({ k: "bild"; tree: string; key: string; /** Die Fertig-Meldung, zu der es gehört */ of?: string } & Who)
  | ({ k: "pruefen"; tree: string; key: string } & Who)
  | { k: "freigabe" };

const ACTS = "lenzo.phoneActs", ROOT = "lenzo.phoneProject";
const MAX_ACTS = 150;
/** So lange gilt «Schreib jetzt …», wenn du nicht direkt auf die Nachricht antwortest */
const EXPECT = 10 * 60_000;
const MAX_DIFF = 3, DIFF_PART = 3600;

const doneKey = (root: string, agent: string) => `fertig:${agent}:${root}`;
const planKey = (id: string) => `plan:${id}`;
const short = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);
const line = (s: string, max = 60) => short(s.replace(/\s+/g, " ").trim(), max);
const btn = (label: string, id: string, verb: string): [string, string] => [label, `a:${id}:${verb}`];

/** Dateien mit + und −, die grössten zuerst nicht nötig: Reihenfolge wie auf der Karte */
export function filesText(c: { files: { path: string; status: string; added: number | null; removed: number | null }[] }, max = 8): string {
  const rows = c.files.slice(0, max).map((f) => `${f.path}${f.status !== "geändert" ? ` (${f.status})` : ""}${f.added !== null ? ` +${f.added}` : ""}${f.removed ? ` −${f.removed}` : ""}`);
  if (c.files.length > max) rows.push(t("und {n} weitere", { n: c.files.length - max }));
  return rows.join("\n");
}
/** Lange Nachricht in Stücke teilen, möglichst zwischen zwei Zeilen */
export function pieces(text: string, max: number): string[] {
  const out: string[] = [];
  let rest = text;
  while (rest.length > max) {
    const nl = rest.lastIndexOf("\n", max), at = nl > max / 2 ? nl : max;
    out.push(rest.slice(0, at).trimEnd());
    rest = rest.slice(at).replace(/^\n+/, "");
  }
  return [...out, rest];
}
/** Dateien, in denen der Agent Konfliktmarken stehen liess. Am Handy sieht man das sonst kaum. */
export function leftMarkers(diff: string): string[] {
  const out = new Set<string>();
  let file = "";
  for (const l of diff.split("\n")) {
    const f = /^diff --git a\/.* b\/(.*)$/.exec(l);
    if (f) file = f[1]; else if (/^\+(<{7}|>{7}) /.test(l)) out.add(file);
  }
  return [...out];
}
/** Unterschied ohne Git-Kopfzeilen, in Stücken für eine Nachricht. `more`: es gab noch mehr. */
export function diffParts(diff: string, size = DIFF_PART, max = MAX_DIFF): { parts: string[]; more: boolean } {
  const lines = diff.split("\n").flatMap((l) => {
    if (/^(index |--- |\+\+\+ |old mode|new mode|similarity|deleted file|new file)/.test(l)) return [];
    const file = /^diff --git a\/.* b\/(.*)$/.exec(l);
    return file ? ["", `▪ ${file[1]}`] : l.startsWith("@@") ? ["…"] : [short(l, 300)];
  });
  const parts: string[] = [];
  let cur = "";
  for (const l of lines) {
    if (cur && cur.length + l.length + 1 > size) { parts.push(cur.trim()); cur = ""; }
    cur += `${l}\n`;
  }
  if (cur.trim()) parts.push(cur.trim());
  return { parts: parts.slice(0, max), more: parts.length > max };
}
export function planText(p: Plan, name: (id: string) => string, project: string): string {
  const mark = { offen: "○", laeuft: "▶", bereit: "◉", fertig: "✓", stopp: "‖" };
  const rows = p.steps.map((s, i) => {
    const after = !p.started && s.after.length ? ` (${t("nach {n}", { n: s.after.map((a) => a + 1).join(", ") })})` : "";
    const state = !p.started ? "" : s.state === "bereit" ? `: ${s.red ? t("Prüfung rot, noch nicht übernommen") : t("Fertig, noch nicht übernommen")}` : s.state === "stopp" ? `: ${t("Angehalten")}` : "";
    return `${p.started ? mark[s.state] : `${i + 1}.`} ${name(s.agent)}: ${s.title}${after}${state}`;
  });
  return [p.started ? t("Plan in {project}", { project }) : t("So würde Lenzo es aufteilen ({project}):", { project }), ...rows].join("\n");
}

export function createPhone(d: PhoneDeps) {
  // ---- Kennungen ----
  let acts: [string, Act][] = [];
  try { const v = JSON.parse(d.store.getItem(ACTS) ?? "[]"); if (Array.isArray(v)) acts = v.filter((x) => Array.isArray(x) && typeof x[0] === "string" && typeof x[1]?.k === "string"); } catch { /* beginnt leer */ }
  const remember = (a: Act, id = crypto.randomUUID().slice(0, 10)): string => {
    acts = [...acts, [id, a] as [string, Act]].slice(-MAX_ACTS);
    try { d.store.setItem(ACTS, JSON.stringify(acts)); } catch { /* dann gelten die Knöpfe bis zum Neustart */ }
    return id;
  };
  const recall = (id: string) => acts.find(([x]) => x === id)?.[1];
  let expect: { act: string; at: number } | null = null;
  /** Diese Kennungen werden gerade ausgeführt: ein zweiter Druck tut nichts */
  const running = new Set<string>();

  const say = (text: string, more: Omit<Out, "text"> = {}) => d.send({ text, ...more });
  const project = (root?: string): PhoneProject | undefined => {
    const list = d.projects();
    if (root !== undefined) return list.find((p) => p.root === root);
    let mine = "";
    try { mine = d.store.getItem(ROOT) ?? ""; } catch { /* egal */ }
    return list.find((p) => p.root === mine) ?? list.find((p) => p.active) ?? list[list.length - 1];
  };
  const nameIn = (p: PhoneProject | undefined, id: string) => (id ? p?.agents.find((a) => a.id === id)?.name ?? t("Agent") : t("Der allgemeine Chat"));
  const closed = (name: string) => t("Das Projekt {project} ist in Lenzo nicht offen. Öffne es zuerst am Laptop.", { project: name });
  const expired = () => t("Das ist nicht mehr aktuell. /status zeigt, was offen ist.");

  /** Wer nach einer Änderung am Plan jetzt dran ist, oder dass alles fertig ist */
  const nextText = (p: PhoneProject, before: Plan | null): string => {
    const now = p.handle.plan();
    if (!now || !before || now.id !== before.id) return "";
    if (planDone(now)) return t("Alle Aufgaben des Plans sind erledigt.");
    return now.steps.filter((s, i) => s.state === "laeuft" && before.steps[i]?.state !== "laeuft").map((s) => t("{name} beginnt jetzt mit «{task}».", { name: nameIn(p, s.agent), task: s.title })).join("\n");
  };

  // ---- Aufträge ----
  const showPlan = (p: PhoneProject, plan: Plan, quiet = false) => {
    const id = remember({ k: "plan", root: p.root, plan: plan.id });
    const view: View = { k: "plan", project: p.name, order: short(plan.text, 1500), steps: plan.steps.map((s) => ({ name: nameIn(p, s.agent), title: s.title, after: s.after })) };
    say(planText(plan, (a) => nameIn(p, a), p.name), { view, quiet, root: p.root, to: id, key: planKey(plan.id), rows: [[btn(t("Loslegen"), id, "start")], [btn(t("Plan ändern"), id, "anders"), btn(t("Abbrechen"), id, "ende")]] });
  };
  const told = (p: PhoneProject, r: Ordered, text: string) => {
    if (r.kind === "plan") { showPlan(p, r.plan); return; }
    if (r.kind === "wahl") {
      const id = remember({ k: "wer", root: p.root, text, people: r.people });
      say(`${t("Wer soll das machen?")}\n«${line(text, 200)}»`, { rows: r.people.slice(0, 8).map((x, i) => [btn(x.name, id, String(i))]), key: `wer:${id}` });
      return;
    }
    const id = remember({ k: "agent", root: p.root, agent: r.id, name: r.name, project: p.name });
    say([t("{name} übernimmt ({project}).", { name: r.name, project: p.name }), r.behind && t("{name} macht zuerst die laufende Arbeit fertig.", { name: r.name }), r.by === "stichwort" && t("Lenzo konnte kein Modell fragen und hat nach Stichworten gewählt.")].filter(Boolean).join("\n"), { to: id });
  };
  const order = async (root: string | undefined, text: string, single = false) => {
    const p = project(root);
    if (!p) { say(root === undefined ? t("Gerade ist kein Projekt offen. Öffne in Lenzo ein Projekt, dann geht es los.") : expired()); return; }
    if (p.locked) { say(t("{project} braucht zuerst einen Plan. Füll ihn am Laptop aus, dann geht es los.", { project: p.name })); return; }
    // Die Auswahl dauert ein paar Sekunden: nur wenn es wirklich länger geht, kommt eine Zwischenmeldung
    const slow = setTimeout(() => say(t("Angekommen. Lenzo schaut, wer das am besten macht …")), 5000);
    try { told(p, await p.handle.order(text, single), text); } finally { clearTimeout(slow); }
  };
  /** Nachricht an einen bestimmten Agenten: Antwort, Wunsch oder Hinweis */
  const toAgent = (a: Who, text: string, note: string): boolean => {
    const p = project(a.root);
    if (!p) { say(closed(a.project)); return false; }
    p.handle.ask(a.agent, text, "Handy");
    say(note, { to: remember({ k: "agent", root: a.root, agent: a.agent, name: a.name, project: a.project }) });
    return true;
  };
  const change = async (a: Extract<Act, { k: "plan" }>, wish: string) => {
    const p = project(a.root);
    const r = p ? await p.handle.planChange(a.plan, wish) : "alt";
    if (r === "alt" || !p) { say(expired()); return; }
    if (!r) { say(t("Lenzo konnte den Plan nicht ändern. Versuch es nochmals oder starte ihn so.")); return; }
    d.withdraw(planKey(a.plan));
    showPlan(p, r);
  };
  const openAsk = (a: Who, text?: string) => d.inbox().find((x) => x.kind === "frage" && x.root === a.root && x.agentId === a.agent && (text === undefined || x.text === text));
  /** Text zu einer bestimmten Sache */
  const reply = async (a: Act, text: string) => {
    if (a.k === "frage" || a.k === "agent" || a.k === "fertig") {
      const q = openAsk(a);
      toAgent(a, text, q ? t("Deine Antwort geht an {name}.", { name: a.name }) : t("Geht an {name}.", { name: a.name }));
    } else if (a.k === "plan") await change(a, text);
    else if (a.k === "freigabe") say(t("Eine Freigabe entscheidest du mit den Knöpfen unter der Nachricht."));
    else await fresh(text);
  };
  /** Text ohne Bezug: Auftrag, oder nachfragen, wenn gerade etwas offen ist */
  const fresh = async (text: string) => {
    const p = project(), draft = p?.handle.plan();
    const to: { label: string; act?: string; single?: boolean }[] = [];
    const seen = new Set<string>();
    for (const q of d.inbox()) {
      if (q.kind !== "frage" || seen.has(`${q.agentId}\n${q.root}`) || to.length >= 4) continue;
      seen.add(`${q.agentId}\n${q.root}`);
      to.push({ label: t("Antwort an {name}", { name: q.agent }), act: remember({ k: "frage", root: q.root, agent: q.agentId, name: q.agent, project: q.project, text: q.text, options: [] }) });
    }
    if (p && draft && !draft.started) to.push({ label: t("Plan ändern"), act: remember({ k: "plan", root: p.root, plan: draft.id }) });
    if (!p || !to.length) { await order(undefined, text); return; }
    // Ein Entwurf bleibt stehen: der neue Auftrag geht dann ungeteilt an einen Agenten
    to.push({ label: t("Neuer Auftrag"), single: !!draft && !draft.started });
    const id = remember({ k: "wohin", root: p.root, text, to });
    say(`${t("Wofür ist das?")}\n«${line(text, 200)}»`, { rows: to.map((x, i) => [btn(x.label, id, String(i))]), key: `wohin:${id}` });
  };

  // ---- Stand ----
  const status = async () => {
    const list = d.projects();
    if (!list.length) { say(t("Kein Projekt offen.")); return; }
    const here = project()?.root;
    for (const p of [...list].sort((a, b) => Number(b.root === here) - Number(a.root === here)).slice(0, 5)) {
      const plan = p.handle.plan(), out: string[] = [], rows: Rows = [];
      out.push(plan && !planDone(plan) ? planText(plan, (a) => nameIn(p, a), p.name) : p.name);
      for (const a of p.agents) {
        const asks = d.inbox().filter((x) => x.root === p.root && x.agentId === a.id);
        const works = ["denkt", "schreibt", "arbeitet", "wartet", "freigabe"].includes(a.status);
        if (!works && !asks.length) continue;
        const l = await d.link(p.root, a.id);
        const steps = l?.recent() ?? [];
        out.push("", `${nameIn(p, a.id)}: ${asks.length ? t("wartet auf dich") : a.status === "wartet" ? t("Wartet") : t("Arbeitet")}`, ...steps.map((s) => `- ${s}`), ...asks.map((x) => `? ${line(x.text, 200)}`));
        const id = remember({ k: "agent", root: p.root, agent: a.id, name: nameIn(p, a.id), project: p.name });
        rows.push([btn(t("{name} schreiben", { name: nameIn(p, a.id) }), id, "schreiben"), ...(works ? [btn(t("{name} stoppen", { name: nameIn(p, a.id) }), id, "stopp")] : [])]);
      }
      for (const a of p.agents) {
        if (!a.id || ["denkt", "schreibt", "arbeitet"].includes(a.status)) continue;
        const c = await (await d.link(p.root, a.id))?.changes().catch(() => null);
        if (!c?.files.length) continue;
        out.push("", t("{name}: {files} bereit zum Übernehmen", { name: a.name, files: files(c.files.length) }));
        const id = remember({ k: "fertig", root: p.root, agent: a.id, name: a.name, project: p.name, tree: c.tree, files: c.files.length });
        rows.push([btn(t("{name} ansehen", { name: a.name }), id, "karte")]);
      }
      if (out.length === 1) out.push(t("Gerade arbeitet niemand."));
      if (plan && !plan.started) { const id = remember({ k: "plan", root: p.root, plan: plan.id }); rows.push([btn(t("Loslegen"), id, "start"), btn(t("Plan ändern"), id, "anders")]); }
      say(out.join("\n"), { rows, key: `stand:${p.root}` });
    }
  };
  const files = (n: number) => (n === 1 ? t("1 Datei") : t("{n} Dateien", { n }));
  const chooseProject = (word: string) => {
    const list = d.projects();
    if (!list.length) { say(t("Kein Projekt offen.")); return; }
    const hit = word ? list.find((p) => p.name.toLowerCase() === word.toLowerCase()) ?? list.find((p) => p.name.toLowerCase().includes(word.toLowerCase())) : undefined;
    if (hit) { useProject(hit); return; }
    const id = remember({ k: "projekt", roots: list.map((p) => p.root) });
    say(t("Für welches Projekt sind deine Aufträge? Hier stehen die, die in Lenzo offen sind."), { rows: list.slice(0, 10).map((p, i) => [btn(`${p.root === project()?.root ? "✓ " : ""}${p.name}`, id, String(i))]), key: `projekt:${id}` });
  };
  const useProject = (p: PhoneProject) => { try { d.store.setItem(ROOT, p.root); } catch { /* egal */ } say(t("Deine Aufträge gehen jetzt an {project}.", { project: p.name })); };

  // ---- Ergebnis ----
  const doneView = (w: Who, c: { files: FileLine[] } | null, more: Partial<Extract<View, { k: "fertig" }>> = {}): { view: View; root: string; agent: string } => ({
    root: w.root, agent: w.agent,
    view: { k: "fertig", name: w.name, project: w.project, ok: true, text: "", files: (c?.files ?? []).slice(0, 60).map((f) => ({ path: f.path, status: f.status, added: f.added, removed: f.removed })), check: null, task: "", open: [], warn: "", next: "", ...more },
  });
  const doneRows = (id: string, a: { tree?: string; files: number; step?: unknown }, o: { red: boolean; check: boolean; shot: boolean }): Rows => {
    const rows: Rows = [];
    if (a.tree) rows.push([btn(o.red ? t("Trotzdem übernehmen") : t("Übernehmen"), id, "nimm"), btn(t("Verwerfen"), id, "weg")], [btn(t("Änderungen zeigen"), id, "zeig"), btn(t("Etwas anpassen"), id, "schreiben")]);
    if (a.tree && o.shot) rows.push([btn(t("Bild zeigen"), id, "bild")]);
    if (a.tree && o.check) rows.push([btn(t("Prüfen lassen"), id, "pruefen")]);
    if (!a.tree && a.step) rows.push([btn(t("Nochmals"), id, "nochmals"), btn(t("Etwas schreiben"), id, "schreiben")]);
    return rows;
  };
  const markers = async (it: { root: string; agent: string; tree: string } | null): Promise<string> => {
    const list = it ? leftMarkers(await d.diff(it.root, it.agent, it.tree).catch(() => "")) : [];
    return list.length ? t("Achtung: Hier stehen noch Konfliktmarken (<<<<<<<): {files}. Lass das zuerst anpassen.", { files: list.slice(0, 5).join(", ") }) : "";
  };
  /** Nach «Prüfen lassen»: die alte Karte gilt nicht mehr, diese hier sagt, wie es steht, und hat die passenden Knöpfe */
  const checked = async (w: Who & { tree: string }, l: ChatLink, r: Checked) => {
    const c = await l.changes();
    if (c?.tree !== w.tree) { say(`${w.name}: ${r.title}`); return; }
    const a = { k: "fertig" as const, ...w, files: c.files.length }, id = remember(a), it = { root: w.root, agent: w.agent, tree: w.tree };
    const shot = await d.canShoot(it), marks = await markers(it), key = doneKey(w.root, w.agent);
    d.withdraw(key);
    say([`${t("Geprüft")}: ${t("{agent} in {project}", { agent: w.name, project: w.project })}`, r.title, r.red && r.why && short(r.why, 800), `${t("{files} geändert", { files: files(c.files.length) })}, ${t("noch nicht im Projekt")}:\n${filesText(c)}`, marks].filter(Boolean).join("\n\n"),
      { to: id, key, rows: doneRows(id, a, { red: r.red || !!marks, check: false, shot: shot !== "nein" }), ...doneView(w, c, { check: { title: r.title, red: r.red, good: r.good, asks: false }, text: r.red ? short(r.why, 800) : "", warn: marks }) });
  };
  const done = async (r: RemoteDone, quiet = false) => {
    const where = t("{agent} in {project}", { agent: r.agent, project: r.project });
    const text = r.text.trim() || t("(keine Antwort)");
    if (r.routine) { say(`${r.ok ? "" : `${t("Problem")}: `}${where}\n\n${short(text, 3500)}`, { quiet }); return; }
    const head = `${r.ok ? t("Fertig") : t("Problem")}: ${where}`;
    if (r.root === undefined || r.agentId === undefined) { say(`${head}\n\n${short(text, 3500)}`, { quiet }); return; }
    const p = project(r.root), plan = p?.handle.plan(), c = r.changes?.files.length ? r.changes : null;
    const at = !plan?.started ? -1 : r.step?.plan === plan.id && plan.steps[r.step.at] ? r.step.at : plan.steps.findIndex((s) => s.agent === r.agentId && (s.state === "bereit" || s.state === "stopp"));
    // Ohne Änderungen gibt es nichts zu übernehmen: der Schritt ist schon abgehakt, und der nächste läuft
    const next = at < 0 || plan!.steps[at].state !== "fertig" ? "" : planDone(plan!) ? t("Alle Aufgaben des Plans sind erledigt.")
      : plan!.steps.filter((s) => s.state === "laeuft" && s.after.includes(at)).map((s) => t("{name} beginnt jetzt mit «{task}».", { name: nameIn(p, s.agent), task: s.title })).join("\n");
    const who = { root: r.root, agent: r.agentId, name: r.agent, project: r.project };
    const a: Extract<Act, { k: "fertig" }> = { k: "fertig", ...who, tree: c?.tree, files: c?.files.length ?? 0, ...(plan && at >= 0 && plan.steps[at].state === "stopp" ? { step: { plan: plan.id, at } } : {}) };
    const id = remember(a), it = c && { root: r.root, agent: r.agentId, tree: c.tree };
    const shot = it ? await d.canShoot(it) : "nein", marks = await markers(it);
    const parts = [
      at >= 0 ? `${head}\n${t("Aufgabe {n} von {all}", { n: at + 1, all: plan!.steps.length })}: ${plan!.steps[at].title}` : head,
      short(text, c ? 1800 : 3300),
      r.open?.length ? `${t("Noch offen:")}\n${r.open.slice(0, 6).map((o) => `- ${line(o, 200)}`).join("\n")}` : "",
      c ? `${t("{files} geändert", { files: files(c.files.length) })}, ${t("noch nicht im Projekt")}:\n${filesText(c)}` : "",
      r.check && c ? r.check.title : "",
      marks,
      next,
    ];
    // Ältere Knöpfe zu diesem Agenten meinen einen früheren Stand
    const key = doneKey(r.root, r.agentId);
    d.withdraw(key);
    say(parts.filter(Boolean).join("\n\n"), { to: id, key, quiet, rows: doneRows(id, a, { red: !!r.check?.red || !!marks, check: !!r.check?.asks, shot: shot === "fragen" || (quiet && shot === "ja") }),
      ...doneView(who, c, { ok: r.ok, text: short(text, 6000), check: r.check && c ? { title: r.check.title, red: r.check.red, good: r.check.good, asks: r.check.asks } : null, task: at >= 0 ? `${t("Aufgabe {n} von {all}", { n: at + 1, all: plan!.steps.length })}: ${plan!.steps[at].title}` : "", open: (r.open ?? []).slice(0, 6).map((o) => line(o, 200)), warn: marks, next }) });
    // Sitzt du davor, startet Lenzo nicht von selbst eine App für ein Bild
    if (it && shot === "ja" && !quiet) await picture({ ...who, tree: it.tree }, id, undefined, true);
  };
  const picture = async (a: Who & { tree: string }, to: string, allow?: { key: string; always: boolean }, quiet = false) => {
    const r = await d.shot(a, `${a.name} · ${a.project}`, to, allow);
    if (r === "geschickt" || (quiet && (typeof r === "string" || "fehler" in r))) return;
    if (typeof r === "string") { say(r === "belegt" ? t("Am Laptop läuft gerade eine App zum Ausprobieren. Danach geht es wieder.") : t("Dafür gibt es hier nichts zu sehen.")); return; }
    if ("fehler" in r) { say(`${t("Das Bild hat nicht geklappt.")}\n${short(r.fehler, 500)}`); return; }
    const id = remember({ k: "bild", root: a.root, agent: a.agent, name: a.name, project: a.project, tree: a.tree, key: r.frage.key, of: to });
    say(`${t("Für das Bild muss Lenzo die App starten. Dabei läuft auf deinem Laptop auch Code, den der Agent geschrieben hat.")}\n\n${short(r.frage.command, 1500)}`,
      { key: `bild:${id}`, to, root: a.root, agent: a.agent, rows: [[btn(t("Einmal erlauben"), id, "einmal"), btn(t("In diesem Projekt erlauben"), id, "immer")], [btn(t("Nein"), id, "nein")]] });
  };
  const takeOver = async (a: Extract<Act, { k: "fertig" }>, id: string) => {
    const p = project(a.root), l = p && await linkOf(p, a.agent);
    if (!p || !l) { say(closed(a.project)); return; }
    const before = p.handle.plan(), r = await l.take(a.tree!);
    if (r.state === "ok") { say([t("{files} ins Projekt übernommen.", { files: files(r.files) }), nextText(p, before)].filter(Boolean).join("\n")); return; }
    if (r.state === "konflikt") {
      say(`${t("Dieselben Stellen sind im Projekt inzwischen anders:")} ${r.files.slice(0, 8).join(", ")}. ${t("Es wurde nichts übernommen.")}`, { to: id, key: doneKey(a.root, a.agent), rows: [[btn(t("{name} anpassen lassen", { name: a.name }), id, "angleichen"), btn(t("Verwerfen"), id, "weg")]] });
      return;
    }
    say(oldState(r.state, a.name));
  };
  const oldState = (s: "alt" | "weg" | "arbeitet", name: string) =>
    s === "arbeitet" ? t("{name} arbeitet gerade. Das neue Ergebnis kommt, sobald es fertig ist.", { name }) : s === "alt" ? t("{name} hat inzwischen weitergearbeitet. Schau mit /status, was jetzt bereitliegt.", { name }) : t("Hier ist nichts mehr offen.");
  const linkOf = async (p: PhoneProject, agent: string) => (await d.link(p.root, agent)) ?? (p.handle.wake(agent), await d.link(p.root, agent, 6000));

  // ---- Knöpfe ----
  /** Gibt die kurze Meldung zurück, die Telegram beim Druck zeigt */
  const press = async (id: string, verb: string): Promise<string> => {
    const a = recall(id);
    if (!a) return expired();
    const write = (text: string, act = id) => { expect = { act, at: Date.now() }; say(text, { to: act, reply: true }); return ""; };
    switch (a.k) {
      case "frage": {
        const answer = a.options[Number(verb)];
        if (answer === undefined || !openAsk(a, a.text)) return t("Schon beantwortet.");
        return toAgent(a, answer, `${a.name}: ${answer}`) ? t("Deine Antwort geht an {name}.", { name: a.name }) : "";
      }
      case "agent":
        if (verb === "schreiben") return write(t("Was soll {name} wissen oder tun? Antworte auf diese Nachricht.", { name: a.name }));
        if (verb === "stopp") {
          const p = project(a.root);
          if (!p) return closed(a.project);
          d.withdraw(`stand:${a.root}`);
          p.handle.stop(a.agent);
          say(t("{name} ist gestoppt. Was schon gebaut ist, bleibt erhalten.", { name: a.name }), { to: id });
          return t("Gestoppt");
        }
        return expired();
      case "plan": {
        const p = project(a.root), before = p?.handle.plan();
        if (!p || before?.id !== a.plan || before.started) { d.withdraw(planKey(a.plan)); return expired(); }
        if (verb === "anders") return write(t("Was soll am Plan anders sein? Antworte auf diese Nachricht."));
        if (!p.handle.planAct(a.plan, verb === "start" ? "start" : "ende")) return expired();
        d.withdraw(planKey(a.plan));
        say(verb === "start" ? nextText(p, before) || t("Der Plan läuft.") : t("Der Plan ist verworfen."));
        return verb === "start" ? t("Los geht's") : "";
      }
      case "wohin": case "wer": case "projekt": {
        d.withdraw(`${a.k}:${id}`);
        const n = Number(verb);
        if (a.k === "projekt") { const p = project(a.roots[n]); if (!p) return expired(); useProject(p); return ""; }
        if (a.k === "wer") {
          const p = project(a.root), who = a.people[n];
          if (!p || !who) return expired();
          told(p, p.handle.give(who.id, a.text), a.text);
          return "";
        }
        const to = a.to[n], act = to?.act && recall(to.act);
        if (!to || (to.act && !act)) return expired();
        if (act) await reply(act, a.text); else await order(a.root, a.text, to.single);
        return "";
      }
      case "fertig": {
        const p = project(a.root);
        if (!p) return closed(a.project);
        if (verb === "schreiben") return write(t("Was soll {name} wissen oder tun? Antworte auf diese Nachricht.", { name: a.name }));
        if (verb === "nochmals") {
          if (!a.step || !p.handle.planAct(a.step.plan, { again: a.step.at })) return expired();
          d.withdraw(doneKey(a.root, a.agent));
          say(t("{name} versucht es nochmals.", { name: a.name }), { to: id });
          return "";
        }
        if (!a.tree) return expired();
        if (verb === "nimm") { await takeOver(a, id); return ""; }
        if (verb === "weg") { say(t("Die Änderungen von {name} an {files} verwerfen? Dein Projekt bleibt, wie es ist.", { name: a.name, files: files(a.files) }), { key: `weg:${id}`, rows: [[btn(t("Ja, verwerfen"), id, "wegja"), btn(t("Nein"), id, "wegnein")]] }); return ""; }
        if (verb === "wegnein") { d.withdraw(`weg:${id}`); return t("Alles bleibt, wie es ist."); }
        const l = await linkOf(p, a.agent);
        if (!l) return closed(a.project);
        if (verb === "wegja") {
          d.withdraw(`weg:${id}`);
          const r = await l.discard(a.tree);
          say(r.state === "ok" ? t("Änderungen verworfen. Dein Projekt ist unverändert.") : oldState(r.state === "konflikt" ? "alt" : r.state, a.name));
          return "";
        }
        if (verb === "angleichen") {
          d.withdraw(doneKey(a.root, a.agent));
          say(await l.catchUp() ? t("{name} passt die Änderungen an den neuen Stand an.", { name: a.name }) : expired(), { to: id });
          return "";
        }
        const now = await l.changes();
        if (now?.tree !== a.tree) return oldState(now ? "alt" : "weg", a.name);
        if (verb === "karte") {
          const c = l.checkAsks(a.tree);
          d.withdraw(doneKey(a.root, a.agent));
          say(`${a.name} · ${a.project}\n${t("{files} geändert", { files: files(now.files.length) })}, ${t("noch nicht im Projekt")}:\n${filesText(now, 20)}`,
            { to: id, key: doneKey(a.root, a.agent), rows: doneRows(id, a, { red: false, check: !!c, shot: (await d.canShoot({ root: a.root, agent: a.agent, tree: a.tree })) !== "nein" }), ...doneView(a, now) });
          return "";
        }
        if (verb === "zeig") {
          const { parts, more } = diffParts(await d.diff(a.root, a.agent, a.tree));
          if (!parts.length) return t("Hier gibt es keinen lesbaren Text.");
          parts.forEach((x, i) => say(i === parts.length - 1 && more ? `${x}\n\n${t("Der Rest ist zu lang fürs Handy. Du siehst ihn am Laptop.")}` : x, { to: id }));
          return "";
        }
        if (verb === "bild") { await picture({ root: a.root, agent: a.agent, name: a.name, project: a.project, tree: a.tree }, id); return ""; }
        if (verb === "pruefen") {
          const c = l.checkAsks(a.tree);
          if (!c) return t("Hier wartet keine Prüfung mehr auf dich.");
          const q = remember({ k: "pruefen", root: a.root, agent: a.agent, name: a.name, project: a.project, tree: a.tree, key: c.key });
          say(`${t("Darf Lenzo das zum Prüfen ausführen? Dabei läuft auf deinem Laptop auch Code, den der Agent geschrieben hat.")}\n\n${short(`${c.command}${c.scripts.map(([n, s]) => `\n  ${n}: ${s}`).join("")}`, 1500)}`,
            { key: `pruefen:${q}`, to: id, root: a.root, agent: a.agent, rows: [[btn(t("Einmal erlauben"), q, "einmal"), btn(t("In diesem Projekt erlauben"), q, "immer")], [btn(t("Nein"), q, "nein")]] });
          return "";
        }
        return expired();
      }
      case "bild": case "pruefen": {
        d.withdraw(`${a.k}:${id}`);
        if (verb !== "einmal" && verb !== "immer") return t("Abgelehnt");
        const p = project(a.root), always = verb === "immer";
        if (!p) return closed(a.project);
        if (a.k === "bild") {
          const to = a.of && recall(a.of) ? a.of : remember({ k: "fertig", root: a.root, agent: a.agent, name: a.name, project: a.project, tree: a.tree, files: 0 });
          say(t("Lenzo startet die App und macht ein Bild. Das dauert einen Moment.")); await picture(a, to, { key: a.key, always });
          return "";
        }
        const l = await linkOf(p, a.agent);
        if (l) say(t("Lenzo prüft…"));
        const r = await l?.allowCheck(a.tree, a.key, always);
        if (l && r) await checked({ root: a.root, agent: a.agent, name: a.name, project: a.project, tree: a.tree }, l, r); else say(expired());
        return "";
      }
      default: return expired();
    }
  };

  // Eins nach dem andern: zwei Aufträge kurz nacheinander sollen sich nicht überholen
  let line1: Promise<unknown> = Promise.resolve();
  const inOrder = <T>(fn: () => Promise<T>): Promise<T> => { const r = line1.then(fn); line1 = r.catch(() => {}); return r; };

  const tried = async (fn: () => Promise<unknown>) => { try { await fn(); } catch (e) { say(`${t("Das hat nicht geklappt.")}\n${short(String(e), 500)}`); } };

  return {
    /** Text vom Handy. `to`: die Nachricht, auf die geantwortet wurde. */
    text: (text: string, to?: string, now = Date.now()) => inOrder(async () => {
      const waits = expect && now - expect.at < EXPECT ? expect.act : null;
      expect = null;
      const c = parseCommand(text), about = to ?? waits, a = about ? recall(about) : undefined;
      try {
        if (c.kind === "hilfe") say(help());
        else if (c.kind === "status") await status();
        else if (c.kind === "projekt") chooseProject(c.text ?? "");
        else if (!c.text) say(help());
        else if (a) await reply(a, c.text);
        else await fresh(c.text);
      } catch (e) { say(`${t("Das hat nicht geklappt.")}\n${short(String(e), 500)}`); }
    }),
    /** Knopfdruck. null, wenn die Daten nicht von hier sind. */
    button: async (data: string): Promise<string | null> => {
      const m = /^a:([\w-]+):(\w+)$/.exec(data);
      if (!m) return null;
      if (running.has(m[1])) return t("Läuft schon.");
      running.add(m[1]);
      try { return await press(m[1], m[2]); }
      catch (e) { say(`${t("Das hat nicht geklappt.")}\n${short(String(e), 500)}`); return ""; }
      finally { running.delete(m[1]); }
    },
    /** Was in den Chats passiert. `quiet`: du sitzt davor, Ergebnisse braucht das Handy dann nicht. */
    event: async (e: RemoteEvent, quiet: boolean, buttonData: (allow: boolean, id: string) => string) => {
      if (e.type === "approval") {
        const a = e.approval;
        say(`${a.critical ? `${t("Wichtiger Schritt.")} ` : ""}${t("{agent} ({project}) möchte: {title}", { agent: a.agent, project: a.project, title: a.title })}${a.detail ? `\n${short(a.detail, 1500)}` : ""}`,
          { rows: [[[t("Erlauben"), buttonData(true, a.id)], [t("Ablehnen"), buttonData(false, a.id)]]], key: a.id, brief: true, to: remember({ k: "freigabe" }), root: a.root, agent: a.agentId,
            view: { k: "freigabe", name: a.agent, project: a.project, title: a.title, detail: short(a.detail, 4000), critical: a.critical } });
      } else if (e.type === "question" && (!e.question.restored || d.page?.())) {
        const q = e.question, options = optionsOf(q.text);
        const id = remember({ k: "frage", root: q.root, agent: q.agentId, name: q.agent, project: q.project, text: q.text, options });
        say([`${t("{agent} in {project}", { agent: q.agent, project: q.project })}: ${t("Frage an dich")}`, q.context && short(q.context, 1200), short(options.length ? withoutOptions(q.text) : q.text, 2000), !options.length && t("Antworte auf diese Nachricht.")].filter(Boolean).join("\n\n"),
          { to: id, key: q.id, reply: !options.length, rows: options.map((o, i) => [btn(o, id, String(i))]), quiet: !!q.restored, root: q.root, agent: q.agentId,
            view: { k: "frage", name: q.agent, project: q.project, text: options.length ? withoutOptions(q.text) : q.text, context: short(q.context ?? "", 4000) } });
      } else if (e.type === "closed") d.withdraw(e.id);
      else if (e.type === "settled") d.withdraw(doneKey(e.root, e.agentId));
      else if (e.type === "note") { if (!quiet || d.page?.()) say(e.text, { quiet }); }
      else if (e.type === "done" && (!quiet || d.page?.())) await done(e.done, quiet);
    },
    // ---- Nur für die eigene Seite: dort ist klar, wofür ein Text ist, darum ohne Nachfrage ----
    /** Neuer Auftrag im gewählten Projekt. Wartet schon ein Plan auf dich, geht dieser hier ungeteilt an einen Agenten. */
    order: (root: string, text: string) => inOrder(() => tried(() => { const p = project(root)?.handle.plan(); return order(root, text, !!p && !p.started); })),
    write: (root: string, agent: string, text: string) => inOrder(() => tried(async () => {
      const p = project(root);
      if (!p) { say(expired()); return; }
      const w = { root, agent, name: nameIn(p, agent), project: p.name }, q = openAsk(w);
      toAgent(w, text, q ? t("Deine Antwort geht an {name}.", { name: w.name }) : t("Geht an {name}.", { name: w.name }));
    })),
    stop: (root: string, agent: string) => { const p = project(root); if (!p) return; p.handle.stop(agent); say(t("{name} ist gestoppt. Was schon gebaut ist, bleibt erhalten.", { name: nameIn(p, agent) })); },
    use: (root: string) => { const p = project(root); if (p) try { d.store.setItem(ROOT, p.root); } catch { /* egal */ } },
    here: () => project()?.root ?? "",
    /** Der ganze Unterschied zu einem Ergebnis */
    changes: async (act: string): Promise<string | null> => { const a = recall(act); return a?.k === "fertig" && a.tree ? d.diff(a.root, a.agent, a.tree) : null; },
    /** Gilt die Karte zu diesem Ergebnis noch? null: der Chat ist noch nicht geladen, dann weiss es Lenzo nicht. */
    current: async (act: string): Promise<boolean | null> => {
      const a = recall(act);
      if (a?.k !== "fertig") return false;
      if (!a.tree) return true;
      const l = await d.link(a.root, a.agent);
      return l ? (await l.changes())?.tree === a.tree : null;
    },
    /** Eben verbunden: was schon offen ist, gehört auf die Seite. `has`: dazu gibt es schon eine Karte. */
    fill: async (has: (key: string) => boolean) => {
      for (const p of d.projects()) {
        const plan = p.handle.plan();
        if (plan && !plan.started && !has(planKey(plan.id))) showPlan(p, plan, true);
        for (const x of p.agents) {
          if (!x.id || has(doneKey(p.root, x.id)) || ["denkt", "schreibt", "arbeitet"].includes(x.status)) continue;
          const l = await d.link(p.root, x.id), c = await l?.changes().catch(() => null);
          if (!l || !c?.files.length) continue;
          const w = { root: p.root, agent: x.id, name: x.name, project: p.name }, a = { k: "fertig" as const, ...w, tree: c.tree, files: c.files.length }, id = remember(a);
          say(t("{name}: {files} bereit zum Übernehmen", { name: x.name, files: files(c.files.length) }), { to: id, key: doneKey(p.root, x.id), quiet: true, ...doneView(w, c),
            rows: doneRows(id, a, { red: false, check: !!l.checkAsks(c.tree), shot: (await d.canShoot({ root: p.root, agent: x.id, tree: c.tree })) !== "nein" }) });
        }
      }
      for (const q of d.inbox()) {
        if (q.kind !== "frage" || has(q.id)) continue;
        const options = optionsOf(q.text), id = remember({ k: "frage", root: q.root, agent: q.agentId, name: q.agent, project: q.project, text: q.text, options });
        say(q.text, { to: id, key: q.id, quiet: true, root: q.root, agent: q.agentId, rows: options.map((o, i) => [btn(o, id, String(i))]), view: { k: "frage", name: q.agent, project: q.project, text: options.length ? withoutOptions(q.text) : q.text, context: "" } });
      }
    },
  };
}

export const help = () => [
  t("So arbeitest du mit Lenzo vom Handy:"),
  t("- Schreib einfach einen Auftrag. Lenzo wählt, wer ihn macht, und teilt Grosses auf."),
  t("- Antwortest du auf eine Nachricht, geht deine Antwort an genau diesen Agenten."),
  t("- Fertiges siehst du hier an und übernimmst es mit einem Knopf. Ohne dich kommt nichts ins Projekt."),
  t("- /status zeigt, wer gerade woran arbeitet. /projekt wählt ein anderes Projekt."),
  t("- Freigaben kommen mit Knöpfen. Wichtige Schritte (Pushen, Löschen) fragen immer."),
  t("Lenzo muss dafür auf deinem Rechner offen sein."),
].join("\n");

export type Phone = ReturnType<typeof createPhone>;
