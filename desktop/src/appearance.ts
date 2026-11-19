// Aussehen der App, frei einstellbar wie bei Hermes: fertige Stile oder jedes Detail einzeln.
// Farbwelt (Flächen und Text), Hell/Dunkel/System, Akzent (auch eigene Farbe), Schrift, Schriftgrösse, Ecken, Dichte,
// Glas, Breite der Seitenleiste, Bewegung. Wird als data-Attribute und CSS-Variablen auf <html> gesetzt.
import { WALLPAPERS, wallpaperUrl, type Wallpaper } from "./wallpapers";

export type Theme = "dunkel" | "hell" | "system";
export type Accent = "messing" | "petrol" | "violett" | "rose" | "gruen" | "blau" | "orange" | "systemblau" | "eigene";
export type FontSize = "klein" | "normal" | "gross";
export type Palette = "lenzo" | "apple" | "nord" | "mitternacht" | "graphit" | "wald" | "papier";
export type Font = "geist" | "apple" | "system" | "serif" | "mono";
export type Radius = "eckig" | "normal" | "rund";
export type Density = "kompakt" | "normal" | "luftig";
/** «liquid»: Liquid Glass wie bei Apple: schwebende, durchscheinende Flächen mit Lichtkante über einem Hintergrund aus Formen */
export type Glass = "flach" | "glas" | "liquid";
export type SidebarWidth = "schmal" | "normal" | "breit";
export type Motion = "an" | "reduziert";

export interface Appearance {
  theme: Theme; accent: Accent; fontSize: FontSize;
  palette: Palette; customAccent: string; font: Font; radius: Radius; density: Density; glass: Glass; sidebar: SidebarWidth; motion: Motion;
  /** Bild hinter dem Glas (nur bei «Glas» und «Liquid Glass») */
  wallpaper: Wallpaper;
}

// Standard wie bei Apple: Liquid Glass, hell, Systemschrift und Systemblau über dem Hintergrund «Bucht»
export const DEFAULT_APPEARANCE: Appearance = {
  theme: "hell", accent: "systemblau", fontSize: "normal",
  palette: "apple", customAccent: "#007aff", font: "apple", radius: "rund", density: "normal", glass: "liquid", sidebar: "normal", motion: "an", wallpaper: "bucht",
};

// Je Akzent eine Farbe für dunkle und eine dunklere für helle Flächen (Kontrast für Text)
export const ACCENTS: Record<Exclude<Accent, "eigene">, { label: string; dark: string; light: string }> = {
  messing: { label: "Messing", dark: "#d9a866", light: "#8a5a14" },
  petrol: { label: "Petrol", dark: "#7fc4c8", light: "#2f6f73" },
  violett: { label: "Violett", dark: "#a99bf0", light: "#5b47c9" },
  rose: { label: "Rosé", dark: "#e88fa3", light: "#b03a5b" },
  gruen: { label: "Grün", dark: "#7ed49b", light: "#1f7a45" },
  blau: { label: "Blau", dark: "#7fb1f0", light: "#2459b8" },
  orange: { label: "Orange", dark: "#f0a06a", light: "#b4511a" },
  systemblau: { label: "Systemblau", dark: "#0a84ff", light: "#007aff" },
};

type Surface = { bg: string; panel: string; raised: string; hover: string; line: string; text: string; muted: string };
/** Farbwelten: Flächen und Text für Dunkel und Hell */
export const PALETTES: Record<Palette, { label: string; dark: Surface; light: Surface }> = {
  lenzo: { label: "Lenzo",
    dark: { bg: "#0f1013", panel: "#15161a", raised: "#1c1e23", hover: "#23252b", line: "#26282f", text: "#e9e7e2", muted: "#8d909b" },
    light: { bg: "#f7f6f3", panel: "#ffffff", raised: "#f1efea", hover: "#e9e6df", line: "#e2dfd8", text: "#16171d", muted: "#62656f" } },
  apple: { label: "Apple",
    dark: { bg: "#161618", panel: "#1e1e20", raised: "#2c2c2e", hover: "#3a3a3c", line: "#38383a", text: "#f5f5f7", muted: "#98989d" },
    light: { bg: "#f5f5f7", panel: "#ffffff", raised: "#ececf0", hover: "#e5e5ea", line: "#d2d2d7", text: "#1d1d1f", muted: "#6e6e73" } },
  nord: { label: "Nord",
    dark: { bg: "#242933", panel: "#2b303b", raised: "#323846", hover: "#3a4150", line: "#3b4252", text: "#eceff4", muted: "#9aa3b5" },
    light: { bg: "#eceff4", panel: "#f5f7fa", raised: "#e5e9f0", hover: "#d8dee9", line: "#d8dee9", text: "#2e3440", muted: "#5e6779" } },
  mitternacht: { label: "Mitternacht",
    dark: { bg: "#0a0e1a", panel: "#0f1424", raised: "#161c30", hover: "#1d2440", line: "#1f2742", text: "#e6e9f5", muted: "#8a93b2" },
    light: { bg: "#f4f6fc", panel: "#ffffff", raised: "#eaeef8", hover: "#dfe5f4", line: "#d9e0f0", text: "#121a33", muted: "#58627f" } },
  graphit: { label: "Graphit",
    dark: { bg: "#111111", panel: "#171717", raised: "#1f1f1f", hover: "#272727", line: "#2a2a2a", text: "#ededed", muted: "#929292" },
    light: { bg: "#f6f6f6", panel: "#ffffff", raised: "#efefef", hover: "#e6e6e6", line: "#e0e0e0", text: "#141414", muted: "#666666" } },
  wald: { label: "Wald",
    dark: { bg: "#0e1310", panel: "#131a16", raised: "#1a231e", hover: "#212c26", line: "#24302a", text: "#e5ece7", muted: "#8b9c91" },
    light: { bg: "#f3f6f3", panel: "#ffffff", raised: "#e9efea", hover: "#dfe7e1", line: "#d9e2db", text: "#142019", muted: "#5b6b61" } },
  papier: { label: "Papier",
    dark: { bg: "#1a1814", panel: "#211e19", raised: "#29261f", hover: "#322e26", line: "#36322a", text: "#efe9dd", muted: "#a39a88" },
    light: { bg: "#f6f1e7", panel: "#fbf8f1", raised: "#efe8da", hover: "#e6dece", line: "#e2d9c7", text: "#2a241a", muted: "#776c5a" } },
};

