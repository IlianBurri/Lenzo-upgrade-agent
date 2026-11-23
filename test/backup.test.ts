import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/cloud/app.ts";
import { memoryDb } from "../src/cloud/db.ts";
import { backupKeys, openBackup } from "../src/cloud/backup.ts";

test("Backup: der Cron legt die Datenbank verschlüsselt ins private Repo, nur der private Schlüssel öffnet sie", async () => {
  const db = memoryDb();
  await db.put("settings", "owner", { userId: "user_1" });
  await db.put("waitlist", "user_2", { userId: "user_2", email: "anna@example.com" });
  await db.put("runtoken", "r1", { hash: "geheim" });
  const keys = await backupKeys();
  const written: { repo: string; branch: string; path: string; content: string }[] = [];
  const app = createApp({
    db, sandbox: {} as never, publicUrl: "https://x", env: { apiKey: false, openaiKey: false },
    verify: async () => null, githubToken: async () => "gh-token", cronSecret: "c",
    github: { writeFile: async (_t: string, repo: string, branch: string, path: string, content: string) => { written.push({ repo, branch, path, content }); } } as never,
    backup: { repo: "ich/lenzo-backups", publicKey: keys.publicKey },
  });
  const res = await app({ method: "GET", path: "/api/cron", query: new URLSearchParams(), authorization: "Bearer c", body: undefined });
  assert.equal((res.body as any).backup, "ok");
  assert.equal(written.length, 1);
  assert.equal(written[0].repo, "ich/lenzo-backups");
  assert.match(written[0].path, /^backups\/\d{4}-\d{2}-\d{2}\.sealed$/);
  assert.doesNotMatch(written[0].content, /anna@example\.com/, "im Repo steht nichts lesbar");

  const opened = await openBackup(written[0].content, keys.publicKey, keys.privateKey);
  assert.ok(opened.docs.some((d) => d.kind === "waitlist" && (d.data as any).email === "anna@example.com"));
  assert.ok(!opened.docs.some((d) => d.kind === "runtoken"), "kurzlebige Lauf-Token nicht dabei");
  const other = await backupKeys();
  await assert.rejects(() => openBackup(written[0].content, other.publicKey, other.privateKey), "fremder Schlüssel öffnet nichts");
});
