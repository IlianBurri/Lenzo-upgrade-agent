// Rendert die Startseite beim Build zu fertigem HTML (Englisch unter /, Deutsch unter /de, Chinesisch unter /zh),
// legt das CSS inline und lädt die Schriften des ersten Bildes vor.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "vite";

const DIST = "web/dist";
const SSR_OUT = path.resolve("node_modules/.cache/lenzo-ssr");

await build({ configFile: "web/vite.config.ts", logLevel: "warn", build: { ssr: "src/site/ssr.tsx", outDir: SSR_OUT, emptyOutDir: true } });
const { render, META } = await import(pathToFileURL(path.join(SSR_OUT, "ssr.js")).href);

let template = readFileSync(`${DIST}/index.html`, "utf8");

// Kritisches CSS: Die Startseite hat nur ein Stylesheet, also kommt es ganz ins HTML (spart eine blockierende Anfrage)
let css = "";
template = template.replace(/<link rel="stylesheet"[^>]*href="(\/assets\/[^"]+\.css)"[^>]*>\s*/g, (_, href) => { css += readFileSync(`${DIST}${href}`, "utf8"); return ""; });
if (!css) throw new Error("Stylesheet der Startseite nicht gefunden");

// Schriften des ersten Bildes vorladen, sonst springt die Headline
const font = (pattern, required = true) => {
  const match = css.match(pattern);
  if (!match) {
    if (required) throw new Error(`Schrift nicht gefunden: ${pattern}`);
    return "";
  }
  return `<link rel="preload" as="font" type="font/woff2" crossorigin href="${match[0]}">`;
};
const preload = [
  font(/\/assets\/geist-latin-wght-normal-[^)"']+\.woff2/),
  font(/\/assets\/geist-mono-latin-wght-normal-[^)"']+\.woff2/, false),
].filter(Boolean).join("\n    ");

// Englisch liegt unter /, Deutsch unter /de, Chinesisch (vereinfacht) unter /zh
const LANGS = {
  en: { folder: "/", htmlLang: "en" },
  de: { folder: "/de", htmlLang: "de" },
  zh: { folder: "/zh", htmlLang: "zh-Hans" },
};

for (const [lang, { folder, htmlLang }] of Object.entries(LANGS)) {
  const { title, description } = META[lang];
  const url = `https://lenzo.fun${folder === "/" ? "" : folder}`;
  const head = `${preload}
    <style>${css}</style>
    <meta name="description" content="${description}" />
    <link rel="canonical" href="${url}" />
    <link rel="alternate" hreflang="en" href="https://lenzo.fun/" />
    <link rel="alternate" hreflang="de" href="https://lenzo.fun/de" />
    <link rel="alternate" hreflang="zh-Hans" href="https://lenzo.fun/zh" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:type" content="website" />
    <meta property="og:image" content="https://lenzo.fun/og.png" />
    <meta name="twitter:card" content="summary_large_image" />
  </head>`;
  const page = template
    .replace('<html lang="en">', `<html lang="${htmlLang}">`)
    .replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`)
    .replace("</head>", head)
    .replace('<div id="root"></div>', `<div id="root">${render(lang)}</div>`);
  const file = folder === "/" ? `${DIST}/index.html` : `${DIST}${folder}/index.html`;
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, page);
  console.log(`${file}: ${(page.length / 1024).toFixed(0)} KB`);
}
