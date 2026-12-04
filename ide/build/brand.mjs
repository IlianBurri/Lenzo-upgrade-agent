// «VS Code» in den Texten der Oberfläche durch den Produktnamen ersetzen, wie es VSCodium macht.
// Nur in übersetzbaren Texten (localize/localize2, auch wenn der Text erst in der nächsten Zeile steht),
// nicht in Code, Links, Kommentaren oder Tests. Läuft mehrfach ohne Schaden (idempotent).
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const [root, name] = process.argv.slice(2);
const dirs = ["src/vs/workbench", "src/vs/platform", "src/vs/code", "src/vs/editor"].map((d) => join(root, d));
// Eigene Texte statt VS-Code-Werbesätzen setzt prepare.mjs selbst (z. B. «Editing evolved»)
const own = [];

let files = 0, hits = 0;
function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) { if (entry !== "test" && entry !== "node_modules") walk(p); continue; }
    if (!p.endsWith(".ts") || p.endsWith(".test.ts")) continue;
    const text = readFileSync(p, "utf8");
    if (!text.includes("VS Code") && !own.some(([a]) => text.includes(a))) continue;
    const lines = text.split("\n");
    let changed = false;
    for (let i = 0; i < lines.length; i++) {
      const inLocalize = /\blocalize2?\(/.test(lines[i]) || (i > 0 && /\blocalize2?\(\s*(\{[^}]*\}|['"][^'"]*['"])\s*,\s*$/.test(lines[i - 1]));
      if (!inLocalize) continue;
      let line = lines[i];
      // Nur innerhalb von Zeichenketten ersetzen
      line = line.replace(/(["'`])((?:\\.|(?!\1).)*)\1/g, (m, q, body) => body.includes("VS Code") ? `${q}${body.replaceAll("VS Code", name)}${q}` : m);
      for (const [a, b] of own) line = line.replace(a, b);
      if (line !== lines[i]) { hits++; lines[i] = line; changed = true; }
    }
    if (changed) { writeFileSync(p, lines.join("\n")); files++; }
  }
}
for (const d of dirs) walk(d);
console.log(`Produktname eingesetzt: ${hits} Texte in ${files} Dateien`);
