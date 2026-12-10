// Lenzo als eine einzige Datei für die Installation über die Website: alle Pakete (Ink, React) sind drin,
// es braucht nur Node 20. Landet in web/public/lenzo.mjs und ist damit unter lenzo.fun/lenzo.mjs erreichbar;
// web/public/install.sh lädt sie von dort. Nach jeder Änderung am Harness neu ausführen: npm run release
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, "..", "..", "web", "public", "lenzo.mjs");
const pkg = JSON.parse(readFileSync(path.join(here, "..", "package.json"), "utf8"));

// Die Oberfläche von «lenzo web» zuerst bauen; sie kommt als Text ins Bündel (src/web/server.ts)
const ui = await build({
  entryPoints: [path.join(here, "..", "src", "web", "ui", "main.tsx")],
  bundle: true, minify: true, write: false, outdir: "ui", format: "iife", jsx: "automatic", target: "es2022",
  define: { "process.env.NODE_ENV": '"production"' }, legalComments: "none",
});
const asset = (ext) => ui.outputFiles.find((f) => f.path.endsWith(ext))?.text ?? "";

await build({
  entryPoints: [path.join(here, "..", "src", "cli.tsx")],
  outfile: out,
  bundle: true,
  minify: true,
  platform: "node",
  format: "esm",
  target: "node20",
  legalComments: "eof",
  define: { "process.env.NODE_ENV": '"production"', LENZO_VERSION: JSON.stringify(pkg.version), LENZO_WEB_JS: JSON.stringify(asset(".js")), LENZO_WEB_CSS: JSON.stringify(asset(".css")) },
  // Ink lädt react-devtools-core nur mit DEV=true; im Bündel reicht ein leeres Modul
  plugins: [{
    name: "ohne-devtools",
    setup(b) {
      b.onResolve({ filter: /^react-devtools-core$/ }, () => ({ path: "devtools", namespace: "leer" }));
      b.onLoad({ filter: /.*/, namespace: "leer" }, () => ({ contents: "export default {}" }));
    },
  }],
  // Einige Pakete benutzen require(); in ESM gibt es das nur über createRequire
  banner: { js: "#!/usr/bin/env node\nimport { createRequire as __lenzoRequire } from 'node:module'; const require = __lenzoRequire(import.meta.url);" },
});

const sha = createHash("sha256").update(readFileSync(out)).digest("hex");
writeFileSync(`${out}.sha256`, `${sha}  lenzo.mjs\n`);
console.log(`${path.relative(process.cwd(), out)} (${pkg.version}, sha256 ${sha.slice(0, 12)})`);
