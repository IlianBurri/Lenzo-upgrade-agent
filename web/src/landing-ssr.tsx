// Nur für den Build: rendert die Startseite zu HTML (scripts/prerender.mjs).
import { renderToString } from "react-dom/server";
import { addDict, setLang } from "./i18n";
import { landingEn } from "./locales/landing-en";
import { Landing } from "./Landing";

addDict("en", landingEn);

export function render(lang: "de" | "en") {
  setLang(lang);
  return renderToString(<Landing />);
}
