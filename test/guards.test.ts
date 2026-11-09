import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { restoreProtected, suspiciousDeletions } from "../src/task.js";
import { scanProject } from "../src/security.js";

function repo(files: Record<string, string>) {
  const root = mkdtempSync(path.join(tmpdir(), "guard-"));
  const git = (...a: string[]) => execFileSync("git", a, { cwd: root });
  git("init", "-q");
  git("config", "user.email", "t@t");
  git("config", "user.name", "t");
  for (const [f, c] of Object.entries(files)) { mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); writeFileSync(path.join(root, f), c); }
  git("add", "-A");
  git("commit", "-qm", "start");
  return root;
}

test("Geschützte Dateien: Änderungen, Löschen und neue Dateien werden rückgängig gemacht, Rest bleibt", () => {
  const root = repo({ "lib/auth.js": "original", "app/impressum/page.jsx": "text", "app/page.jsx": "start" });
  try {
    writeFileSync(path.join(root, "lib/auth.js"), "kaputt");
    rmSync(path.join(root, "app/impressum/page.jsx"));
    writeFileSync(path.join(root, "app/impressum/neu.jsx"), "neu");
    writeFileSync(path.join(root, "app/page.jsx"), "geändert");
    const log: string[] = [];
    restoreProtected(root, ["lib/auth.js", "app/impressum/*"], (e) => log.push(e.text));
    assert.equal(readFileSync(path.join(root, "lib/auth.js"), "utf8"), "original");
    assert.equal(readFileSync(path.join(root, "app/impressum/page.jsx"), "utf8"), "text");
    assert.equal(existsSync(path.join(root, "app/impressum/neu.jsx")), false);
    assert.equal(readFileSync(path.join(root, "app/page.jsx"), "utf8"), "geändert", "nicht geschützt");
    assert.equal(log.length, 3);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("Löschstopp: viel weg ohne Gegenwert fällt auf, normales Umschreiben nicht", () => {
  const big = Array.from({ length: 600 }, (_, i) => `zeile ${i}`).join("\n") + "\n";
  const root = repo({ "a.js": big, "b.js": big });
  try {
    writeFileSync(path.join(root, "a.js"), "rest\n");
    assert.equal(suspiciousDeletions(root), 600);
    execFileSync("git", ["reset", "-q", "--hard", "HEAD"], { cwd: root });
    // Umschreiben: ähnlich viel kommt dazu
    writeFileSync(path.join(root, "a.js"), big.replaceAll("zeile", "neu"));
    assert.equal(suspiciousDeletions(root), 0);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("Sicherheits-Check im Lauf: findet Geheimnisse ohne sie zu nennen, lässt sauberen Code in Ruhe", () => {
  const key = "sk-" + "a".repeat(40);
  const root = repo({
    "lib/key.js": `export const k = "${key}";`, ".env": "X=1", ".env.example": "X=", "app/a.jsx": "<div dangerouslySetInnerHTML={{ __html: t }} />",
    "app/save.js": '"use server";\nexport async function s() { const sql = await db(); }',
    "app/ok.js": '"use server";\nexport async function s() { await currentUser(); const sql = await db(); }',
    "lib/db.js": "ready = sql.unsafe(SCHEMA);", "README.md": key,
  });
  try {
    const found = scanProject(root);
    const has = (file: string, level: string) => found.some((f) => f.file === file && f.level === level);
    assert.ok(has("lib/key.js", "blocker"));
    assert.ok(has(".env", "blocker"));
    assert.ok(!has(".env.example", "blocker"));
    assert.ok(has("app/a.jsx", "warning"));
    assert.ok(has("app/save.js", "warning"));
    assert.ok(!found.some((f) => f.file === "app/ok.js" || f.file === "lib/db.js" || f.file === "README.md"));
    assert.ok(!JSON.stringify(found).includes(key), "der Schlüssel taucht nicht im Ergebnis auf");
  } finally { rmSync(root, { recursive: true, force: true }); }
});
