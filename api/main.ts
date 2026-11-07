// Eingang auf Vercel: vercel.json leitet alle /api/*-Anfragen hierher.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createApp } from "../src/cloud/app.js";
import { githubToken, identifyUser, verifyOwner } from "../src/cloud/auth.js";
import { postgresDb } from "../src/cloud/db.js";
import { github } from "../src/cloud/github.js";
import { vercelSandbox } from "../src/cloud/sandbox.js";

let app: ReturnType<typeof createApp> | undefined;

function getApp() {
  if (app) return app;
  const { DATABASE_URL, VERCEL_PROJECT_PRODUCTION_URL, RELVO_PUBLIC_URL, CRON_SECRET } = process.env;
  if (!DATABASE_URL) throw new Error("DATABASE_URL fehlt.");
  const publicUrl = RELVO_PUBLIC_URL ?? (VERCEL_PROJECT_PRODUCTION_URL ? `https://${VERCEL_PROJECT_PRODUCTION_URL}` : "");
  if (!publicUrl) throw new Error("RELVO_PUBLIC_URL fehlt.");
  app = createApp({
    db: postgresDb(DATABASE_URL), github, sandbox: vercelSandbox, verify: verifyOwner, identify: identifyUser, githubToken,
    publicUrl, cronSecret: CRON_SECRET,
    env: {
      apiKey: !!process.env.ANTHROPIC_API_KEY, oauthToken: !!process.env.CLAUDE_CODE_OAUTH_TOKEN,
      openaiKey: !!process.env.OPENAI_API_KEY,
    },
  });
  return app;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const url = new URL(req.url ?? "/", "http://x");
    const sub = url.searchParams.get("p");
    url.searchParams.delete("p");
    const { status, body } = await getApp()({
      method: req.method ?? "GET", path: `/api/${sub ?? ""}`, query: url.searchParams,
      authorization: req.headers.authorization, body: req.body,
    });
    res.status(status).json(body);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: (err as Error).message });
  }
}
