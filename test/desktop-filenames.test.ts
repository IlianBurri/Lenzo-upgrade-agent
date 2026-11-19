import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { test } from "node:test";

// Windows unterscheidet Gross- und Kleinschreibung nicht: «./Jobs» fand jobs.ts statt Jobs.tsx, die App startete leer
test("desktop/src: keine Dateien, die sich nur in der Schreibweise unterscheiden", () => {
  const names = readdirSync(new URL("../desktop/src/", import.meta.url)).map((f) => f.replace(/\.[^.]+$/, ""));
  const seen = new Map<string, string>();
  for (const n of names) {
    const other = seen.get(n.toLowerCase());
    assert.ok(!other || other === n, `«${other}» und «${n}» kollidieren unter Windows`);
    seen.set(n.toLowerCase(), n);
  }
});