export const THEMES: [Theme, string][] = [["dunkel", "Dunkel"], ["hell", "Hell"], ["system", "Wie das System"]];
export const FONT_SIZES: Record<FontSize, { label: string; px: number }> = {
  klein: { label: "Klein", px: 12 }, normal: { label: "Normal", px: 13 }, gross: { label: "Gross", px: 15 },
};
export const FONTS: Record<Font, { label: string; css: string }> = {
  geist: { label: "Geist", css: `"Geist Variable", system-ui, "Segoe UI", sans-serif` },
  apple: { label: "SF (Apple)", css: `-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro", "Segoe UI Variable", "Inter Variable", system-ui, sans-serif` },
  system: { label: "System", css: `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif` },
  serif: { label: "Serif", css: `"Iowan Old Style", "Palatino Linotype", Georgia, serif` },
  mono: { label: "Mono", css: `ui-monospace, "Geist Mono", "JetBrains Mono", Consolas, monospace` },
};
export const RADII: Record<Radius, { label: string; sm: number; lg: number }> = { eckig: { label: "Eckig", sm: 3, lg: 5 }, normal: { label: "Normal", sm: 8, lg: 12 }, rund: { label: "Rund", sm: 12, lg: 18 } };
export const DENSITIES: [Density, string][] = [["kompakt", "Kompakt"], ["normal", "Normal"], ["luftig", "Luftig"]];
export const GLASSES: [Glass, string][] = [["flach", "Flach"], ["glas", "Glas"], ["liquid", "Liquid Glass"]];
export const SIDEBARS: Record<SidebarWidth, { label: string; px: number }> = { schmal: { label: "Schmal", px: 210 }, normal: { label: "Normal", px: 240 }, breit: { label: "Breit", px: 290 } };
export const MOTIONS: [Motion, string][] = [["an", "Animationen an"], ["reduziert", "Reduziert"]];

/** Fertige Stile: setzen mehrere Einstellungen auf einmal, alles bleibt danach einzeln änderbar */
export const STYLES: { id: string; label: string; set: Partial<Appearance> }[] = [
  { id: "liquid", label: "Liquid Glass", set: { palette: "apple", accent: "systemblau", font: "apple", radius: "rund", glass: "liquid", density: "normal", wallpaper: "bucht" } },
  { id: "lenzo", label: "Lenzo", set: { palette: "lenzo", accent: "messing", font: "geist", radius: "normal", glass: "flach", density: "normal" } },
  { id: "nord", label: "Nord", set: { palette: "nord", accent: "petrol", font: "geist", radius: "normal", glass: "flach" } },
  { id: "mitternacht", label: "Mitternacht", set: { palette: "mitternacht", accent: "violett", font: "geist", radius: "rund", glass: "flach" } },
  { id: "graphit", label: "Graphit", set: { palette: "graphit", accent: "blau", font: "system", radius: "eckig", glass: "flach", density: "kompakt" } },
  { id: "wald", label: "Wald", set: { palette: "wald", accent: "gruen", font: "geist", radius: "normal", glass: "flach" } },
  { id: "papier", label: "Papier", set: { palette: "papier", accent: "orange", font: "serif", radius: "normal", glass: "flach", theme: "hell", density: "luftig" } },
  { id: "terminal", label: "Terminal", set: { palette: "graphit", accent: "gruen", font: "mono", radius: "eckig", glass: "flach", density: "kompakt", theme: "dunkel" } },
  { id: "bonbon", label: "Bonbon", set: { palette: "mitternacht", accent: "rose", font: "geist", radius: "rund", glass: "flach" } },
];

