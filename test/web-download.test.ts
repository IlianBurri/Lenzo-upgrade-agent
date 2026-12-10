// Download der Desktop-App auf der Website: System erkennen, passende Datei wählen, veraltete Versionen nicht ausliefern.
import assert from "node:assert/strict";
import { test } from "node:test";
import { availableOs, decide, detectOs, isCurrent, pickAsset, versionOf, type Asset, type Release } from "../web/src/site/download.ts";

const UA = {
  win: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36",
  mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15",
  linux: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36",
  android: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36",
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
  chromeos: "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36",
};

test("das System wird aus dem Browser erkannt", () => {
  assert.equal(detectOs({ userAgent: UA.win, platform: "Win32" }), "windows");
  assert.equal(detectOs({ userAgent: UA.mac, platform: "MacIntel" }), "mac");
  assert.equal(detectOs({ userAgent: UA.linux, platform: "Linux x86_64" }), "linux");
  assert.equal(detectOs({ userAgent: UA.win, userAgentData: { platform: "Windows" } }), "windows");
  assert.equal(detectOs({ userAgent: UA.linux, userAgentData: { platform: "Linux" } }), "linux");
});

test("Handy, Tablet und Unbekanntes bekommen keine Desktop-Datei geraten", () => {
  assert.equal(detectOs({ userAgent: UA.android, platform: "Linux armv81" }), null);
  assert.equal(detectOs({ userAgent: UA.iphone, platform: "iPhone" }), null);
  assert.equal(detectOs({ userAgent: UA.mac, platform: "MacIntel", maxTouchPoints: 5 }), null, "iPadOS gibt sich als Mac aus");
  assert.equal(detectOs({ userAgent: UA.chromeos, platform: "Linux x86_64" }), null);
  assert.equal(detectOs({}), null);
});

const asset = (name: string): Asset => ({ name, browser_download_url: `https://example.com/${name}` });
const FILES = ["Lenzo-Desktop_0.3.0_x64-setup.exe", "Lenzo-Desktop_0.3.0_x64-setup.exe.sig", "Lenzo-Desktop_0.3.0_amd64.deb", "Lenzo-Desktop_0.3.0_amd64.AppImage", "Lenzo-Desktop_0.3.0_universal.dmg", "latest.json"].map(asset);

test("die passende Datei: Setup für Windows, dmg für Mac, AppImage vor deb für Linux, nie die Signatur", () => {
  assert.equal(pickAsset(FILES, "windows")?.name, "Lenzo-Desktop_0.3.0_x64-setup.exe");
  assert.equal(pickAsset(FILES, "mac")?.name, "Lenzo-Desktop_0.3.0_universal.dmg");
  assert.equal(pickAsset(FILES, "linux")?.name, "Lenzo-Desktop_0.3.0_amd64.AppImage");
  assert.equal(pickAsset(FILES.filter((a) => !/AppImage/.test(a.name)), "linux")?.name, "Lenzo-Desktop_0.3.0_amd64.deb");
  assert.equal(pickAsset([asset("x.exe.sig")], "windows"), null, "eine Signatur ist keine Datei zum Installieren");
  assert.equal(pickAsset([], "mac"), null);
});

test("welche Systeme es gibt, steht in den Dateien", () => {
  assert.deepEqual(availableOs(FILES), ["windows", "mac", "linux"]);
  assert.deepEqual(availableOs([asset("Lenzo-Desktop_0.2.7_x64-setup.exe")]), ["windows"]);
});

test("Versionen: Zahl aus dem Namen, alte Versionen sind nicht aktuell", () => {
  assert.deepEqual(versionOf("desktop-v0.2.7"), [0, 2, 7]);
  assert.equal(versionOf("ohne-zahl"), null);
  assert.equal(isCurrent("desktop-v0.2.7"), false, "die alte App mit Lenzo-Konto wird nicht ausgeliefert");
  assert.equal(isCurrent("desktop-v0.3.0"), true);
  assert.equal(isCurrent("v0.10.0"), true, "zweistellige Zahlen vergleichen richtig");
  assert.equal(isCurrent("v1.0.0"), true);
  assert.equal(isCurrent("nightly"), false);
});

test("Entscheidung beim Klick: Datei, bald oder keine Datei für dieses System", () => {
  const neu: Release = { tag_name: "desktop-v0.3.0", html_url: "https://example.com/r", assets: FILES };
  assert.deepEqual(decide(neu, "linux"), { kind: "file", url: "https://example.com/Lenzo-Desktop_0.3.0_amd64.AppImage", name: "Lenzo-Desktop_0.3.0_amd64.AppImage" });
  assert.deepEqual(decide({ ...neu, assets: [asset("a-setup.exe")] }, "mac"), { kind: "none", os: "mac" });
  assert.deepEqual(decide({ ...neu, tag_name: "desktop-v0.2.7" }, "windows"), { kind: "soon" }, "veraltet: nichts ausliefern");
  assert.deepEqual(decide(null, "windows"), { kind: "soon" }, "GitHub nicht erreichbar oder keine Version");
});
