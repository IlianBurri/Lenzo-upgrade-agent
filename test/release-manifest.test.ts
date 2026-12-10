// latest.json für die automatische Aktualisierung: richtige Dateien, richtige Adressen, nichts ohne Signatur.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
// @ts-expect-error reines JavaScript ohne Typen
import { manifest } from "../scripts/release-manifest.mjs";

const ASSETS = [
  "Lenzo-Desktop_0.3.0_x64-setup.exe", "Lenzo-Desktop_0.3.0_x64-setup.exe.sig",
  "Lenzo-Desktop_0.3.0_amd64.deb", "Lenzo-Desktop_0.3.0_amd64.AppImage", "Lenzo-Desktop_0.3.0_amd64.AppImage.sig",
  "Lenzo-Desktop_0.3.0_universal.dmg", "Lenzo-Desktop.app.tar.gz", "Lenzo-Desktop.app.tar.gz.sig",
];
const SIGS = { "Lenzo-Desktop_0.3.0_x64-setup.exe": "sig-win\n", "Lenzo-Desktop_0.3.0_amd64.AppImage": "sig-linux", "Lenzo-Desktop.app.tar.gz": "sig-mac" };
const base = { version: "0.3.0", repo: "IlianBurri/Lenzo-upgrade-agent", tag: "desktop-v0.3.0", assets: ASSETS, signatures: SIGS, date: new Date("2026-12-10T12:00:00Z") };

test("alle Systeme mit Datei und Signatur, Mac für beide Chips", () => {
  const m = manifest(base);
  assert.equal(m.version, "0.3.0");
  assert.equal(m.pub_date, "2026-12-10T12:00:00.000Z");
  assert.deepEqual(Object.keys(m.platforms).sort(), ["darwin-aarch64", "darwin-x86_64", "linux-x86_64", "windows-x86_64"]);
  assert.deepEqual(m.platforms["windows-x86_64"], { signature: "sig-win", url: "https://github.com/IlianBurri/Lenzo-upgrade-agent/releases/download/desktop-v0.3.0/Lenzo-Desktop_0.3.0_x64-setup.exe" });
  assert.equal(m.platforms["linux-x86_64"].url.endsWith("amd64.AppImage"), true);
  assert.deepEqual(m.platforms["darwin-aarch64"], m.platforms["darwin-x86_64"]);
});

test("ein System ohne Signatur fehlt, damit die App nie eine ungeprüfte Datei lädt", () => {
  const m = manifest({ ...base, signatures: { "Lenzo-Desktop_0.3.0_x64-setup.exe": "sig-win" } });
  assert.deepEqual(Object.keys(m.platforms), ["windows-x86_64"]);
});

test("ohne irgendeine Signatur gibt es keine Datei, statt einer leeren", () => {
  assert.throws(() => manifest({ ...base, signatures: {} }), /Keine Datei mit Signatur/);
});

test("Sonderzeichen im Dateinamen stehen kodiert in der Adresse", () => {
  const m = manifest({ ...base, assets: ["Lenzo Desktop_0.3.0_x64-setup.exe"], signatures: { "Lenzo Desktop_0.3.0_x64-setup.exe": "s" } });
  assert.match(m.platforms["windows-x86_64"].url, /Lenzo%20Desktop_0\.3\.0_x64-setup\.exe$/);
});

test("der Befehl liest Signaturen und Dateiliste und schreibt latest.json", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "lenzo-manifest-"));
  mkdirSync(path.join(dir, "sigs"));
  writeFileSync(path.join(dir, "sigs", "Lenzo-Desktop_0.3.0_x64-setup.exe.sig"), "dGVzdA==\n");
  writeFileSync(path.join(dir, "assets.txt"), "Lenzo-Desktop_0.3.0_x64-setup.exe\nLenzo-Desktop_0.3.0_x64-setup.exe.sig\n");
  const out = path.join(dir, "latest.json");
  const script = path.join(path.dirname(new URL(import.meta.url).pathname), "..", "scripts", "release-manifest.mjs");
  execFileSync("node", [script, "--dir", path.join(dir, "sigs"), "--assets", path.join(dir, "assets.txt"), "--version", "0.3.0", "--repo", "a/b", "--tag", "desktop-v0.3.0", "--out", out]);
  const j = JSON.parse(readFileSync(out, "utf8"));
  assert.equal(j.platforms["windows-x86_64"].signature, "dGVzdA==");
  assert.equal(j.platforms["windows-x86_64"].url, "https://github.com/a/b/releases/download/desktop-v0.3.0/Lenzo-Desktop_0.3.0_x64-setup.exe");
});
