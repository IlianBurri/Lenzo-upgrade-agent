// Macht aus einem Code-OSS-Checkout die Lenzo IDE.
//   node ide/build/prepare.mjs brand <vscode-ordner>   vor dem Build: Name, IDs, Open VSX, Symbole
//   node ide/build/prepare.mjs bundle <app-ordner>     nach dem Build: Lenzo-Erweiterung einbauen (<app-ordner> = .../resources/app)
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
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
  ];
  for (const [file, from, to] of patches) {
    const p = join(target, file);
    const s = readFileSync(p, "utf8");
    if (s.includes(from)) writeFileSync(p, s.replaceAll(from, to));
    else if (!s.includes(to)) throw new Error(`Patch passt nicht mehr: ${file} (${from})`);
  }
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
  pkg.contributes.configurationDefaults = { "chat.disableAIFeatures": true };
  writeJson(join(dest, "package.json"), pkg);
  console.log("Lenzo-Erweiterung eingebaut in", dest);
} else {
  throw new Error("Befehl: brand <vscode-ordner> | bundle <app-ordner>");
}
