import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_PREFS, greeting, loadUser, permsForAutonomy, suggestNames, teammateBrief } from "../desktop/src/teammate.ts";
import { resolveAvatar } from "../desktop/src/avatar.ts";

const store = (v: Record<string, string>) => ({ getItem: (k: string) => v[k] ?? null });

test("Namensvorschläge sind frei und verschieden", () => {
  const names = suggestNames(["Mila", "Noah"], 3);
  assert.equal(names.length, 4);
  assert.equal(new Set(names).size, 4);
  assert.ok(!names.includes("Mila") && !names.includes("Noah"));
});

test("Arbeitsweise setzt die Rechte, gesperrte Bereiche bleiben gesperrt", () => {
  const base = { dateien: "aus", befehle: "fragen", web: "frei", apps: "fragen" } as const;
  assert.deepEqual(permsForAutonomy("selbststaendig", base), { dateien: "aus", befehle: "frei", web: "frei", apps: "fragen" });
  assert.equal(permsForAutonomy("fragt", base).web, "fragen");
  assert.deepEqual(permsForAutonomy("ausgewogen", base), base);
});

test("Auftrag an den Agenten enthält Rolle, dich und die Vorlieben", () => {
  const brief = teammateBrief({ name: "Mila", title: "Backend-Entwicklerin", role: "Du baust APIs.", prefs: { ...DEFAULT_PREFS, tone: "sachlich", about: "Wir nutzen Postgres." } }, { name: "Ilian", about: "" });
  assert.match(brief, /Du bist Mila, Backend-Entwicklerin im Team\. Du baust APIs\./);
  assert.match(brief, /Ich heisse Ilian\./);
  assert.match(brief, /sachlich/);
  assert.match(brief, /Postgres/);
  assert.match(greeting({ name: "Mila", title: "Backend", prefs: DEFAULT_PREFS }, { name: "Ilian", about: "" }), /^Hallo Ilian! Ich bin Mila/);
});

test("Profil und Avatar halten kaputte Werte aus", () => {
  assert.deepEqual(loadUser(store({ "lenzo.user": "kaputt" })), { name: "", about: "" });
  assert.equal(loadUser(store({ "lenzo.user": JSON.stringify({ name: "Ilian" }) })).name, "Ilian");
  assert.equal(resolveAvatar("Mila", { icon: "cat", color: "#123456" }).icon, "cat");
  assert.equal(resolveAvatar("Mila", { color: "red; background:url(x)" }).color.startsWith("#"), true);
  assert.equal(resolveAvatar("Mila", { image: "javascript:alert(1)" }).image, undefined);
});
