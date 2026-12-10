// Rendert die Startseite beim Build zu fertigem HTML (Englisch unter /, Deutsch unter /de, Chinesisch unter /zh),
// legt das CSS inline und lädt die Schriften des ersten Bildes vor.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "vite";

const DIST = "web/dist";
const SSR_OUT = path.resolve("node_modules/.cache/lenzo-ssr");

await build({ configFile: "web/vite.config.ts", logLevel: "warn", build: { ssr: "src/site/ssr.tsx", outDir: SSR_OUT, emptyOutDir: true } });
const { render, META, KEYWORDS, jsonLd } = await import(pathToFileURL(path.join(SSR_OUT, "ssr.js")).href);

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
  en: { folder: "/", htmlLang: "en", locale: "en_US" },
  de: { folder: "/de", htmlLang: "de", locale: "de_DE" },
  zh: { folder: "/zh", htmlLang: "zh-Hans", locale: "zh_CN" },
};

const esc = (t) => t.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
// JSON-LD steht in einem <script>: «<» wird maskiert, damit nie ein </script> darin vorkommen kann
const ld = (data) => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;

for (const [lang, { folder, htmlLang, locale }] of Object.entries(LANGS)) {
  const { title, description } = META[lang];
  const url = `https://lenzo.fun${folder === "/" ? "" : folder}`;
  const head = `${preload}
    <style>${css}</style>
    <meta name="description" content="${esc(description)}" />
    <meta name="keywords" content="${esc(KEYWORDS[lang])}" />
    <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />
    <meta name="google-site-verification" content="yc93PEIkJ1TDUIjqP_mujrxzHEmowtg4-0P16BkEYQw" />
    <link rel="canonical" href="${url}" />
    <link rel="alternate" hreflang="en" href="https://lenzo.fun/" />
    <link rel="alternate" hreflang="de" href="https://lenzo.fun/de" />
    <link rel="alternate" hreflang="zh-Hans" href="https://lenzo.fun/zh" />
    <link rel="alternate" hreflang="x-default" href="https://lenzo.fun/" />
    <meta property="og:site_name" content="Lenzo" />
    <meta property="og:title" content="${esc(title)}" />
    <meta property="og:description" content="${esc(description)}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:type" content="website" />
    <meta property="og:locale" content="${locale}" />
    ${Object.values(LANGS).filter((l) => l.locale !== locale).map((l) => `<meta property="og:locale:alternate" content="${l.locale}" />`).join("\n    ")}
    <meta property="og:image" content="https://lenzo.fun/og.png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(title)}" />
    <meta name="twitter:description" content="${esc(description)}" />
    <meta name="twitter:image" content="https://lenzo.fun/og.png" />
    ${jsonLd(lang, url).map(ld).join("\n    ")}
  </head>`;
  const page = template
    .replace('<html lang="en">', `<html lang="${htmlLang}">`)
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`)
    .replace("</head>", () => head)
    .replace('<div id="root"></div>', () => `<div id="root">${render(lang)}</div>`);
  const file = folder === "/" ? `${DIST}/index.html` : `${DIST}${folder}/index.html`;
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, page);
  console.log(`${file}: ${(page.length / 1024).toFixed(0)} KB`);
}
