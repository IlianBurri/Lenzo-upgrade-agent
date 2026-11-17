// Profilbild eines Agenten, aus dem Namen erzeugt: ein Symbol passend zur Rolle und eine feste Farbe.
// Gleicher Name ergibt immer dasselbe Bild. Kein Bilddienst, keine Datei.

export type AvatarIcon = "manager" | "backend" | "frontend" | "research" | "testing" | "security" | "reviewer" | "devops" | "docs" | "marketing" | "bot";

const KEYWORDS: [AvatarIcon, RegExp][] = [
  ["manager", /manag|planer|lead|chef/i],
  ["backend", /backend|server|api|datenbank/i],
  ["frontend", /frontend|ui|design|oberfläche/i],
  ["research", /research|recherch|forsch/i],
  ["testing", /test|qa\b|qualität/i],
  ["security", /secur|sicherheit/i],
  ["reviewer", /review|prüf/i],
  ["devops", /devops|deploy|infra|ops/i],
  ["docs", /doku|docs|dokumentation|schreib/i],
  ["marketing", /marketing|text|social/i],
];

// Harmonische Farben, alle hell genug für ein dunkles Symbol darauf
const COLORS = ["#d9a866", "#7fc4c8", "#a99bf0", "#e88fa3", "#8fd18f", "#f0b072", "#7fb1f0", "#c9b28f"];

export function avatarIcon(name: string): AvatarIcon {
  return KEYWORDS.find(([, re]) => re.test(name))?.[0] ?? "bot";
}

export function avatarColor(name: string): string {
  let h = 0;
  for (const ch of name.trim().toLowerCase()) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return COLORS[h % COLORS.length];
}
