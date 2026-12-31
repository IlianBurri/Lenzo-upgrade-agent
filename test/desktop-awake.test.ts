import assert from "node:assert/strict";
import { test } from "node:test";
import { createAwake } from "../desktop/src/awake.ts";
import { homePage } from "../desktop/src/homePage.ts";

const store = (v: Record<string, string> = {}) => ({ v, getItem: (k: string) => v[k] ?? null, setItem: (k: string, x: string) => void (v[k] = x) });
const wait = () => new Promise((r) => setTimeout(r, 5));
const ON = { percent: 80, discharging: false }, OFF = { percent: 80, discharging: true };

test("Handy verbunden und Strom da: wach. Auf Akku oder getrennt: nicht.", async () => {
  const said: boolean[] = [], a = createAwake(async (_c, x) => void said.push(x.on), store());
  a.phone({ linked: true }); await wait();
  assert.deepEqual(said, [false], "solange der Akku nicht gelesen ist, abwarten");
  a.phone({ battery: ON }); await wait(); assert.equal(said.at(-1), true);
  a.phone({ battery: ON }); await wait(); assert.equal(said.length, 2, "nicht dauernd dasselbe melden");
  a.phone({ battery: OFF }); await wait(); assert.equal(said.at(-1), false);
  a.phone({ battery: null }); await wait(); assert.equal(said.at(-1), true, "ohne Akku ist es ein Computer am Strom");
  a.phone({ linked: false }); await wait(); assert.equal(said.at(-1), false);
});

test("Sleepless und Handy stören einander nicht", async () => {
  const s = store({ "lenzo.sleepless": "1" }), said: boolean[] = [], a = createAwake(async (_c, x) => void said.push(x.on), s);
  await a.apply(); assert.deepEqual(said, [true]);
  a.phone({ linked: true, battery: OFF }); await a.setPhone(false); assert.deepEqual(said, [true], "Sleepless gilt weiter");
  await a.setPhone(true); a.phone({ battery: ON }); await a.setSleepless(false); assert.deepEqual(said, [true], "jetzt hält das Handy ihn wach");
  await a.setPhone(false); assert.deepEqual(said, [true, false]);
});

test("Lehnt das System ab, bleibt der Schalter, wie er war", async () => {
  const s = store(), a = createAwake(async (_c, x) => { if (x.on) throw "abgelehnt"; }, s);
  await assert.rejects(a.setSleepless(true).catch((e) => { throw new Error(e); }), /abgelehnt/);
  assert.equal(s.v["lenzo.sleepless"], "0");
});

test("Eingebaute Adresse: nur eine gültige zählt", () => {
  assert.equal(homePage(undefined), ""); assert.equal(homePage("http://handy.example"), "");
  assert.equal(homePage("https://handy.example/"), "https://handy.example");
});
