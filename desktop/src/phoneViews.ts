// Was das Handy ausser den Karten noch zeigt und tut: Chats mit Verlauf, Aufgaben, Zeitpläne, Dateien, Änderungen,
// Plan, Gedächtnis und Verlauf. Gelesen wird nur, was gerade offen ist (Ask), getan nur, was als Auftrag kommt (Cmd).
// Ohne Fenster, die Befehle an Rust kommen von aussen, damit es sich prüfen lässt.
import { withAttachments } from "./attachments";
import { BAUPLAN_PATH } from "./bauplan";
import { doneCard, resetCard, cardAgent } from "./boardAgent";
import { boardProject, boardTickets, canFinish, newBoardTicket, touch } from "./board";
import { BUSINESS_PATH } from "./businessplan";
import type { ChatLink } from "./chatLink";
import { branchSlug, cleanCommitMessage, commitPrompt, PROTECTED_BRANCHES, type GitStatus } from "./git";
import { JOBS_PATH, newJob, nextDue, parseJobs, startJob } from "./job-store";
import { KIND_LABEL, LOG_PATH, parseLog } from "./log";
import { addMemory, MEMORY_PATH, parseMemory, serializeMemory, type Memory } from "./memory";
import type { PhoneProject } from "./phone";
import { asText, askKey, type Ask, type Cmd, type FileLine, type PageState, type Sight } from "./phoneLine";
import { byPriority, STATUSES, splitFront, type Status } from "./tickets";
import { sortChecks } from "./ghTasks";
import { mergeHint, mergeOpen, type PullInfo, type Watch } from "./prWatch";
import { t } from "./i18n";

export interface ViewDeps {
  invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T>;
  projects(): PhoneProject[];
  link(root: string, agent: string, wait?: number): Promise<ChatLink | null>;
  /** Bild der Projektseite (phonePicture.ts). Leerer Text: es ist unterwegs zum Handy. */
  page: { state(root: string): Promise<PageState>; shoot(root: string, allow?: string): Promise<string> };
  clean(text: string): string;
  /** Wächter über Pull Requests. Fehlt er, gibt es am Handy keine. */
  watch?: Pick<Watch, "on" | "set" | "review" | "reviewOf">;
}
interface Unsaved { tree: string; files: FileLine[]; diff: string; cut: boolean }

const MAX_TEXT = 100_000, MAX_CARDS = 150, MAX_LIST = 200, MAX_AUDIO = 1_500_000;
/** So lange gilt das Gelesene, solange nichts vom Handy dazwischenkommt */
const FRESH: Record<Ask["k"], number> = { chat: 1500, aufgaben: 3000, projekt: 8000, git: 5000, ordner: 10_000, datei: 10_000, suche: 600_000, plan: 10_000, gedaechtnis: 5000, verlauf: 5000, prs: 20_000, pr: 12_000, prdiff: 60_000 };

