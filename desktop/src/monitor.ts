// Fehler-Überwachung mit Sentry für die Desktop-App, wie web/src/monitor.ts. Der DSN kommt beim Bauen aus .env.production.
// Ohne VITE_SENTRY_DSN passiert nichts. Keine persönlichen Daten (dataCollection: alles aus), keine Leistungsmessung.
type SentryModule = typeof import("@sentry/browser");
let sentry: Promise<SentryModule> | null = null;

export function startMonitoring() {
  const dsn = import.meta.env.VITE_SENTRY_DSN as string | undefined;
  if (!dsn || sentry) return;
  sentry = import("@sentry/browser").then((S) => {
    S.init({ dsn, tracesSampleRate: 0, dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false }, environment: import.meta.env.PROD ? "desktop" : "desktop-dev" });
    return S;
  });
}

/** Für Fehler, die React selbst abfängt (Fehlerseite): die landen nicht bei den globalen Handlern */
export function reportError(err: unknown) {
  void sentry?.then((S) => S.captureException(err));
}
