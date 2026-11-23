// Serverfehler an Sentry melden, ohne SDK: ein einzelner HTTP-Aufruf im Envelope-Format.
// Das Node-SDK bringt viel Instrumentierung mit und verlängert jeden Kaltstart, hier reicht eine Meldung pro 500.
// Ohne SENTRY_DSN passiert nichts. Persönliche Daten gehen nicht mit: nur Fehlertyp, Meldung, Stack und Pfad.
import { randomUUID } from "node:crypto";

export interface Dsn { url: string; key: string; dsn: string }

/** https://<key>@<host>/<projekt> → Adresse für Envelopes und öffentlicher Schlüssel */
export function parseDsn(dsn: string | undefined): Dsn | null {
  if (!dsn) return null;
  try {
    const u = new URL(dsn);
    const project = u.pathname.replace(/^\//, "");
    if (u.protocol !== "https:" || !u.username || !/^\d+$/.test(project)) return null;
    return { url: `https://${u.host}/api/${project}/envelope/`, key: u.username, dsn };
  } catch {
    return null;
  }
}

export function envelope(d: Dsn, err: unknown, tags: Record<string, string>, now = new Date()): string {
  const e = err instanceof Error ? err : new Error(String(err));
  const id = randomUUID().replace(/-/g, "");
  const event = {
    event_id: id, timestamp: now.getTime() / 1000, platform: "node", level: "error",
    environment: process.env.VERCEL_ENV ?? "development", release: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12),
    exception: { values: [{ type: e.name, value: e.message.slice(0, 1000) }] },
    extra: { stack: e.stack?.slice(0, 8000) }, tags,
  };
  return [JSON.stringify({ event_id: id, sent_at: now.toISOString(), dsn: d.dsn }), JSON.stringify({ type: "event" }), JSON.stringify(event)].join("\n");
}

/** Meldet einen Fehler. Wirft nie: ein Ausfall von Sentry darf die Antwort nicht stören. */
export async function reportError(dsn: string | undefined, err: unknown, tags: Record<string, string> = {}): Promise<void> {
  const d = parseDsn(dsn);
  if (!d) return;
  try {
    await fetch(d.url, {
      method: "POST", signal: AbortSignal.timeout(2000),
      headers: { "Content-Type": "application/x-sentry-envelope", "X-Sentry-Auth": `Sentry sentry_version=7, sentry_key=${d.key}, sentry_client=lenzo/1` },
      body: envelope(d, err, tags),
    });
  } catch { /* Sentry nicht erreichbar */ }
}
