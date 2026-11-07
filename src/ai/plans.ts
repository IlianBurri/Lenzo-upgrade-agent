// Pläne und Grenzen für die KI-Funktionen. Nur hier ändern, alles andere liest von hier.

export const PLANS = {
  free: { label: "Free", creditsPerMonth: 5 },
  pro: { label: "Pro", creditsPerMonth: 40 },
  max: { label: "Max", creditsPerMonth: 150 },
} as const;

export type Plan = keyof typeof PLANS;
export const DEFAULT_PLAN: Plan = "free";
export const isPlan = (v: unknown): v is Plan => typeof v === "string" && Object.hasOwn(PLANS, v);

export const AI_LIMITS = {
  /** Längster Text, den jemand an die KI schicken darf, damit niemand das Gratis-Kontingent leerzieht */
  maxInputChars: 2000,
  /** Anfragen pro Nutzer und Minute, unabhängig von den Credits */
  requestsPerMinute: 5,
  /** Höchstens so viele Tokens in der Antwort */
  maxOutputTokens: 1024,
  /** So lange darf ein Anbieter brauchen, bevor der nächste drankommt */
  timeoutMs: 20_000,
};

/** Erster Tag des nächsten Monats (UTC): dann gibt es wieder volle Credits */
export function nextResetAt(from: Date): Date {
  return new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 1));
}
