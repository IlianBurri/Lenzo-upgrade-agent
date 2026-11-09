// Eingang auf Vercel: vercel.json leitet alle /api/*-Anfragen hierher.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createApp } from "../src/cloud/app.js";
import { githubToken, identifyUser, verifyOwner } from "../src/cloud/auth.js";
import { postgresDb } from "../src/cloud/db.js";
import { github } from "../src/cloud/github.js";
import { vercelSandbox } from "../src/cloud/sandbox.js";
import { postgresCreditStore } from "../src/ai/credits.js";
import { providersFromEnv } from "../src/ai/providers.js";
import { aiService } from "../src/ai/service.js";
import { vercelHosting } from "../src/cloud/hosting.js";
import { supabaseAppDb } from "../src/cloud/appdb.js";
import { webPush } from "../src/cloud/push.js";

// Zeitpläne rechnen in Schweizer Zeit, nicht in der UTC-Zeit des Servers
process.env.TZ = "Europe/Zurich";

let app: ReturnType<typeof createApp> | undefined;
const OLD_URL = "https://relvo-upgrade-agent.vercel.app";

function getApp() {
  if (app) return app;
  const { DATABASE_URL, VERCEL_PROJECT_PRODUCTION_URL, RELVO_PUBLIC_URL, CRON_SECRET } = process.env;
  if (!DATABASE_URL) throw new Error("DATABASE_URL fehlt.");
  const publicUrl = RELVO_PUBLIC_URL ?? (VERCEL_PROJECT_PRODUCTION_URL ? `https://${VERCEL_PROJECT_PRODUCTION_URL}` : "");
  if (!publicUrl) throw new Error("RELVO_PUBLIC_URL fehlt.");
  const db = postgresDb(DATABASE_URL);
  app = createApp({
    db, github, sandbox: vercelSandbox, verify: verifyOwner, identify: identifyUser, githubToken,
    ai: aiService({ store: postgresCreditStore(db.run), providers: providersFromEnv(process.env) }),
    publicUrl, cronSecret: CRON_SECRET,
    // Builder: nur mit Vercel-Token. Der Agent in deinen eigenen Projekten nutzt dein Claude-Abo, sonst den API-Schlüssel.
    hosting: process.env.VERCEL_TOKEN && process.env.VERCEL_TEAM_ID ? vercelHosting(process.env.VERCEL_TOKEN, process.env.VERCEL_TEAM_ID) : undefined,
    push: process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY ? webPush(process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY, "mailto:lenzoupgrade.ai@gmail.com") : undefined,
    openrouterKey: process.env.OPENROUTER_API_KEY || undefined,
    appDb: process.env.LENZO_APPS_DATABASE_URL && process.env.LENZO_APPS_SUPABASE_URL && process.env.LENZO_APPS_SUPABASE_ANON_KEY
      ? supabaseAppDb(process.env.LENZO_APPS_DATABASE_URL, process.env.LENZO_APPS_SUPABASE_URL, process.env.LENZO_APPS_SUPABASE_ANON_KEY) : undefined,
    builderSecret: process.env.CLAUDE_CODE_OAUTH_TOKEN ? { name: "CLAUDE_CODE_OAUTH_TOKEN", value: process.env.CLAUDE_CODE_OAUTH_TOKEN }
      : process.env.ANTHROPIC_API_KEY ? { name: "ANTHROPIC_API_KEY", value: process.env.ANTHROPIC_API_KEY } : undefined,
    builderDailyUsd: Number(process.env.BUILDER_DAILY_USD) || undefined,
    projectMonthlyUsd: Number(process.env.BUILDER_PROJECT_MONTHLY_USD) || undefined,
    // Hiess früher Relvo: bestehende Workflows zeigen noch auf diese Adresse
    oldUrls: [OLD_URL].filter((u) => u !== publicUrl),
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
      // Vercel setzt die Adresse des Besuchers als ersten Eintrag, nur für den Spamschutz
      ip: String(req.headers["x-forwarded-for"] ?? "").split(",")[0].trim(),
    });
    res.status(status).json(body);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Lenzo hat gerade ein Problem. Versuch es in ein paar Minuten nochmal." });
  }
}
