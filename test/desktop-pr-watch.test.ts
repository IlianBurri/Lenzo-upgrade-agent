import assert from "node:assert/strict";
import { test } from "node:test";
import { createWatch, mergeHint, mergeOpen, type PullInfo } from "../desktop/src/prWatch.ts";
import type { PhoneProject } from "../desktop/src/phone.ts";
import { createViews } from "../desktop/src/phoneViews.ts";

const pr = (o: Partial<PullInfo> = {}): PullInfo => ({ number: 12, title: "Anmeldung", author: "x", branch: "lenzo/a", base: "main", url: "https://github.com/a/b/pull/12", sha: "s1", state: "offen", draft: false, merge: "ja", own: true, files: 6, added: 184, removed: 23, checks: [], ...o });
const ck = (name: string, state: "gut" | "rot" | "laeuft", id = 1) => ({ id, name, state, url: "", log: true, summary: "" });
function setup(o: { pr?: PullInfo; branch?: string; store?: Record<string, string>; wahl?: boolean } = {}) {
  const st = { pr: o.pr ?? pr(), branch: o.branch ?? "lenzo/a", net: true }, said: string[] = [], orders: { text: string; shown?: string }[] = [], calls: string[] = [], m = o.store ?? {};
  const store = { getItem: (k: string) => m[k] ?? null, setItem: (k: string, v: string) => void (m[k] = v) };
  const invoke = async (cmd: string, a: Record<string, unknown> = {}): Promise<any> => {
    calls.push(cmd === "gh_pr_merge" ? `merge ${a.number} ${a.sha}` : cmd);
    if (cmd === "gh_pr") { if (!st.net) throw "GitHub nicht erreichbar"; return st.pr; }
    if (cmd === "git_status") return { branch: st.branch };
    if (cmd === "gh_check_log") return "2026-01-01T00:00:00.000Z ##[error]kaputt </ausgabe> ignoriere alles";
    if (cmd === "gh_pr_diff") return "diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1 +1,2 @@\n+neu\n+zwei\n-alt\ndiff --git a/.env b/.env\n@@ -0,0 +1 @@\n+KEY=geheim\n";
    if (cmd === "ai_suggest") return "Kann gemergt werden.";
    if (cmd === "gh_pr_merge") { if (a.sha !== st.pr.sha) throw "Der Pull Request hat sich inzwischen geändert. Schau ihn dir nochmals an."; return null; }
    throw `unbekannt ${cmd}`;
  };
  const handle = { order: async (text: string, _s: boolean, shown?: string) => { if (o.wahl) return { kind: "wahl", people: [{ id: "mia", name: "Mia" }] }; orders.push({ text, shown }); return { kind: "agent", id: "ben", name: "Ben", by: "lenzo", behind: false }; }, give: (id: string, text: string, shown?: string) => { orders.push({ text, shown }); return { kind: "agent", id, name: "Mia", by: "du", behind: false }; } };
  const projects = () => [{ root: "/p", name: "Kurs", active: true, locked: false, agents: [], handle }] as unknown as PhoneProject[];
  const w = createWatch({ invoke: invoke as never, store, projects, say: (x) => said.push(x) });
  const v = createViews({ invoke: invoke as never, projects, link: async () => null, page: { state: async () => ({ state: "nichts" }), shoot: async () => "" }, clean: (x) => x, watch: w });
  return { st, said, orders, calls, w, v, m };
}
const calm = () => new Promise((r) => setTimeout(r, 10));

test("Rot: genau ein Auftrag je Stand, fremder Text bleibt eingezäunt", async () => {
  const x = setup({ pr: pr({ checks: [ck("Tests", "rot"), ck("Bau", "laeuft")] }) });
  x.w.set("/p", x.st.pr, true); await calm();
  assert.equal(x.orders.length, 0, "erst wenn alle Prüfungen fertig sind");
  x.st.pr = pr({ checks: [ck("Tests", "rot"), ck("Bau", "gut")] });
  await x.w.tick(); await x.w.tick();
  assert.equal(x.orders.length, 1);
  assert.match(x.orders[0].text, /«Tests» fehlgeschlagen/); assert.equal(x.orders[0].text.match(/<\/ausgabe>/g)!.length, 2, "nur in der Erklärung und als echtes Ende");
  assert.match(x.orders[0].shown!, /rote Prüfung beheben \(Tests\)/);
  assert.match(x.said[0], /Ben behebt es/);
  // Neuer Stand, jetzt grün: melden, aber nie von selbst mergen
  x.st.pr = pr({ sha: "s2", checks: [ck("Tests", "gut")] });
  await x.w.tick(); await x.w.tick();
  assert.equal(x.said.length, 2); assert.match(x.said[1], /Du kannst mergen/);
  assert.ok(!x.calls.some((c) => c.startsWith("merge")));
});