/** Pfad im Projekt, oder null: nichts ausserhalb, nichts Verstecktes, keine Schlüssel */
export function safePath(path: string): string | null {
  const parts = path.split("/").filter((x) => x && x !== ".");
  if (/^[/~]|[\\:\0]/.test(path) || parts.some((x) => x.startsWith(".") || secretName(x))) return null;
  return parts.join("/");
}
/** Dateien, in denen fast immer Zugangsdaten stehen */
export const secretName = (name: string) => /^\.env(\..*)?$|\.(pem|key|p12|pfx|jks|keystore|kdbx)$|^id_(rsa|dsa|ecdsa|ed25519)|^(credentials|secrets?)\.(json|ya?ml|toml)$/i.test(name) && !/\.(example|sample|template)$/i.test(name);
/** Ohne die Hinweise, die Lenzo ans Ergebnis hängt: sie sind für den Agenten, der die Aufgabe vergeben hat (workCopy.ts, proof.ts) */
export const forPeople = (body: string) => body.replace(/^\((?:Hinweis von|Prüfung durch) Lenzo: .*$\n?/gm, "").trim();
const nameOf = (path: string) => path.split("/").pop() ?? path;

/** Unterschiede ohne den Inhalt von Dateien, in denen Schlüssel stehen */
export const openDiff = (diff: string) => diff.split(/^(?=diff --git )/m).filter((x) => { const p = /^diff --git a\/.* b\/(.*)$/m.exec(x)?.[1]; return !p || !secretName(nameOf(p.replace(/"$/, ""))); }).join("");

const weigh = (s: string) => new TextEncoder().encode(s).length;
function cutTo(text: string, max: number): { text: string; cut: boolean } {
  if (weigh(text) <= max) return { text, cut: false };
  const part = new TextDecoder().decode(new TextEncoder().encode(text).slice(0, max)), nl = part.lastIndexOf("\n");
  return { text: part.slice(0, nl > part.length / 2 ? nl : part.length - 1), cut: true };
}
/** So viele vom Anfang, wie zusammen hineinpassen */
function first<T>(list: T[], max = MAX_TEXT): T[] {
  let left = max;
  const out: T[] = [];
  for (const x of list) { left -= weigh(JSON.stringify(x)); if (left < 0) break; out.push(x); }
  return out;
}

export function createViews(d: ViewDeps) {
  const project = (root: string) => { const p = d.projects().find((x) => x.root === root); if (!p) throw new Error(t("Dieses Projekt ist in Lenzo nicht mehr offen.")); return p; };
  const ready = (root: string) => { const p = project(root); if (p.locked) throw new Error(t("{project} braucht zuerst einen Plan. Füll ihn am Laptop aus, dann geht es los.", { project: p.name })); return p; };
  const file = (root: string, path: string) => d.invoke<string>("read_file", { path: `${root}/${path}` });
  const maybe = (root: string, path: string) => file(root, path).catch(() => "");
  const nameIn = (p: PhoneProject, id: string) => p.agents.find((a) => a.id === id)?.name || t("Der allgemeine Chat");
  const chat = async (root: string, agent: string) => {
    const l = await d.link(root, agent);
    if (l) return l;
    // Der Chat ist nicht geladen: holen, ohne ihn am Laptop nach vorne zu bringen
    project(root).handle.wake(agent);
    return d.link(root, agent, 5000);
  };

  const read = async (a: Ask): Promise<Sight> => {
    const p = project(a.root);
    switch (a.k) {
      case "chat": {
        const l = await chat(a.root, a.agent);
        if (!l) return { k: "chat", rows: [], more: false, set: null };
        const h = l.history(Math.min(Math.max(a.back, 1), 400)), rows = first([...h.rows].reverse()).reverse();
        return { k: "chat", rows, more: h.more && rows.length === h.rows.length, set: l.settings() };
      }
      case "aufgaben": {
        const files = await d.invoke<Record<string, string>>("board_read", { dir: a.root }).catch(() => ({} as Record<string, string>)), all = boardTickets(files).sort(byPriority);
        // Erledigtes: das Neuste zuerst, der Rest steht am Laptop
        const open = all.filter((x) => x.status !== "erledigt"), done = all.filter((x) => x.status === "erledigt").reverse().slice(0, 40);
        const jobs = parseJobs(await maybe(a.root, JOBS_PATH)).filter((j) => j.schedule !== "einmalig");
        return {
          k: "aufgaben", agents: p.agents.filter((x) => x.id).map((x) => ({ id: x.id, name: x.name })),
          cards: first([...open, ...done].slice(0, MAX_CARDS).map((x) => ({ name: x.path, id: x.id, title: x.title, status: x.status, priority: x.priority, who: x.who, idea: x.kind === "annahme", stand: cardAgent(files[x.path]).stand, body: forPeople(splitFront(files[x.path]).body).slice(0, 1500), done: canFinish(files[x.path]) }))),
          jobs: jobs.slice(0, 30).map((j) => ({ id: j.id, title: j.title, prompt: j.prompt.slice(0, 1000), schedule: j.schedule, time: j.time ?? "", weekday: j.weekday ?? 1, agent: nameIn(p, j.agent ?? ""), paused: !!j.paused, next: j.paused ? 0 : nextDue(j)?.getTime() ?? 0 })),
        };
      }
      case "projekt": {
        const [st, un, page, plan, business, memory, log] = await Promise.all([
          d.invoke<GitStatus>("git_status", { dir: a.root }).catch(() => null), d.invoke<Unsaved>("project_changes", { dir: a.root }).catch(() => null), d.page.state(a.root).catch((): PageState => ({ state: "nichts" })),
          maybe(a.root, BAUPLAN_PATH), maybe(a.root, BUSINESS_PATH), maybe(a.root, MEMORY_PATH), maybe(a.root, LOG_PATH),
        ]);
        const sum = (k: "added" | "removed") => (un?.files ?? []).reduce((n, f) => n + (f[k] ?? 0), 0);
        return {
          k: "projekt", git: st?.isRepo ? { files: un?.files.length ?? st.files.length, added: sum("added"), removed: sum("removed"), branch: st.branch } : null, page,
          plan: !!plan.trim(), business: !!business.trim(), memory: parseMemory(memory).length, log: Date.parse(parseLog(log.slice(-4000))[0]?.t ?? "") || 0,
        };
      }
      case "git": {
        const st = await d.invoke<GitStatus>("git_status", { dir: a.root });
        if (!st.isRepo) return { k: "git", repo: false, state: "", branch: "", main: false, remote: false, ahead: 0, files: [], own: 0, secret: [], text: "", cut: false };
        const un = await d.invoke<Unsaved>("project_changes", { dir: a.root }), text = cutTo(d.clean(openDiff(un.diff)), MAX_TEXT);
        return {
          k: "git", repo: true, state: un.tree, branch: st.branch, main: PROTECTED_BRANCHES.includes(st.branch), remote: !!st.remote, ahead: st.ahead, files: un.files.slice(0, MAX_LIST),
          own: st.files.filter((f) => f.path.startsWith(".lenzo/")).length, secret: un.files.filter((f) => f.status !== "gelöscht" && secretName(nameOf(f.path))).map((f) => f.path).slice(0, 5), text: text.text, cut: text.cut || un.cut || un.files.length > MAX_LIST,
        };
      }
      case "prs": return { k: "prs", list: (await d.invoke<{ number: number; title: string; author: string; branch: string }[]>("gh_pulls", { dir: a.root })).map((x) => ({ n: x.number, title: x.title.slice(0, 200), author: x.author, branch: x.branch })) };
      case "pr": {
        const x = await d.invoke<PullInfo>("gh_pr", { dir: a.root, number: a.n }), r = d.watch?.reviewOf(a.root, x);
        return {
          k: "pr", n: x.number, title: x.title.slice(0, 200), url: x.url, branch: x.branch, base: x.base, sha: x.sha, state: x.state, files: x.files, added: x.added, removed: x.removed, own: x.own, watch: !!d.watch?.on(a.root, x.number),
          checks: sortChecks(x.checks).slice(0, 40).map((c) => ({ name: c.name.slice(0, 100), state: c.state })), review: r ? { state: r.state, text: r.text.slice(0, 20_000) } : null, open: mergeOpen(x), merge: mergeHint(x),
        };
      }
      case "prdiff": {
        const raw = await d.invoke<string>("gh_pr_diff", { dir: a.root, number: a.n }), open = openDiff(raw), c = cutTo(d.clean(open), MAX_TEXT);
        const files = open.split(/^(?=diff --git )/m).flatMap((part) => { const path = /^diff --git a\/.* b\/(.*)$/m.exec(part)?.[1], n = (s: string) => part.slice(part.indexOf("\n@@")).split("\n").filter((l) => l[0] === s).length; return path ? [{ path, status: "", added: n("+"), removed: n("-") }] : []; });
        return { k: "prdiff", text: c.text, cut: c.cut || raw.length >= 150_000, files: files.slice(0, MAX_LIST) };
      }
      case "ordner": {
        const path = safePath(a.path);
        if (path === null) throw new Error(t("Diese Datei zeigt Lenzo am Handy nicht."));
        const list = await d.invoke<{ name: string; dir: boolean }[]>("list_dir", { path: path ? `${a.root}/${path}` : a.root });
        return { k: "ordner", list: list.filter((e) => safePath(e.name) !== null).slice(0, 500).map((e) => ({ name: e.name, dir: e.dir })) };
      }
      case "datei": {
        const path = safePath(a.path);
        if (!path) throw new Error(t("Diese Datei zeigt Lenzo am Handy nicht."));
        const c = cutTo(d.clean(await file(a.root, path)), MAX_TEXT);
        return { k: "datei", ...c };
      }
      case "suche": {
        if (!a.text.trim()) return { k: "suche", hits: [], cut: false };
        const hits = (await d.invoke<{ path: string; line: number; text: string }[]>("search_files", { dir: a.root, query: a.text.trim().slice(0, 200) })).filter((x) => safePath(x.path) !== null);
        return { k: "suche", hits: hits.slice(0, 100).map((x) => ({ path: x.path, line: x.line, text: d.clean(x.text) })), cut: hits.length > 100 };
      }
      case "plan": return { k: "plan", plan: cutTo(await maybe(a.root, BAUPLAN_PATH), 40_000).text, business: cutTo(await maybe(a.root, BUSINESS_PATH), 40_000).text };
      case "gedaechtnis": {
        const list = parseMemory(await maybe(a.root, MEMORY_PATH));
        return { k: "gedaechtnis", list: first(list.reverse().map((m) => ({ id: m.id, text: m.text, by: m.scope === "projekt" ? "" : nameIn(p, m.scope), at: m.at, fix: !!m.fix }))) };
      }
      case "verlauf": {
        const list = parseLog(await maybe(a.root, LOG_PATH)).slice(0, MAX_LIST);
        return { k: "verlauf", list: first(list.map((e) => ({ at: e.t, name: e.name === "Allgemein" ? t("Der allgemeine Chat") : e.name, what: KIND_LABEL[e.kind] ?? e.kind, kind: e.kind, text: e.text.slice(0, 400) }))) };
      }
    }
  };

  // Mehrere Handys oder schnelle Wiederholungen: dieselbe Ansicht nicht doppelt rechnen
  const kept = new Map<string, { at: number; v: Promise<Sight> }>();
  const view = (a: Ask): Promise<Sight> => {
    const key = askKey(a), old = kept.get(key), now = Date.now();
    if (old && now - old.at < (FRESH[a.k] ?? 3000)) return old.v;
    for (const [k, x] of kept) if (now - x.at > 60_000) kept.delete(k);
    const v = read(a).catch((e): Sight => ({ k: "fehler", text: d.clean(String(e instanceof Error ? e.message : e)).slice(0, 400) }));
    kept.set(key, { at: now, v });
    // Dauert es länger, zählt die Zeit ab dem Ergebnis: sonst liefe es ohne Pause
    void v.then(() => { const x = kept.get(key); if (x?.v === v) x.at = Date.now(); });
    return v;
  };

  const drafts = new Map<string, Promise<string>>();
  /** Beschreibung zu genau diesem Stand, einmal gefragt */
  const describe = (root: string, state: string) => {
    const key = `${root}\n${state}`;
    const run = drafts.get(key) ?? d.invoke<Unsaved>("project_changes", { dir: root }).then((u) => d.invoke<string>("ai_suggest", { prompt: commitPrompt(d.clean(`${u.files.map((f) => `${f.status}: ${f.path}`).join("\n")}\n\n${openDiff(u.diff)}`)), model: "haiku", project: root })).then(cleanCommitMessage);
    drafts.set(key, run);
    if (drafts.size > 5) drafts.delete(drafts.keys().next().value!);
    run.catch(() => drafts.delete(key));
    return run;
  };

  const git = async (c: Extract<Cmd, { k: "git" }>): Promise<string> => {
    const st = await d.invoke<GitStatus>("git_status", { dir: c.root }), un = await d.invoke<Unsaved>("project_changes", { dir: c.root });
    if (!st.isRepo) return t("Dieses Projekt hat noch kein Git. Richte es einmal am Laptop ein.");
    if (un.tree !== c.state) return t("Inzwischen hat sich im Projekt etwas geändert. Schau es dir nochmals an.");
    const up = c.do !== "speichern";
    if (up && !st.remote) return t("Dieses Projekt ist noch nicht mit GitHub verbunden. Das geht am Laptop.");
    if (!st.files.length && !(up && (st.ahead > 0 || !st.upstream || c.do === "pr"))) return t("Hier gibt es nichts zu speichern.");
    const message = c.message.trim() || (st.files.length ? await describe(c.root, un.tree) : ""), head = message.split("\n")[0].slice(0, 200);
    let branch = st.branch;
    if (up && PROTECTED_BRANCHES.includes(branch)) {
      // Direkt auf main lädt Lenzo nie hoch. Der neue Branch nimmt die Änderungen mit.
      const base = branchSlug(c.branch.replace(/^lenzo\//, "")) || branchSlug(head) || "lenzo/vom-handy", have = await d.invoke<string[]>("git_branches", { dir: c.root });
      branch = base;
      for (let n = 2; have.includes(branch); n++) branch = `${base}-${n}`;
      await d.invoke("git_switch", { dir: c.root, name: branch, create: true });
    }
    // Zwischen Prüfen und Speichern kann ein Agent etwas übernommen bekommen haben
    if (st.files.length) {
      if ((await d.invoke<Unsaved>("project_changes", { dir: c.root })).tree !== c.state) return t("Inzwischen hat sich im Projekt etwas geändert. Schau es dir nochmals an.");
      await d.invoke("git_commit", { dir: c.root, message });
    }
    if (!up) return t("Gespeichert.");
    try { await d.invoke("git_push", { dir: c.root }); } catch (e) { return `${st.files.length ? t("Gespeichert, aber nicht hochgeladen:") : t("Nicht hochgeladen:")} ${String(e).slice(0, 300)}`; }
    if (c.do === "hochladen") return t("Hochgeladen auf {branch}.", { branch });
    try { return t("Pull Request ist offen: {url}", { url: await d.invoke<string>("gh_create_pr", { dir: c.root, title: head, body: message.split("\n").slice(1).join("\n").trim() }) }); }
    catch (e) { return `${t("Hochgeladen auf {branch}.", { branch })} ${t("Den Pull Request konnte Lenzo nicht öffnen:")} ${String(e).slice(0, 300)}`; }
  };

  const speech = new Map<string, { parts: string[]; at: number }>();
  const agentIn = (p: PhoneProject, id: string) => { const a = p.agents.find((x) => x.id && x.id === id); if (!a) throw new Error(t("Diesen Agenten gibt es nicht mehr.")); return a; };
  /** Führt aus, was das Handy verlangt. null: gehört nicht hierher. */
  const act = async (c: Cmd): Promise<string | null> => {
    switch (c.k) {
      case "karte": {
        const p = ready(c.root);
        if (c.do === "neu") {
          const [title, ...rest] = c.text.trim().split("\n"), who = c.agent ? agentIn(p, c.agent).name : "";
          if (!title.trim()) return "";
          let made = "";
          await p.handle.board((f) => {
            const all = boardTickets(f), n = newBoardTicket(title.trim().slice(0, 200), boardProject(all, p.name), "offen", all);
            made = n.name;
            return { [n.name]: rest.join("\n").trim() ? `${n.content.trimEnd()}\n\n${rest.join("\n").trim().slice(0, 4000)}\n` : n.content };
          });
          if (!who) return t("Aufgabe angelegt.");
          p.handle.giveCard(made, who);
          return t("{name} macht sich an die Arbeit.", { name: who });
        }
        if (c.do === "geben") { const a = agentIn(p, c.agent); p.handle.giveCard(c.name, a.name); return t("{name} macht sich an die Arbeit.", { name: a.name }); }
        if (!STATUSES.some((s) => s.id === c.status)) return "";
        let said = t("Diese Aufgabe gibt es nicht mehr.");
        await p.handle.board((f) => {
          const md = f[c.name];
          if (md === undefined) return {};
          if (c.status === "erledigt" && !canFinish(md)) { said = t("Diese Annahme braucht zuerst einen Entscheid. Das geht am Laptop."); return {}; }
          said = t("Verschoben.");
          return { [c.name]: c.status === "erledigt" ? doneCard(md) : c.status === "offen" ? resetCard(md) : touch(md, "status", c.status as Status) };
        });
        return said;
      }
      case "zeitplan": {
        const p = ready(c.root);
        if (c.do === "neu") {
          const text = c.text.trim(), job = newJob({ title: text.split("\n")[0].slice(0, 60), prompt: text.slice(0, 4000), schedule: c.schedule, time: c.time, weekday: Math.min(6, Math.max(0, Math.round(c.weekday))), agent: c.agent ? agentIn(p, c.agent).id : "" });
          await p.handle.jobs((l) => [...l, job]);
          return t("Zeitplan angelegt.");
        }
        const list = await p.handle.jobs((l) => l), job = list.find((j) => j.id === c.id);
        if (!job) return t("Diesen Zeitplan gibt es nicht mehr.");
        if (c.do === "weg") { await p.handle.jobs((l) => l.filter((j) => j.id !== c.id)); return t("Zeitplan gelöscht."); }
        if (c.do === "start") { await p.handle.jobs((l) => l.map((j) => (j.id === c.id ? startJob(j) : j))); await p.handle.runJob(job); return t("{name} macht sich an die Arbeit.", { name: nameIn(p, job.agent ?? "") }); }
        await p.handle.jobs((l) => l.map((j) => (j.id === c.id ? { ...j, paused: c.do === "pause" } : j)));
        return c.do === "pause" ? t("Pausiert.") : t("Läuft wieder.");
      }
      case "merken": {
        project(c.root);
        const text = await maybe(c.root, MEMORY_PATH);
        // Ist die Datei kaputt, nichts überschreiben
        if (text.trim()) JSON.parse(text);
        const list = parseMemory(text), next: Memory[] = c.do === "neu" ? addMemory(list, "projekt", d.clean(c.text), "du") : list.filter((m) => m.id !== c.id);
        if (next !== list) await d.invoke("write_file", { path: `${c.root}/${MEMORY_PATH}`, content: serializeMemory(next) });
        return c.do === "neu" ? t("Gemerkt.") : t("Gelöscht.");
      }
      case "einstellen": { const l = await chat(c.root, c.agent); return l ? l.set({ who: c.who, model: c.model, effort: c.effort, plan: c.plan }) : t("Dieser Chat ist gerade nicht geladen."); }
      case "git": ready(c.root); return git(c);
      case "pr": {
        project(c.root);
        if (!Number.isInteger(c.n) || c.n < 1) return "";
        if (c.do === "mergen") { await d.invoke("gh_pr_merge", { dir: c.root, number: c.n, sha: c.sha }); return t("Gemergt."); }
        const x = await d.invoke<PullInfo>("gh_pr", { dir: c.root, number: c.n });
        if (c.do === "aufpassen") { d.watch?.set(c.root, x, c.on); return !c.on || d.watch?.on(c.root, c.n) ? "" : t("Das geht nur bei offenen Pull Requests aus diesem Repo."); }
        void d.watch?.review(c.root, x);
        return "";
      }
      case "vorschlag": project(c.root); return asText(await describe(c.root, c.state));
      case "seite": project(c.root); return d.page.shoot(c.root, c.allow);
      case "sprache": {
        for (const [k, x] of speech) if (Date.now() - x.at > 120_000) speech.delete(k);
        if (!Number.isInteger(c.i) || !Number.isInteger(c.of) || c.of < 1 || c.of > 40 || c.i < 0 || c.i >= c.of) return "";
        const s = speech.get(c.id) ?? { parts: [], at: 0 };
        s.parts[c.i] = c.data; s.at = Date.now(); speech.set(c.id, s);
        if (s.parts.reduce((n, x) => n + x.length, 0) > MAX_AUDIO) { speech.delete(c.id); return t("Die Aufnahme ist zu lang."); }
        if (Object.keys(s.parts).length < c.of) return asText("");
        speech.delete(c.id);
        const text = (await d.invoke<string>("dictate_phone", { audio: s.parts.join("") })).trim();
        return text ? asText(text) : t("Nichts verstanden. Sprich etwas näher am Mikrofon.");
      }
      default: return null;
    }
  };
  return {
    view,
    /** Danach alles frisch lesen: das Handy soll sein Ergebnis gleich sehen */
    act: async (c: Cmd) => { try { return await act(c); } finally { if (c.k !== "sprache" && c.k !== "vorschlag") kept.clear(); } },
    /** Fotos ins Projekt legen und an den Text hängen. Der ganze Pfad, weil Agenten oft in einer eigenen Kopie arbeiten. */
    withPhotos: async (root: string, text: string, photos: string[] | undefined): Promise<string> => {
      if (!photos?.length) return text;
      project(root);
      const list = [];
      for (const data of photos.slice(0, 3)) list.push({ path: await d.invoke<string>("phone_photo", { dir: root, data }), dir: false });
      return withAttachments(text, list, root);
    },
  };
}
export type Views = ReturnType<typeof createViews>;
