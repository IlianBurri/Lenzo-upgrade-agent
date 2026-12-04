// Standardwerte von VS Code für Lenzo IDE ändern, wie es VSCodium mit Patches macht (aus dem früheren Build-Repo lenzo-ide): KI von Copilot aus,
// kein «copilot»-Befehl im Terminal, Telemetrie aus, kein Copilot-Onboarding, Lenzo-Symbole. Läuft mehrfach ohne Schaden.
// Passt ein Muster nach einem VS-Code-Update nicht mehr, bricht das Skript ab, damit es niemand übersieht.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = process.argv[2];
const changes = [
  ["src/vs/workbench/contrib/chat/browser/chat.shared.contribution.ts",
    "including chat and inline suggestions.\"),\n\t\t\tdefault: false,", "including chat and inline suggestions.\"),\n\t\t\tdefault: true,"],
  ["src/vs/workbench/contrib/chat/browser/chat.shared.contribution.ts",
    "A GitHub Copilot CLI that you installed yourself isn't affected.\"),\n\t\t\tdefault: true,", "A GitHub Copilot CLI that you installed yourself isn't affected.\"),\n\t\t\tdefault: false,"],
  ["src/vs/platform/telemetry/common/telemetryService.ts",
    "'default': TelemetryConfiguration.ON,", "'default': TelemetryConfiguration.OFF,"],
  // Symbol-Design der Lenzo-Erweiterung (lenzo-icons). Nur der Standard der Einstellung, «Default» bleibt wählbar.
  ["src/vs/workbench/services/themes/common/themeConfiguration.ts",
    "type: ['string', 'null'],\n\tdefault: ThemeSettingDefaults.PRODUCT_ICON_THEME,", "type: ['string', 'null'],\n\tdefault: 'lenzo-icons',"],
];

let failed = 0;
for (const [file, before, after] of changes) {
  const p = join(root, file);
  const text = readFileSync(p, "utf8");
  if (text.includes(after)) continue;
  if (!text.includes(before)) { console.error(`Muster nicht gefunden in ${file}:\n${before}`); failed++; continue; }
  writeFileSync(p, text.replace(before, after));
}
// Onboarding (Copilot-Anmeldung beim ersten Start): Standard aus
const onboarding = join(root, "src/vs/workbench/contrib/welcomeGettingStarted/browser/gettingStarted.contribution.ts");
const t = readFileSync(onboarding, "utf8");
const re = /('workbench\.welcomePage\.experimentalOnboarding':\s*\{[^}]*?default:\s*)true/s;
if (re.test(t)) writeFileSync(onboarding, t.replace(re, "$1false"));
else if (!/'workbench\.welcomePage\.experimentalOnboarding':\s*\{[^}]*?default:\s*false/s.test(t)) { console.error("Muster nicht gefunden: experimentalOnboarding"); failed++; }

if (failed) { console.error(`${failed} Standardwerte konnten nicht gesetzt werden.`); process.exit(1); }
console.log("Standardwerte gesetzt: KI von Copilot aus, kein copilot-Befehl, Telemetrie aus, kein Onboarding");
