// Einstellungen aus der Umgebung: LENZO_<NAME>. Der alte Name RELVO_<NAME> gilt weiter, damit bestehende .env-Dateien
// und Docker-Setups nach der Umbenennung von Relvo zu Lenzo nicht brechen.
export function env(name: string): string | undefined {
  return process.env[`LENZO_${name}`] ?? process.env[`RELVO_${name}`];
}
