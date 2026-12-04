// Macht aus einem Code-OSS-Checkout die Lenzo IDE.
//   node ide/build/prepare.mjs brand <vscode-ordner>   vor dem Build: Name, IDs, Open VSX, Symbole
//   node ide/build/prepare.mjs bundle <app-ordner>     nach dem Build: Lenzo-Erweiterung einbauen (<app-ordner> = .../resources/app)
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "..", "..");
const [cmd, target] = process.argv.slice(2);
if (!target || !existsSync(target)) throw new Error(`Ordner fehlt: ${target}`);
const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
const writeJson = (p, v) => writeFileSync(p, JSON.stringify(v, null, "\t") + "\n");

if (cmd === "brand") {
  const productPath = join(target, "product.json");
  writeJson(productPath, { ...readJson(productPath), ...readJson(join(here, "product.json")) });
  const icons = join(repo, "desktop", "src-tauri", "icons");
  cpSync(join(icons, "icon.ico"), join(target, "resources", "win32", "code.ico"));
  cpSync(join(icons, "Square150x150Logo.png"), join(target, "resources", "win32", "code_150x150.png"));
  cpSync(join(icons, "Square71x71Logo.png"), join(target, "resources", "win32", "code_70x70.png"));
  cpSync(join(icons, "icon.png"), join(target, "resources", "linux", "code.png"));
  cpSync(join(icons, "icon.icns"), join(target, "resources", "darwin", "code.icns"));
  // Lenzo-Logo in der App: Titelleiste und Willkommensseite (code-icon.svg), Wasserzeichen im leeren Editor (letterpress-*)
  const media = join(here, "media");
  cpSync(join(media, "code-icon.svg"), join(target, "src", "vs", "workbench", "browser", "media", "code-icon.svg"));
  const editorMedia = join(target, "src", "vs", "workbench", "browser", "parts", "editor", "media");
  for (const [from, to] of [["dark", "dark"], ["dark", "hcDark"], ["light", "light"], ["light", "hcLight"]]) cpSync(join(media, `letterpress-${from}.svg`), join(editorMedia, `letterpress-${to}.svg`));
  // Oberflächenschrift Schibsted Grotesk (OFL, media/fonts), liegt neben style.css und kommt über @font-face hinein
  const wbMedia = join(target, "src", "vs", "workbench", "browser", "media");
  for (const f of ["schibsted-grotesk-latin-wght-normal.woff2", "schibsted-grotesk-latin-ext-wght-normal.woff2"]) cpSync(join(media, "fonts", f), join(wbMedia, f));
  const FACE = '/* Lenzo: Oberflächenschrift */\n@font-face { font-family: "Schibsted Grotesk"; font-weight: 400 900; font-display: block; src: url("./schibsted-grotesk-latin-wght-normal.woff2") format("woff2"); unicode-range: U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD; }\n@font-face { font-family: "Schibsted Grotesk"; font-weight: 400 900; font-display: block; src: url("./schibsted-grotesk-latin-ext-wght-normal.woff2") format("woff2"); unicode-range: U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF; }\n';
  const stylePath = join(wbMedia, "style.css");
  let style = readFileSync(stylePath, "utf8");
  if (!style.includes("Lenzo: Oberflächenschrift")) {
    style = style
      .replace(".monaco-workbench.mac { font-family: -apple-system,", ".monaco-workbench.mac { font-family: \"Schibsted Grotesk\", -apple-system,")
      .replace(".monaco-workbench.windows { font-family: \"Segoe WPC\",", ".monaco-workbench.windows { font-family: \"Schibsted Grotesk\", \"Segoe WPC\",")
      .replace(".monaco-workbench.linux { font-family: system-ui,", ".monaco-workbench.linux { font-family: \"Schibsted Grotesk\", system-ui,");
    if ((style.match(/"Schibsted Grotesk"/g) ?? []).length !== 3) throw new Error("Patch passt nicht mehr: style.css (Schriften)");
    writeFileSync(stylePath, FACE + style);
  }
  // Texte, die Code-OSS fest im Quellcode hat. Läuft auch ein zweites Mal durch (dann ist schon ersetzt).
  const patches = [
    ["src/vs/workbench/contrib/welcomeGettingStarted/browser/gettingStarted.ts", '"Editing evolved"', '"The AI IDE that asks before it acts"'],
    ["src/vs/workbench/contrib/welcomeGettingStarted/common/gettingStartedContent.ts", "VS Code", "Lenzo IDE"],
    ["build/win32/code.iss", "OutputBaseFilename=VSCodeSetup", "OutputBaseFilename=LenzoIDESetup"],
    // Das Tunnel-Programm (Rust, cli/) bauen wir nicht mit, das .deb soll trotzdem entstehen.
    ["build/linux/dependencies-generator.ts", "\tfiles.push(path.join(buildDir, 'bin', product.tunnelApplicationName));",
      "\tif (spawnSync('test', ['-e', path.join(buildDir, 'bin', product.tunnelApplicationName)]).status === 0) { files.push(path.join(buildDir, 'bin', product.tunnelApplicationName)); }"],
    // Ohne Tunnel weicht die berechnete Liste von Microsofts fester Liste ab: Warnung statt Abbruch, die berechnete gilt.
    ["build/linux/dependencies-generator.ts", "const FAIL_BUILD_FOR_NEW_DEPENDENCIES: boolean = true;", "const FAIL_BUILD_FOR_NEW_DEPENDENCIES: boolean = false;"],
    // Der Bundler kennt .ttf als Datei, aber nicht .woff2 (für die Oberflächenschrift)
    ["build/next/index.ts", "\t\t\t\t'.ttf': 'file',\n\t\t\t\t'.svg': 'file',", "\t\t\t\t'.ttf': 'file',\n\t\t\t\t'.woff2': 'file',\n\t\t\t\t'.svg': 'file',"],
  ];
  for (const [file, from, to] of patches) {
    const p = join(target, file);
    const s = readFileSync(p, "utf8");
    if (s.includes(from)) writeFileSync(p, s.replaceAll(from, to));
    else if (!s.includes(to)) throw new Error(`Patch passt nicht mehr: ${file} (${from})`);
  }
  // Standardwerte im Quellcode (gelten auch im eingeschränkten Modus, wenn die Lenzo-Erweiterung aus ist):
  // KI von Copilot aus, kein «copilot»-Befehl, Telemetrie aus, kein Onboarding, Lenzo-Symbole (defaults.mjs).
  // «VS Code» in den Texten der Oberfläche durch «Lenzo IDE» ersetzen (brand.mjs).
  // GitHub-Anmeldung über die GitHub-App von Lenzo statt über die von Microsoft (github-auth.mjs).
  const run = (script, ...args) => execFileSync(process.execPath, [join(here, script), target, ...args], { stdio: "inherit" });
  run("defaults.mjs");
  run("brand.mjs", readJson(productPath).nameShort);
  run("github-auth.mjs");
  console.log("Lenzo-Branding gesetzt in", target);
} else if (cmd === "bundle") {
  const ext = join(repo, "ide", "extension");
  const dest = join(target, "extensions", "lenzo");
  if (!existsSync(join(ext, "out", "extension.js"))) throw new Error("Erweiterung nicht gebaut: cd ide/extension && npm run build");
  rmSync(dest, { recursive: true, force: true });
  for (const f of ["package.json", "package.nls.json", "package.nls.de.json", "out", "media"]) cpSync(join(ext, f), join(dest, f), { recursive: true });
  // Nur in der Lenzo IDE: die eingebaute KI von Code-OSS (Copilot) ist aus, der Lenzo-Agent übernimmt.
  // Nicht in ide/extension/package.json, sonst schaltet die Erweiterung in Cursor & Co. deren KI ab.
  const pkg = readJson(join(dest, "package.json"));
  pkg.contributes.configurationDefaults = {
    "chat.disableAIFeatures": true,
    // Aussehen der Lenzo IDE: eigene Themes (hell/dunkel folgt dem System), eigene Symbole, ruhigere Aufteilung.
    // Alles nur Voreinstellungen: wer etwas anderes wählt, behält es.
    "workbench.colorTheme": "Lenzo Nacht",
    "window.autoDetectColorScheme": true,
    "workbench.preferredLightColorTheme": "Lenzo Tinte",
    "workbench.preferredDarkColorTheme": "Lenzo Nacht",
    "workbench.productIconTheme": "lenzo-icons",
    "workbench.startupEditor": "none",
    "workbench.layoutControl.enabled": false,
    "workbench.tips.enabled": false,
    "editor.minimap.enabled": false,
    "editor.renderLineHighlight": "gutter",
    "editor.cursorBlinking": "smooth",
    "editor.padding.top": 8,
    "editor.scrollbar.verticalScrollbarSize": 10,
    "breadcrumbs.enabled": false,
  };
  writeJson(join(dest, "package.json"), pkg);
  console.log("Lenzo-Erweiterung eingebaut in", dest);
} else {
  throw new Error("Befehl: brand <vscode-ordner> | bundle <app-ordner>");
}