const KEY = "lenzo.appearance";
const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : fallback);
const HEX = /^#[0-9a-f]{6}$/i;

/** Unbekannte oder kaputte Werte fallen auf die Grundeinstellung zurück. */
export function normalize(raw: unknown): Appearance {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_APPEARANCE;
  return {
    theme: pick(r.theme, THEMES.map(([t]) => t), d.theme),
    accent: pick(r.accent, [...Object.keys(ACCENTS), "eigene"] as Accent[], d.accent),
    fontSize: pick(r.fontSize, Object.keys(FONT_SIZES) as FontSize[], d.fontSize),
    palette: pick(r.palette, Object.keys(PALETTES) as Palette[], d.palette),
    customAccent: typeof r.customAccent === "string" && HEX.test(r.customAccent) ? r.customAccent : d.customAccent,
    font: pick(r.font, Object.keys(FONTS) as Font[], d.font),
    radius: pick(r.radius, Object.keys(RADII) as Radius[], d.radius),
    density: pick(r.density, DENSITIES.map(([x]) => x), d.density),
    glass: pick(r.glass, GLASSES.map(([x]) => x), d.glass),
    sidebar: pick(r.sidebar, Object.keys(SIDEBARS) as SidebarWidth[], d.sidebar),
    motion: pick(r.motion, MOTIONS.map(([x]) => x), d.motion),
    wallpaper: pick(r.wallpaper, WALLPAPERS.map(([x]) => x), d.wallpaper),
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

/** Eigene Akzentfarbe auf hellen Flächen abdunkeln, damit Text darauf lesbar bleibt */
function darken(hex: string, f = 0.55): string {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((x) => Math.round(x * f).toString(16).padStart(2, "0"));
  return `#${c.join("")}`;
}

/** Weiss oder fast schwarz, je nach Helligkeit der Farbe (relative Luminanz nach WCAG) */
export function inkFor(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const lin = (c: number) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const l = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return l > 0.36 ? "#0f1013" : "#ffffff";
}

export function accentColor(a: Appearance, resolved: "dark" | "light"): string {
  if (a.accent === "eigene") return resolved === "light" ? darken(a.customAccent) : a.customAccent;
  return ACCENTS[a.accent][resolved];
}

/** Die Variablen, die das Aussehen bestimmen. */
export function appearanceVars(a: Appearance, resolved: "dark" | "light"): Record<string, string> {
  const color = accentColor(a, resolved);
  const s = PALETTES[a.palette][resolved];
  const r = RADII[a.radius];
  const vars: Record<string, string> = {
    "--accent": color,
    // Schrift auf dem Akzent: weiss auf dunklen Farben (z. B. Systemblau), dunkel auf hellen
    "--accent-ink": inkFor(color),
    "--accent-soft": `color-mix(in srgb, ${color} 15%, transparent)`,
    "--font-size": `${FONT_SIZES[a.fontSize].px}px`,
    "--font": FONTS[a.font].css,
    "--radius": `${r.sm}px`, "--radius-lg": `${r.lg}px`,
    "--sidebar-w": `${SIDEBARS[a.sidebar].px}px`,
    "--bg": s.bg, "--panel": s.panel, "--raised": s.raised, "--hover": s.hover, "--line": s.line, "--text": s.text, "--muted": s.muted,
  };
  // Liquid Glass: Flächen, Linien und Hover bestimmt das CSS (durchscheinend); ohne Bild eine Grundfläche wie ein macOS-Fenster
  if (a.glass === "liquid") {
    delete vars["--raised"]; delete vars["--hover"]; delete vars["--line"];
    if (a.wallpaper === "keiner") vars["--bg"] = resolved === "light" ? "#e6e6eb" : "#0c0c0e";
  }
  return vars;
}

/** Liquid Glass ohne Hintergrundbild: durch das Fenster hindurchsehen */
export const seeThrough = (a: Appearance) => a.glass === "liquid" && a.wallpaper === "keiner";

export function applyAppearance(a: Appearance, prefersDark = matchMedia("(prefers-color-scheme: dark)").matches): "dark" | "light" {
  const resolved = resolveTheme(a.theme, prefersDark);
  const el = document.documentElement;
  el.dataset.theme = resolved;
  el.dataset.density = a.density;
  el.dataset.glass = a.glass;
  el.dataset.motion = a.motion;
  // Mit Hintergrundbild wird das Projektfenster selbst zur Glasscheibe, damit Text lesbar bleibt
  el.dataset.wallpaper = a.glass !== "flach" && wallpaperUrl(a.wallpaper) ? "on" : "off";
  // Liquid Glass ohne Bild: das Fenster wird durchsichtig, dahinter liegen Desktop und andere Apps (Acryl in App.tsx)
  el.dataset.see = seeThrough(a) ? "on" : "off";
  const vars = appearanceVars(a, resolved);
  // Werte, die diesmal fehlen (z. B. bei Liquid Glass), entfernen, damit das CSS greift
  for (const k of ["--raised", "--hover", "--line"]) if (!(k in vars)) el.style.removeProperty(k);
  for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, v);
  return resolved;
}
