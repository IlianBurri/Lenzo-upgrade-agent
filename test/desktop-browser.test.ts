import assert from "node:assert/strict";
import { test } from "node:test";
import { toUrl, HOME_URL } from "../desktop/src/browserUrl.ts";
import { hasBrowser } from "../desktop/src/agentProfiles.ts";
import { PRESETS, toProfile } from "../desktop/src/agentPresets.ts";

test("Adresszeile: Adressen öffnen, alles andere suchen", () => {
  assert.equal(toUrl(""), HOME_URL);
  assert.equal(toUrl("https://lenzo.fun/x"), "https://lenzo.fun/x");
  assert.equal(toUrl("lenzo.fun"), "https://lenzo.fun");
  assert.equal(toUrl("localhost:3000/app"), "http://localhost:3000/app");
  assert.equal(toUrl("tauri vs electron"), "https://duckduckgo.com/?q=tauri%20vs%20electron");
  assert.ok(toUrl("javascript:alert(1)").startsWith("https://duckduckgo.com/?q="));
});

test("Browser-Zugriff: nur der Researcher ab Werk, sonst wie eingestellt", () => {
  const withWeb = PRESETS.filter((p) => toProfile(p).perms?.web === "frei").map((p) => p.id);
  assert.deepEqual(withWeb, ["research"]);
  assert.equal(hasBrowser({ name: "Researcher" }), true);
  assert.equal(hasBrowser({ name: "Researcher", browser: false }), false);
  assert.equal(hasBrowser({ name: "Backend-Entwickler" }), false);
  assert.equal(hasBrowser({ name: "Backend-Entwickler", browser: true }), true);
  assert.equal(hasBrowser({ name: "Researcher", perms: { web: "aus" } }), false);
  assert.equal(hasBrowser({ name: "X", perms: { web: "fragen" } }), true);
});
