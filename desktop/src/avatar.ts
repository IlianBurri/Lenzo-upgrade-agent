// Profilbild eines Agenten: ein freundlicher Roboterkopf in seiner Farbe (AgentAvatar.tsx), oder ein eigenes Bild.
// Das gewählte Symbol bestimmt mit, wie der Kopf aussieht.
// Ohne Auswahl wird es aus dem Namen erzeugt: gleicher Name ergibt immer dasselbe Bild. Kein Bilddienst, keine Datei.

export type AvatarIcon =
  | "manager" | "backend" | "frontend" | "research" | "testing" | "security" | "reviewer" | "devops" | "docs" | "marketing" | "writer" | "organizer" | "analyst" | "bot"
  | "brain" | "sparkles" | "zap" | "coffee" | "cat" | "leaf" | "star" | "palette" | "heart" | "music";

/** Was im Assistenten gewählt wurde. `image` ist ein kleines Bild als data:-URL (max. 128 px). */
export interface AvatarChoice { icon?: AvatarIcon; color?: string; image?: string }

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
  ["writer", /autor|writer|lektor/i],
  ["organizer", /organis|assistenz|termin/i],
  ["analyst", /analy|zahlen|finanz/i],
];

// Harmonische Farben, alle hell genug für ein dunkles Symbol darauf
export const AVATAR_COLORS = ["#d9a866", "#7fc4c8", "#a99bf0", "#e88fa3", "#8fd18f", "#f0b072", "#7fb1f0", "#c9b28f"];
export const AVATAR_ICONS: AvatarIcon[] = ["bot", "brain", "sparkles", "zap", "coffee", "cat", "leaf", "star", "palette", "heart", "music",
  "manager", "backend", "frontend", "research", "testing", "security", "reviewer", "devops", "docs", "marketing", "writer", "organizer", "analyst"];

export function avatarIcon(name: string): AvatarIcon {
  return KEYWORDS.find(([, re]) => re.test(name))?.[0] ?? "bot";
}

export function avatarColor(name: string): string {
  let h = 0;
  for (const ch of name.trim().toLowerCase()) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

/** Gewähltes Bild, sonst aus dem Namen. Unbekannte Werte fallen auf das Erzeugte zurück. */
export function resolveAvatar(name: string, choice?: AvatarChoice): { icon: AvatarIcon; color: string; image?: string } {
  const icon = choice?.icon && AVATAR_ICONS.includes(choice.icon) ? choice.icon : avatarIcon(name);
  const color = choice?.color && /^#[0-9a-f]{6}$/i.test(choice.color) ? choice.color : avatarColor(name);
  const image = choice?.image?.startsWith("data:image/") ? choice.image : undefined;
  return { icon, color, image };
}

/** Was der Roboterkopf gerade tut: ruhig (blinzelt ab und zu), arbeitet (schaut herum), wartet auf dich (nickt) */
export type AvatarMood = "ruhig" | "arbeitet" | "wartet";

/** Aus dem Wort der Seitenleiste (sideModel.markOf) */
export function moodOf(mark: string | null | undefined): AvatarMood {
  return mark === "frage" ? "wartet" : mark === "arbeitet" ? "arbeitet" : "ruhig";
}

/** Bauteile des Roboterkopfs: Form, Augen, Mund, oben. Gleiche Eingabe ergibt immer denselben Kopf. */
export interface Robot { shape: 0 | 1 | 2; eyes: 0 | 1 | 2 | 3; mouth: 0 | 1 | 2; top: 0 | 1 | 2; delay: number }

export function robotOf(seed: string): Robot {
  const key = seed.trim().toLowerCase();
  // Jedes Bauteil mit eigenem Hash, damit sich die Teile unabhängig voneinander ändern
  const pick = (part: string, n: number) => {
    let h = 2166136261;
    for (const ch of `${part}:${key}`) h = Math.imul(h ^ ch.codePointAt(0)!, 16777619);
    h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13;
    return (h >>> 0) % n;
  };
  return {
    shape: pick("form", 3) as Robot["shape"], eyes: pick("augen", 4) as Robot["eyes"], mouth: pick("mund", 3) as Robot["mouth"], top: pick("oben", 3) as Robot["top"],
    // Damit nicht alle im Takt blinzeln
    delay: pick("takt", 40) / 10,
  };
}
