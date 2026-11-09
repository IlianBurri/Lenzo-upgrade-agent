// Übersetzungen. Der deutsche Text ist der Schlüssel; fehlt eine Übersetzung,
// erscheint der deutsche Text. Platzhalter: t("{n} Läufe", { n: 3 }).
// Die ganze Oberfläche rendert neu, wenn sich die Sprache in den Einstellungen ändert.
export type Lang = "de" | "en" | "fr" | "it";
export const LANGUAGES: [Lang, string][] = [["de", "Deutsch"], ["en", "English"], ["fr", "Français"], ["it", "Italiano"]];

const DICTS: Record<Exclude<Lang, "de">, Record<string, string>> = { en: {}, fr: {}, it: {} };
/** Jeder Einstieg meldet die Texte an, die er braucht, damit die Startseite nicht das ganze Dashboard mitlädt */
export const addDict = (lang: Exclude<Lang, "de">, dict: Record<string, string>) => { Object.assign(DICTS[lang], dict); };
const LOCALES: Record<Lang, string> = { de: "de-CH", en: "en-GB", fr: "fr-CH", it: "it-CH" };

let current: Lang = "de";
export const setLang = (lang: Lang) => { current = lang; if (typeof document !== "undefined") document.documentElement.lang = lang; };
export const getLang = () => current;
/** Locale für Datums- und Zahlenformate */
export const locale = () => LOCALES[current];

export function t(key: string, vars?: Record<string, string | number>): string {
  const text = current === "de" ? key : DICTS[current][key] ?? key;
  return vars ? text.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? "")) : text;
}
