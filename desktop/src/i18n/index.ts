// Sprache der Oberfläche: Deutsch (Quelle), English, 中文. Der deutsche Text ist zugleich der Schlüssel: t("Neue Sitzung")
// gibt in Englisch «New session» zurück, fehlt eine Übersetzung, bleibt der deutsche Text stehen. So lässt sich die App
// Schritt für Schritt übersetzen. Platzhalter: t("{n} offen", { n: 3 }). Ein Wechsel lädt die Ansicht neu.
import { EN } from "./en";
import { ZH } from "./zh";

export type Lang = "de" | "en" | "zh";
export const LANGS: [Lang, string][] = [["de", "Deutsch"], ["en", "English"], ["zh", "中文"]];
const DICT: Record<Lang, Record<string, string>> = { de: {}, en: EN, zh: ZH };
const KEY = "lenzo.lang";

/** Ohne Wahl: wer Lenzo schon nutzt, bleibt bei Deutsch; neu nach der Sprache des Systems */
export function detectLang(stored: string | null, used: boolean, system: string): Lang {
  if (stored === "de" || stored === "en" || stored === "zh") return stored;
  if (used) return "de";
  const s = system.toLowerCase();
  return s.startsWith("de") ? "de" : s.startsWith("zh") ? "zh" : "en";
}

function initial(): Lang {
  try {
    const used = Object.keys(localStorage).some((k) => k.startsWith("lenzo.") && k !== KEY);
    return detectLang(localStorage.getItem(KEY), used, navigator.language ?? "");
  } catch { return "de"; }
}

let lang: Lang = typeof localStorage === "undefined" ? "de" : initial();
if (typeof document !== "undefined") document.documentElement.lang = lang === "zh" ? "zh-CN" : lang;

export const getLang = () => lang;

/** Sprache wählen und die Ansicht neu laden */
export function setLang(l: Lang) {
  try { localStorage.setItem(KEY, l); } catch { /* egal */ }
  lang = l;
  if (typeof location !== "undefined") location.reload();
}

/** Für Tests: Sprache ohne Neuladen setzen */
export const useLangForTest = (l: Lang) => { lang = l; };

export function t(de: string, vars?: Record<string, string | number>): string {
  let s = DICT[lang][de] ?? de;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

/** Zahl im Format der Sprache */
export const num = (n: number) => n.toLocaleString(locale());

/** Locale für Datum und Zahl, passend zur Sprache */
export const locale = () => (lang === "de" ? "de-CH" : lang === "zh" ? "zh-CN" : "en-US");

/** Tastenkürzel in der Sprache: «Strg K» → «Ctrl K» */
export const keyLabel = (k: string) => k.replace("Strg", t("Strg")).replace("Umschalt", t("Umschalt"));
