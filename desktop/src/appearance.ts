// Aussehen der App: Hell, Dunkel oder wie das System, Akzentfarbe und Schriftgrösse.
// Wird als data-theme und CSS-Variablen auf <html> gesetzt und im Speicher der App gemerkt.

export type Theme = "dunkel" | "hell" | "system";
export type Accent = "messing" | "petrol" | "violett" | "rose";
export type FontSize = "klein" | "normal" | "gross";
export interface Appearance { theme: Theme; accent: Accent; fontSize: FontSize }

export const DEFAULT_APPEARANCE: Appearance = { theme: "dunkel", accent: "messing", fontSize: "normal" };

// Je Akzent eine Farbe für dunkle und eine dunklere für helle Flächen (Kontrast für Text)
export const ACCENTS: Record<Accent, { label: string; dark: string; light: string }> = {
  messing: { label: "Messing", dark: "#d9a866", light: "#8a5a14" },
  petrol: { label: "Petrol", dark: "#7fc4c8", light: "#2f6f73" },
  violett: { label: "Violett", dark: "#a99bf0", light: "#5b47c9" },
  rose: { label: "Rosé", dark: "#e88fa3", light: "#b03a5b" },
};
export const THEMES: [Theme, string][] = [["dunkel", "Dunkel"], ["hell", "Hell"], ["system", "Wie das System"]];
export const FONT_SIZES: Record<FontSize, { label: string; px: number }> = {
  klein: { label: "Klein", px: 12 }, normal: { label: "Normal", px: 13 }, gross: { label: "Gross", px: 15 },
};

const KEY = "lenzo.appearance";

/** Unbekannte oder kaputte Werte fallen auf die Grundeinstellung zurück. */
export function normalize(raw: unknown): Appearance {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<keyof Appearance, unknown>>;
  return {
    theme: THEMES.some(([t]) => t === r.theme) ? (r.theme as Theme) : DEFAULT_APPEARANCE.theme,
    accent: typeof r.accent === "string" && r.accent in ACCENTS ? (r.accent as Accent) : DEFAULT_APPEARANCE.accent,
    fontSize: typeof r.fontSize === "string" && r.fontSize in FONT_SIZES ? (r.fontSize as FontSize) : DEFAULT_APPEARANCE.fontSize,
  };
}

export function loadAppearance(storage: Pick<Storage, "getItem"> = localStorage): Appearance {
  try { return normalize(JSON.parse(storage.getItem(KEY) ?? "null")); } catch { return { ...DEFAULT_APPEARANCE }; }
}

export function saveAppearance(a: Appearance, storage: Pick<Storage, "setItem"> = localStorage): void {
  storage.setItem(KEY, JSON.stringify(a));
}

export function resolveTheme(theme: Theme, prefersDark: boolean): "dark" | "light" {
  return theme === "system" ? (prefersDark ? "dark" : "light") : theme === "hell" ? "light" : "dark";
}

/** Die Variablen, die das Aussehen bestimmen. */
export function appearanceVars(a: Appearance, resolved: "dark" | "light"): Record<string, string> {
  const color = ACCENTS[a.accent][resolved];
  return {
    "--accent": color,
    "--accent-ink": resolved === "light" ? "#ffffff" : "#0f1013",
    "--accent-soft": `color-mix(in srgb, ${color} 15%, transparent)`,
    "--font-size": `${FONT_SIZES[a.fontSize].px}px`,
  };
}

export function applyAppearance(a: Appearance, prefersDark = matchMedia("(prefers-color-scheme: dark)").matches): "dark" | "light" {
  const resolved = resolveTheme(a.theme, prefersDark);
  const el = document.documentElement;
  el.dataset.theme = resolved;
  for (const [k, v] of Object.entries(appearanceVars(a, resolved))) el.style.setProperty(k, v);
  return resolved;
}
