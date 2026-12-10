// Der Befehl «lenzo»: startet Lenzo im aktuellen Projekt. Claude Code und Codex laufen mit deinem eigenen Konto.
// LENZO_CLAUDE und LENZO_CODEX setzen andere Programme ein (Tests mit Fake-Agenten), LENZO_HOME einen anderen
// Ordner für Gedächtnis, Buddies und Einstellungen.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { render } from "ink";
import { Hub } from "./core/hub";
import { lenzoHome, loadConfig } from "./core/memory";
import { detectRuntime, imageExists, runArgs, SANDBOX_DOCKERFILE, SANDBOX_IMAGE, type Sandbox } from "./core/sandbox";
import { App } from "./tui/App";
import { openBrowser, startWeb } from "./web/server";

const HELP = `Lenzo: mehrere Agenten und Buddies im Terminal

Verwendung:
  lenzo              im aktuellen Projekt starten
  lenzo <ordner>     in einem anderen Projekt starten
  lenzo web [ordner] im Browser bedienen, nur auf diesem Rechner
                     (--port <zahl>, --no-open: Browser nicht öffnen)
  lenzo --sandbox    (auch mit web) Claude Code und Testläufe in einem Container,
                     der nur die Kopie des Agenten sieht (Docker oder Podman)
  lenzo sandbox build | login | status
                     Container einrichten: Image bauen, im Container anmelden, prüfen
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

// --sandbox darf überall stehen
const sandboxFlag = process.argv.includes("--sandbox");
const argv = process.argv.slice(2).filter((a) => a !== "--sandbox");
const arg = argv[0];
if (arg === "-h" || arg === "--help") {
  console.log(HELP);
  process.exit(0);
}
if (arg === "-v" || arg === "--version") {
  console.log(typeof LENZO_VERSION === "string" ? LENZO_VERSION : "dev");
  process.exit(0);
}
const sandboxHome = () => path.join(lenzoHome(), "sandbox", "home");

/** Container-Einstellungen, oder null ohne --sandbox. Fehlt etwas, sagt Lenzo was und beendet sich. */
function sandboxOrExit(): Sandbox | null {
  if (!sandboxFlag) return null;
  const runtime = detectRuntime();
  if (!runtime) { console.error("Für --sandbox braucht Lenzo Docker oder Podman, und es muss laufen (docker info). Oder LENZO_SANDBOX_RUNTIME setzen."); process.exit(1); }
  const sb: Sandbox = { runtime, image: process.env.LENZO_SANDBOX_IMAGE || SANDBOX_IMAGE, home: sandboxHome() };
  if (!imageExists(sb)) { console.error(`Das Image «${sb.image}» fehlt. Mit «lenzo sandbox build» baust du es (einmalig, braucht Internet).`); process.exit(1); }
  mkdirSync(sb.home, { recursive: true });
  return sb;
}

const hubFor = (cwd: string, sandbox: Sandbox | null) => new Hub({ cwd, home: lenzoHome(), commands: { claude: process.env.LENZO_CLAUDE, codex: process.env.LENZO_CODEX }, sandbox: sandbox ?? undefined });

/** lenzo sandbox build | login | status */
function sandboxCommand(what: string | undefined) {
  const runtime = detectRuntime();
  if (!runtime) { console.error("Docker oder Podman nicht gefunden oder nicht gestartet (docker info)."); process.exit(1); }
  const sb: Sandbox = { runtime, image: process.env.LENZO_SANDBOX_IMAGE || SANDBOX_IMAGE, home: sandboxHome() };
  if (what === "build") {
    const dir = mkdtempSync(path.join(os.tmpdir(), "lenzo-sandbox-"));
    writeFileSync(path.join(dir, "Dockerfile"), SANDBOX_DOCKERFILE);
    console.log(`Baue ${sb.image} mit ${runtime} (installiert Claude Code im Image, einmalig) …`);
    process.exit(spawnSync(runtime, ["build", "-t", sb.image, dir], { stdio: "inherit" }).status ?? 1);
  }
  if (what === "login") {
    if (!imageExists(sb)) { console.error("Zuerst «lenzo sandbox build»."); process.exit(1); }
    mkdirSync(sb.home, { recursive: true });
    console.log("Starte Claude Code im Container. Melde dich dort an (/login) und beende mit /exit. Die Anmeldung bleibt in ~/.lenzo/sandbox/home und ist von deiner eigenen getrennt.");
    const a = runArgs(sb, { mount: sb.home, workdir: "/home/lenzo", tty: true });
    process.exit(spawnSync(runtime, [...a, "claude"], { stdio: "inherit" }).status ?? 1);
  }
  if (what === "status" || !what) {
    console.log(`Laufzeit:  ${runtime}\nImage:     ${sb.image} (${imageExists(sb) ? "vorhanden" : "fehlt: lenzo sandbox build"})\nAnmeldung: ${sb.home}`);
    process.exit(0);
  }
  console.error("lenzo sandbox build | login | status");
  process.exit(1);
}

/** lenzo web [ordner] [--port n] [--no-open]: Server auf 127.0.0.1, läuft bis Strg+C */
async function web(args: string[]) {
  const i = args.indexOf("--port");
  const port = i >= 0 ? Number(args.splice(i, 2)[1]) : 4317;
  const dir = args.find((x) => !x.startsWith("--"));
  const cwd = path.resolve(dir ?? process.cwd());
  const hub = hubFor(cwd, sandboxOrExit());
  const { server, url } = await startWeb({ hub, cwd, sandbox: sandboxFlag, port: Number.isInteger(port) && port >= 0 && port < 65536 ? port : 4317 });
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
  const hub = hubFor(cwd, sandboxOrExit());
  const home = lenzoHome();
  const app = render(<App hub={hub} project={path.basename(cwd)} view={loadConfig(home).view} home={home} />, { exitOnCtrlC: false });
  await app.waitUntilExit();
  hub.stopAll();
}

if (arg === "sandbox") sandboxCommand(argv[1]);
else if (arg === "web") await web(argv.slice(1));
else await terminal();
