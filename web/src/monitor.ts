// Fehler-Überwachung mit Sentry. Erst nach dem Laden nachgeladen (eigener Chunk), damit lenzo.fun nicht langsamer wird.
// Ohne VITE_SENTRY_DSN passiert nichts. Keine persönlichen Daten (dataCollection: alles aus), keine Leistungsmessung.
type SentryModule = typeof import("@sentry/browser");
let sentry: Promise<SentryModule> | null = null;

export function startMonitoring() {
  const dsn = import.meta.env.VITE_SENTRY_DSN as string | undefined;
  if (!dsn || sentry) return;
  sentry = import("@sentry/browser").then((S) => {
    S.init({ dsn, tracesSampleRate: 0, dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false }, environment: location.hostname === "lenzo.fun" ? "production" : "development" });
    return S;
  });
}

/** Für Fehler, die React selbst abfängt (Fehlerseite): die landen nicht bei den globalen Handlern */
export function reportError(err: unknown) {
  void sentry?.then((S) => S.captureException(err));
}
