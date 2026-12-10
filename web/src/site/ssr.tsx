// Nur für den Build: rendert die Startseite zu HTML (scripts/prerender.mjs).
import { renderToString } from "react-dom/server";
import { COPY, type Lang } from "./copy";
import { Site } from "./Site";

export function render(lang: Lang) {
  return renderToString(<Site lang={lang} />);
}

/** Titel und Beschreibung für den <head>, damit sie nur in copy.ts stehen */
export const META: Record<Lang, { title: string; description: string }> = {
  en: { title: COPY.en.meta.title, description: COPY.en.meta.description },
  de: { title: COPY.de.meta.title, description: COPY.de.meta.description },
  zh: { title: COPY.zh.meta.title, description: COPY.zh.meta.description },
};

const SITE = "https://lenzo.fun";
const REPO = "https://github.com/IlianBurri/Lenzo-upgrade-agent";
const IN_LANG: Record<Lang, string> = { en: "en", de: "de", zh: "zh-Hans" };

/**
 * Strukturierte Daten für Suchmaschinen und KI-Suchen (JSON-LD): die Website, die Software und die häufigen Fragen.
 * Alles kommt aus copy.ts und steht genauso sichtbar auf der Seite, damit Suchmaschinen es nicht als versteckt werten.
 */
export function jsonLd(lang: Lang, url: string) {
  const c = COPY[lang];
  return [
    { "@context": "https://schema.org", "@type": "WebSite", name: "Lenzo", url: `${SITE}/`, inLanguage: ["en", "de", "zh-Hans"] },
    {
      "@context": "https://schema.org", "@type": "SoftwareApplication", name: "Lenzo", url,
      description: c.meta.description, keywords: c.meta.keywords, inLanguage: IN_LANG[lang],
      applicationCategory: "DeveloperApplication", operatingSystem: "Windows, Linux, macOS",
      isAccessibleForFree: true, license: "https://www.apache.org/licenses/LICENSE-2.0",
      downloadUrl: `${REPO}/releases/latest`, sameAs: [REPO], image: `${SITE}/og.png`,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    },
    {
      "@context": "https://schema.org", "@type": "FAQPage", inLanguage: IN_LANG[lang],
      mainEntity: c.faq.items.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
  ];
}

export const KEYWORDS: Record<Lang, string> = { en: COPY.en.meta.keywords, de: COPY.de.meta.keywords, zh: COPY.zh.meta.keywords };
