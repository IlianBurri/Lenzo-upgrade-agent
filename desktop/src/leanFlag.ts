// «Schlanker Start»: Claude Code lädt für Lenzo-Agenten nur die MCP-Server aus Lenzo und keine eigenen Benutzer-Einstellungen
// (Plugins, Hooks, claude.ai-Verbindungen). Gemessen spart das bei vielen Plugins rund 60 % der Token beim Start einer Sitzung.
// Standardmässig an, unter Einstellungen → Allgemein abschaltbar.
const KEY = "lenzo.lean";
export function leanOn(): boolean {
  try { return localStorage.getItem(KEY) !== "0"; } catch { return true; }
}
export const setLeanOn = (on: boolean) => { try { localStorage.setItem(KEY, on ? "1" : "0"); } catch { /* egal */ } };
