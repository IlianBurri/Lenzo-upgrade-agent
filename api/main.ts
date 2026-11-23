// Eingang auf Vercel: vercel.json leitet alle /api/*-Anfragen hierher.
import { reportError } from "../src/cloud/report.js";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createApp } from "../src/cloud/app.js";
import { githubToken, identifyUser, verifyOwner } from "../src/cloud/auth.js";
import { postgresDb } from "../src/cloud/db.js";
import { desktopReleases, github, githubCodeExchange } from "../src/cloud/github.js";
import { vercelSandbox } from "../src/cloud/sandbox.js";

// Zeitpläne rechnen in Schweizer Zeit, nicht in der UTC-Zeit des Servers
process.env.TZ = "Europe/Zurich";

let app: ReturnType<typeof createApp> | undefined;
// Alle früheren Adressen: Workflows, die dort eingerichtet wurden, melden sich weiter dorthin
const OLD_URLS = ["https://relvo-upgrade-agent.vercel.app", "https://lenzo-ai.vercel.app"];

function getApp() {
  if (app) return app;
  const { DATABASE_URL, VERCEL_PROJECT_PRODUCTION_URL, RELVO_PUBLIC_URL, CRON_SECRET } = process.env;
  if (!DATABASE_URL) throw new Error("DATABASE_URL fehlt.");
  const publicUrl = RELVO_PUBLIC_URL ?? (VERCEL_PROJECT_PRODUCTION_URL ? `https://${VERCEL_PROJECT_PRODUCTION_URL}` : "");
  if (!publicUrl) throw new Error("RELVO_PUBLIC_URL fehlt.");
  const db = postgresDb(DATABASE_URL);
  app = createApp({
    db, github, sandbox: vercelSandbox, verify: verifyOwner, identify: identifyUser, githubToken,
    publicUrl, cronSecret: CRON_SECRET,
    reportError: (err, tags) => reportError(process.env.SENTRY_DSN, err, tags),
    // Tägliches Backup (Supabase Gratis-Plan hat keine): privates Repo und öffentlicher Schlüssel aus scripts/backup-keys.mjs
    backup: process.env.LENZO_BACKUP_REPO && process.env.LENZO_BACKUP_PUBLIC_KEY
      ? { repo: process.env.LENZO_BACKUP_REPO, publicKey: process.env.LENZO_BACKUP_PUBLIC_KEY } : undefined,
    // Installer der Desktop-App: Releases «desktop-v…» im privaten Repo
    desktopReleases: desktopReleases(process.env.LENZO_DESKTOP_REPO || "IlianBurri/Lenzo-upgrade-agent"),
    // GitHub-OAuth-App der Desktop-App (Callback http://127.0.0.1/callback). Ohne beide Werte antwortet die Route mit 503.
    desktopGithub: process.env.LENZO_DESKTOP_GITHUB_CLIENT_ID && process.env.LENZO_DESKTOP_GITHUB_CLIENT_SECRET
      ? { clientId: process.env.LENZO_DESKTOP_GITHUB_CLIENT_ID, exchange: githubCodeExchange(process.env.LENZO_DESKTOP_GITHUB_CLIENT_ID, process.env.LENZO_DESKTOP_GITHUB_CLIENT_SECRET) }
      : undefined,
    // Hiess früher Relvo: bestehende Workflows zeigen noch auf diese Adresse
    oldUrls: OLD_URLS.filter((u) => u !== publicUrl),
    env: {
      apiKey: !!process.env.ANTHROPIC_API_KEY,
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
