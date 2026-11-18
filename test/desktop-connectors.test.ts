import assert from "node:assert/strict";
import { test } from "node:test";
import { CONNECTORS, filterConnectors, toServer } from "../desktop/src/connectors.ts";
import { emptyServer, serverProblem } from "../desktop/src/mcp.ts";

test("Katalog: eindeutige, gültige Einträge, die der Rust-Teil annimmt", () => {
  assert.ok(CONNECTORS.length >= 50, `nur ${CONNECTORS.length}`);
  assert.equal(new Set(CONNECTORS.map((c) => c.id)).size, CONNECTORS.length);
  for (const c of CONNECTORS) {
    const s = toServer(c, emptyServer());
    assert.equal(serverProblem(s, []), "", c.id);
    if (c.auth !== "lokal") assert.ok(c.url?.startsWith("https://"), c.id);
  }
  const gh = toServer(CONNECTORS.find((c) => c.id === "github")!, emptyServer());
  assert.equal(gh.tokenFrom, "github");
  assert.equal(gh.oauth, false);
  assert.equal(toServer(CONNECTORS.find((c) => c.id === "notion")!, emptyServer()).oauth, true);
});

test("Suche und Kategorien", () => {
  assert.deepEqual(filterConnectors(CONNECTORS, "jira", "alle").map((c) => c.id), ["atlassian"]);
  assert.ok(filterConnectors(CONNECTORS, "", "design").every((c) => c.category === "design"));
  assert.equal(filterConnectors(CONNECTORS, "gibtsnicht", "alle").length, 0);
});
