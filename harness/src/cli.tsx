// Der Befehl «lenzo»: startet Lenzo im aktuellen Projekt. Claude Code und Codex laufen mit deinem eigenen Konto.
// LENZO_CLAUDE und LENZO_CODEX setzen andere Programme ein (Tests mit Fake-Agenten), LENZO_HOME einen anderen
// Ordner für Gedächtnis, Buddies und Einstellungen.
import path from "node:path";
import { render } from "ink";
import { Hub } from "./core/hub";
import { lenzoHome, loadConfig } from "./core/memory";
import { App } from "./tui/App";

const HELP = `Lenzo: mehrere Agenten und Buddies im Terminal

Verwendung:
  lenzo              im aktuellen Projekt starten
  lenzo <ordner>     in einem anderen Projekt starten
  lenzo --version    Version anzeigen

Im Programm:
  @Name Text         Nachricht an einen Buddy
  Tab                Dashboard, Sitzungen, Fokus
  j / n / i          Freigabe erlauben, ablehnen, für die Sitzung immer
  /hilfe             alle Befehle

Buddies liegen in .lenzo/agents/*.json (Projekt) und ~/.lenzo/agents/*.json.
Gedächtnis in .lenzo/memory.md und ~/.lenzo/memory.md.`;

// Beim Bündeln für die Website gesetzt (scripts/release.mjs)
declare const LENZO_VERSION: string | undefined;

const arg = process.argv[2];
if (arg === "-h" || arg === "--help") {
  console.log(HELP);
  process.exit(0);
}
if (arg === "-v" || arg === "--version") {
  console.log(typeof LENZO_VERSION === "string" ? LENZO_VERSION : "dev");
  process.exit(0);
}
if (!process.stdin.isTTY) {
  console.error("Lenzo braucht ein Terminal (TTY).");
  process.exit(1);
}

const cwd = path.resolve(arg ?? process.cwd());
const home = lenzoHome();
const hub = new Hub({ cwd, home, commands: { claude: process.env.LENZO_CLAUDE, codex: process.env.LENZO_CODEX } });
const app = render(<App hub={hub} project={path.basename(cwd)} view={loadConfig(home).view} home={home} />, { exitOnCtrlC: false });
await app.waitUntilExit();
hub.stopAll();
