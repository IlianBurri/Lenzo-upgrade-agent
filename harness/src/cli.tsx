// Der Befehl «lenzo»: startet Lenzo im aktuellen Projekt. Claude Code und Codex laufen mit deinem eigenen Konto.
// LENZO_CLAUDE und LENZO_CODEX setzen andere Programme ein (Tests mit Fake-Agenten), LENZO_HOME einen anderen
// Ordner für Gedächtnis, Buddies und Einstellungen.
import path from "node:path";
import { render } from "ink";
import { Hub } from "./core/hub";
import { lenzoHome, loadConfig } from "./core/memory";
import { App } from "./tui/App";
import { openBrowser, startWeb } from "./web/server";

const HELP = `Lenzo: mehrere Agenten und Buddies im Terminal

Verwendung:
  lenzo              im aktuellen Projekt starten
  lenzo <ordner>     in einem anderen Projekt starten
  lenzo web [ordner] im Browser bedienen, nur auf diesem Rechner
                     (--port <zahl>, --no-open: Browser nicht öffnen)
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
const hubFor = (cwd: string) => new Hub({ cwd, home: lenzoHome(), commands: { claude: process.env.LENZO_CLAUDE, codex: process.env.LENZO_CODEX } });

/** lenzo web [ordner] [--port n] [--no-open]: Server auf 127.0.0.1, läuft bis Strg+C */
async function web(args: string[]) {
  const i = args.indexOf("--port");
  const port = i >= 0 ? Number(args.splice(i, 2)[1]) : 4317;
  const dir = args.find((x) => !x.startsWith("--"));
  const cwd = path.resolve(dir ?? process.cwd());
  const hub = hubFor(cwd);
  const { server, url } = await startWeb({ hub, cwd, port: Number.isInteger(port) && port >= 0 && port < 65536 ? port : 4317 });
  console.log(`Lenzo läuft im Browser für ${path.basename(cwd)}:\n\n  ${url}\n\nNur auf diesem Rechner erreichbar. Beenden mit Strg+C.`);
  if (!args.includes("--no-open")) openBrowser(url);
  const end = () => { hub.stopAll(); server.close(); process.exit(0); };
  process.on("SIGINT", end);
  process.on("SIGTERM", end);
}

async function terminal() {
  if (!process.stdin.isTTY) {
    console.error("Lenzo braucht ein Terminal (TTY). Im Browser: lenzo web");
    process.exit(1);
  }
  const cwd = path.resolve(arg ?? process.cwd());
  const hub = hubFor(cwd);
  const home = lenzoHome();
  const app = render(<App hub={hub} project={path.basename(cwd)} view={loadConfig(home).view} home={home} />, { exitOnCtrlC: false });
  await app.waitUntilExit();
  hub.stopAll();
}

if (arg === "web") await web(process.argv.slice(3));
else await terminal();
