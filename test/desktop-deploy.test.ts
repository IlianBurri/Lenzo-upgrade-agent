import { test } from "node:test";
import assert from "node:assert/strict";
import { deployFor } from "../desktop/src/deploy.ts";

test("Veröffentlichen: Anbieter aus dem Hosting im Bauplan", () => {
  assert.equal(deployFor("Vercel")?.command, "npx vercel@latest deploy --prod");
  assert.equal(deployFor("Netlify, Supabase für die Datenbank")?.provider, "Netlify");
  assert.equal(deployFor("vercel und supabase")?.provider, "Vercel");
  assert.equal(deployFor("Hetzner"), null);
  assert.equal(deployFor(""), null);
});
