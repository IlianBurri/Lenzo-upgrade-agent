// Agenten als Teamkollegen: dein Profil, Namensvorschläge, Arbeitsweise und das, was der Agent zu Beginn über dich erfährt.
import type { AgentProfile, Prefs } from "./agentProfiles";
import { DEFAULT_PERMS, type Perms } from "./permissions";
import { t } from "./i18n";

export interface UserProfile { name: string; about: string }

const USER_KEY = "lenzo.user";
const ONBOARDED_KEY = "lenzo.onboarded";

export function loadUser(storage: Pick<Storage, "getItem"> = localStorage): UserProfile {
  try {
    const u = JSON.parse(storage.getItem(USER_KEY) ?? "{}");
    return { name: typeof u.name === "string" ? u.name.slice(0, 60) : "", about: typeof u.about === "string" ? u.about.slice(0, 500) : "" };
  } catch { return { name: "", about: "" }; }
}
export const saveUser = (u: UserProfile, storage: Pick<Storage, "setItem"> = localStorage) => storage.setItem(USER_KEY, JSON.stringify(u));
export const isOnboarded = (storage: Pick<Storage, "getItem"> = localStorage) => storage.getItem(ONBOARDED_KEY) === "1";
export const setOnboarded = (storage: Pick<Storage, "setItem"> = localStorage) => storage.setItem(ONBOARDED_KEY, "1");

export const DEFAULT_PREFS: Prefs = { tone: "locker", length: "normal", language: "de", autonomy: "ausgewogen", about: "" };

export const TONES: [Prefs["tone"], string][] = [["locker", "Locker"], ["sachlich", "Sachlich"], ["herzlich", "Herzlich"]];
export const LENGTHS: [Prefs["length"], string][] = [["kurz", "Kurz"], ["normal", "Normal"], ["ausfuehrlich", "Ausführlich"]];
export const LANGUAGES: [Prefs["language"], string][] = [["de", "Deutsch"], ["en", "English"]];
export const AUTONOMY: [Prefs["autonomy"], string, string][] = [
  ["fragt", t("Fragt oft nach"), t("Holt sich vor jedem Schritt dein OK.")],
  ["ausgewogen", t("Ausgewogen"), t("Arbeitet selbst, fragt bei Befehlen.")],
  ["selbststaendig", t("Selbstständig"), t("Arbeitet durch, wichtige Schritte fragen trotzdem.")],
];

/** Arbeitsweise → Startwerte für die Rechte. Das Web bleibt, wie es die Rolle vorsieht. */
export function permsForAutonomy(autonomy: Prefs["autonomy"], base: Perms = DEFAULT_PERMS): Perms {
  if (autonomy === "fragt") return { dateien: "fragen", befehle: "fragen", web: base.web === "aus" ? "aus" : "fragen", apps: "fragen" };
  if (autonomy === "selbststaendig") return { ...base, dateien: base.dateien === "aus" ? "aus" : "frei", befehle: base.befehle === "aus" ? "aus" : "frei" };
  return base;
}

const NAMES = ["Mila", "Noah", "Lio", "Ava", "Juna", "Elio", "Nora", "Finn", "Lia", "Mats", "Zoe", "Levin", "Ida", "Nico", "Lena", "Jonas"];

/** Freundliche Vornamen, die es im Team noch nicht gibt */
export function suggestNames(taken: string[], seed = Date.now(), count = 4): string[] {
  const free = NAMES.filter((n) => !taken.includes(n));
  // Ab einer Stelle, die vom Zufallswert abhängt, der Reihe nach: jede Stelle kommt genau einmal dran
  const start = Math.abs(Math.floor(seed)) % Math.max(free.length, 1);
  return Array.from({ length: Math.min(count, free.length) }, (_, i) => free[(start + i) % free.length]);
}

const TONE_TEXT: Record<Prefs["tone"], string> = { locker: "locker und direkt, per Du", sachlich: "sachlich und knapp, per Du", herzlich: "freundlich und ermutigend, per Du" };
const LENGTH_TEXT: Record<Prefs["length"], string> = { kurz: "kurz, das Wichtigste zuerst", normal: "so lang wie nötig", ausfuehrlich: "ausführlich, mit Begründungen" };
const AUTONOMY_TEXT: Record<Prefs["autonomy"], string> = {
  fragt: "Bevor du etwas änderst, sagst du kurz, was du vorhast, und wartest auf mein OK.",
  ausgewogen: "Kleine Schritte machst du selbst, bei grösseren Entscheidungen fragst du.",
  selbststaendig: "Arbeite selbstständig durch und melde dich mit dem Ergebnis. Frag nur, wenn du wirklich festsitzt.",
};

/** Was der Agent mit dem ersten Auftrag einer Sitzung erfährt: wer er ist, wer du bist, wie ihr arbeitet */
export function teammateBrief(p: Pick<AgentProfile, "name" | "title" | "role" | "prefs">, user: UserProfile): string {
  const lines: string[] = [];
  const who = p.title ? `${p.name}, ${p.title} im Team` : p.name;
  lines.push(`Du bist ${who}.${p.role ? ` ${p.role}` : ""}`);
  if (user.name) lines.push(`Ich heisse ${user.name}.${user.about ? ` ${user.about}` : ""}`);
  const pr = p.prefs;
  if (pr) {
    lines.push(`Antworte ${pr.language === "en" ? "auf Englisch" : "auf Deutsch"}, ${TONE_TEXT[pr.tone]}, ${LENGTH_TEXT[pr.length]}.`);
    lines.push(AUTONOMY_TEXT[pr.autonomy]);
    if (pr.about.trim()) lines.push(`Das sollst du wissen: ${pr.about.trim()}`);
  }
  return lines.join("\n");
}

/** Begrüssung im leeren Chat, ohne den Agenten aufzurufen (kostet nichts) */
export function greeting(p: Pick<AgentProfile, "name" | "title" | "prefs">, user: UserProfile): string {
  const hi = p.prefs?.language === "en" ? `Hi${user.name ? ` ${user.name}` : ""}! I'm ${p.name}` : `Hallo${user.name ? ` ${user.name}` : ""}! Ich bin ${p.name}`;
  const role = p.title ? (p.prefs?.language === "en" ? `, your ${p.title}` : `, dein Teamkollege für ${p.title}`) : "";
  return `${hi}${role}. ${p.prefs?.language === "en" ? "What are we working on?" : "Woran arbeiten wir?"}`;
}
