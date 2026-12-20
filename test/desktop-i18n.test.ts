import assert from "node:assert/strict";
import { test } from "node:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { EN } from "../desktop/src/i18n/en.ts";
import { ZH } from "../desktop/src/i18n/zh.ts";
import { detectLang, t, trError, useLangForTest } from "../desktop/src/i18n/index.ts";
import { ERR_EN, ERR_ZH } from "../desktop/src/i18n/errors.ts";

const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : [];
});
const used = new Set(files("desktop/src").flatMap((f) => [...readFileSync(f, "utf8").matchAll(/\btr?\("((?:[^"\\]|\\.)*)"/g)].map((m) => m[1].replace(/\\"/g, '"'))));
const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");

test("Jeder markierte Text hat eine englische und eine chinesische Übersetzung mit denselben Platzhaltern", () => {
  assert.ok(used.size > 150, `nur ${used.size} Texte gefunden`);
  for (const [name, dict] of [["English", EN], ["中文", ZH]] as const) {
    const missing = [...used].filter((k) => !(k in dict));
    assert.deepEqual(missing, [], `${name}: fehlt`);
    for (const [k, v] of Object.entries(dict)) assert.equal(holes(v), holes(k), `${name}: Platzhalter in «${k}»`);
  }
});

test("Sprache ohne Wahl: bestehende Nutzer bleiben deutsch, neue nach dem System", () => {
  assert.equal(detectLang("zh", true, "de-CH"), "zh");
  assert.equal(detectLang(null, true, "en-US"), "de");
  assert.equal(detectLang(null, false, "en-US"), "en");
  assert.equal(detectLang(null, false, "zh-CN"), "zh");
  assert.equal(detectLang(null, false, "de-DE"), "de");
  assert.equal(detectLang("xx", false, "fr-CH"), "en");
});

test("t übersetzt, setzt Platzhalter ein und fällt auf Deutsch zurück", () => {
  useLangForTest("en");
  assert.equal(t("{n} offen", { n: 3 }), "3 open");
  assert.equal(t("Gibt es nicht"), "Gibt es nicht");
  useLangForTest("zh");
  assert.equal(t("Neue Sitzung"), "新会话");
  useLangForTest("de");
  assert.equal(t("{n} offen", { n: 2 }), "2 offen");
});

test("Fehler aus Rust: genau, mit eingesetzten Werten und verschachtelt", () => {
  useLangForTest("en");
  assert.equal(trError("Ungültiger Pfad."), "Invalid path.");
  assert.equal(trError("GitHub nicht erreichbar: timeout"), "GitHub not reachable: timeout");
  assert.equal(trError("Auf «main» wird nicht direkt gepusht. Leg zuerst einen eigenen Branch an."), "Lenzo doesn't push directly to «main». Create your own branch first.");
  assert.equal(trError("Nicht übernommen, im Projekt ist alles wie vorher: Ungültiger Pfad."), "Not taken over, the project is unchanged: Invalid path.");
  assert.equal(trError("Fehler 404: nicht da"), "Error 404: nicht da");
  assert.equal(trError("etwas ganz anderes"), "etwas ganz anderes");
  useLangForTest("zh");
  assert.equal(trError("Für openai ist noch kein Schlüssel gespeichert (Einstellungen → Anbieter)."), "尚未保存 openai 的密钥（设置 → 提供商）。");
  useLangForTest("de");
  assert.equal(trError("Ungültiger Pfad."), "Ungültiger Pfad.");
});

test("Fehler aus Rust: gleiche Schlüssel und Platzhalter in allen Sprachen", () => {
  const holes = (s: string) => (s.match(/\{[^{}]*\}/g) ?? []).sort().join();
  assert.deepEqual(Object.keys(ERR_EN), Object.keys(ERR_ZH));
  for (const [k, v] of Object.entries(ERR_EN)) assert.equal(holes(v), holes(k), k);
  for (const [k, v] of Object.entries(ERR_ZH)) assert.equal(holes(v), holes(k), k);
});