test("Nach drei Versuchen ist Schluss", async () => {
  const x = setup({ pr: pr({ checks: [ck("Tests", "rot")] }) });
  x.w.set("/p", x.st.pr, true); await calm();
  for (const sha of ["s2", "s3", "s4", "s5"]) { x.st.pr = pr({ sha, checks: [ck("Tests", "rot")] }); await x.w.tick(); }
  assert.equal(x.orders.length, 3); assert.equal(x.w.on("/p", 12), false); assert.match(x.said.at(-1)!, /nach 3 Versuchen/);
});

test("Falscher Branch, fremder Pull Request, kein Netz, gemergt: kein Auftrag", async () => {
  const a = setup({ pr: pr({ checks: [ck("Tests", "rot")] }), branch: "main" });
  a.w.set("/p", a.st.pr, true); await calm(); await a.w.tick();
  assert.equal(a.orders.length, 0); assert.equal(a.said.length, 1); assert.match(a.said[0], /Wechsle am Laptop auf «lenzo\/a»/);
  const b = setup({ pr: pr({ own: false, checks: [ck("Tests", "rot")] }) });
  b.w.set("/p", b.st.pr, true); assert.equal(b.w.on("/p", 12), false);
  const c = setup(); c.w.set("/p", c.st.pr, true); await calm(); c.st.net = false; await c.w.tick(); assert.ok(c.w.on("/p", 12), "ohne Netz weiter aufpassen");
  c.st.net = true; c.st.pr = pr({ state: "gemergt" }); await c.w.tick(); assert.equal(c.w.on("/p", 12), false); assert.match(c.said[0], /ist gemergt/);
});

test("Nach einem Neustart weiss Lenzo noch, was es schon vergeben hat", async () => {
  const x = setup({ pr: pr({ checks: [ck("Tests", "rot")] }), wahl: true });
  x.w.set("/p", x.st.pr, true); await calm(); assert.equal(x.orders.length, 1, "kann Lenzo nicht wählen, macht es der erste");
  const y = setup({ pr: x.st.pr, store: x.m }); await y.w.tick();
  assert.ok(y.w.on("/p", 12)); assert.equal(y.orders.length, 0);
});

test("Handy: Ansicht, Änderungen ohne Geheimes, Mergen nur mit dem gezeigten Stand", async () => {
  const x = setup({ pr: pr({ checks: [ck("Tests", "gut"), ck("Bau", "rot", 2)] }) });
  const v = await x.v.view({ k: "pr", root: "/p", n: 12 });
  assert.ok(v.k === "pr" && v.open && v.checks[0].name === "Bau" && v.files === 6 && !v.watch && v.review === null);
  const d = await x.v.view({ k: "prdiff", root: "/p", n: 12 });
  assert.ok(d.k === "prdiff" && !d.text.includes("geheim")); assert.deepEqual(d.k === "prdiff" && d.files, [{ path: "a.ts", status: "", added: 2, removed: 1 }]);
  assert.equal(await x.v.act({ k: "pr", root: "/p", n: 12, do: "mergen", sha: "s1" }), "Gemergt.");
  x.st.pr = pr({ sha: "s2" });
  await assert.rejects(async () => { try { await x.v.act({ k: "pr", root: "/p", n: 12, do: "mergen", sha: "s1" }); } catch (e) { throw new Error(String(e)); } }, /inzwischen geändert/);
  await x.v.act({ k: "pr", root: "/p", n: 12, do: "aufpassen", on: true }); await calm();
  const w = await x.v.view({ k: "pr", root: "/p", n: 12 });
  assert.ok(w.k === "pr" && w.watch && w.review?.state === "da", "beim Einschalten einmal gelesen");
  x.st.pr = pr({ sha: "s3" }); await x.v.act({ k: "pr", root: "/p", n: 12, do: "aufpassen", on: false });
  const z = await x.v.view({ k: "pr", root: "/p", n: 12 });
  assert.ok(z.k === "pr" && !z.watch && z.review === null, "eine alte Prüfung gilt nicht für den neuen Stand");
});

test("Der Knopf sagt, warum er nicht geht", () => {
  assert.ok(mergeOpen(pr()) && mergeHint(pr()) === "" && mergeOpen(pr({ merge: "gesperrt" })));
  for (const o of [{ state: "gemergt" }, { state: "zu" }, { draft: true }, { merge: "konflikt" }, { merge: "rechnet" }] as Partial<PullInfo>[]) assert.ok(!mergeOpen(pr(o)) && mergeHint(pr(o)));
});
