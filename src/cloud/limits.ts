// Grenzen für freigeschaltete Konten. Der Admin hat keine. Läufe kosten die Konten ihre eigenen
// Actions-Minuten und Schlüssel, aber jede Anfrage, jeder Cron-Durchgang und jede Zeile in der
// Datenbank läuft über die Gratis-Kontingente von Vercel und Supabase. Nur hier ändern.
export const MEMBER_LIMITS = {
  /** Eingetragene Repos */
  repos: 10,
  /** Jobs mit Zeitplan */
  jobs: 5,
  /** Gestartete Läufe und Aufträge pro Tag (UTC), auch die aus Zeitplänen */
  runsPerDay: 20,
  /** Gleichzeitige Läufe, egal was in den Einstellungen steht */
  maxParallel: 2,
};
