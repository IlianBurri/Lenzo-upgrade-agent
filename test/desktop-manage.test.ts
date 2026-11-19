import assert from "node:assert/strict";
import { test } from "node:test";
import { bump, parseOutdated, upgradePrompt } from "../desktop/src/manage-store.ts";

test("Managen: npm outdated lesen, nach Sprunggrösse sortieren, Unvollständiges weglassen", () => {
  const json = JSON.stringify({
    react: { current: "18.3.1", wanted: "18.3.1", latest: "19.1.0" },
    zod: { current: "3.23.0", wanted: "3.24.1", latest: "3.24.1" },
    vite: [{ current: "6.0.1", wanted: "6.0.7", latest: "6.0.7" }],
    fehlt: { wanted: "1.0.0", latest: "1.0.0" },
    gleich: { current: "2.0.0", wanted: "2.0.0", latest: "2.0.0" },
  });
  assert.deepEqual(parseOutdated(json).map((p) => [p.name, p.bump]), [["vite", "patch"], ["zod", "minor"], ["react", "major"]]);
  assert.deepEqual(parseOutdated(""), []);
  assert.equal(bump("^1.2.3", "1.2.9"), "patch");
  assert.equal(bump("0.9.0", "1.0.0-beta.1"), "major");
});

test("Managen: Auftrag nennt Branch, Release Notes, Checks und kein Push", () => {
  const p = upgradePrompt({ name: "@tanstack/react-query", current: "4.36.1", latest: "5.62.0", bump: "major" });
  assert.match(p, /Branch «upgrade\/tanstack-react-query-5\.62\.0»/);
  assert.match(p, /Breaking Changes/);
  assert.match(p, /Release Notes/);
  assert.match(p, /Nicht pushen, nicht mergen/);
});
