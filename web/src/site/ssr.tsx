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
