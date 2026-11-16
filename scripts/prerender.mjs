// Rendert die Startseite beim Build zu fertigem HTML (Deutsch und Englisch), legt das CSS inline und lädt die Hero-Schriften vor.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "vite";

const DIST = "web/dist";
const SSR_OUT = path.resolve("node_modules/.cache/lenzo-ssr");

await build({ configFile: "web/vite.config.ts", logLevel: "warn", build: { ssr: "src/landing-ssr.tsx", outDir: SSR_OUT, emptyOutDir: true } });
const { render } = await import(pathToFileURL(path.join(SSR_OUT, "landing-ssr.js")).href);

let template = readFileSync(`${DIST}/index.html`, "utf8");

// Kritisches CSS: Die Startseite hat nur ein Stylesheet, also kommt es ganz ins HTML (spart eine blockierende Anfrage)
let css = "";
template = template.replace(/<link rel="stylesheet"[^>]*href="(\/assets\/[^"]+\.css)"[^>]*>\s*/g, (_, href) => { css += readFileSync(`${DIST}${href}`, "utf8"); return ""; });
if (!css) throw new Error("Stylesheet der Startseite nicht gefunden");

// Schriften des ersten Bildes vorladen, sonst springt die Headline
const font = (pattern) => {
  const match = css.match(pattern);
  if (!match) throw new Error(`Schrift nicht gefunden: ${pattern}`);
  return `<link rel="preload" as="font" type="font/woff2" crossorigin href="${match[0]}">`;
};
const preload = [font(/\/assets\/geist-latin-wght-normal-[^)"']+\.woff2/), font(/\/assets\/instrument-serif-latin-400-italic-[^)"']+\.woff2/)].join("\n    ");

const META = {
  de: { title: "Lenzo: Planen wie ein AI-Engineer, Projekte managen", description: "Entscheide Problem, Stack, Hosting und Budget mit Begründung, dein eigener Agent baut danach. Lenzo hält deine Repos aktuell: Library-Upgrades, Aufträge und Zeitpläne als Pull Request." },
  en: { title: "Lenzo: plan like an AI engineer, manage your projects", description: "Decide problem, stack, hosting and budget with reasons, and your own agent builds from that. Lenzo keeps your repos current: library upgrades, tasks and schedules as pull requests." },
};

for (const lang of ["de", "en"]) {
  const { title, description } = META[lang];
  const url = `https://lenzo-ai.vercel.app${lang === "en" ? "/en" : "/"}`;
  const head = `${preload}
    <style>${css}</style>
    <meta name="description" content="${description}" />
    <link rel="canonical" href="${url}" />
    <link rel="alternate" hreflang="de" href="https://lenzo-ai.vercel.app/" />
    <link rel="alternate" hreflang="en" href="https://lenzo-ai.vercel.app/en" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:type" content="website" />
    <meta property="og:image" content="https://lenzo-ai.vercel.app/og.png" />
    <meta name="twitter:card" content="summary_large_image" />
    <noscript><style>[data-reveal]{opacity:1!important;transform:none!important;filter:none!important}</style></noscript>
  </head>`;
  const page = template
    .replace('<html lang="de">', `<html lang="${lang}">`)
    .replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`)
    .replace("</head>", head)
    .replace('<div id="root"></div>', `<div id="root">${render(lang)}</div>`);
  const file = lang === "de" ? `${DIST}/index.html` : `${DIST}/en/index.html`;
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, page);
  console.log(`${file}: ${(page.length / 1024).toFixed(0)} KB`);
}
