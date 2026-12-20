import { t as tr, locale } from "./i18n";
// Token eines Auftrags aus Claude Code: «result.usage» gilt für die eine Runde (geprüft mit Claude Code 2.1, «modelUsage» zählt dagegen
// seit dem Start des Prozesses). Neu = voll gezählte Eingabe, Cache = günstig wiederverwendet, raus = Antwort des Modells.
export interface Tokens { fresh: number; cached: number; out: number }

export const NO_TOKENS: Tokens = { fresh: 0, cached: 0, out: 0 };

const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);

export function turnTokens(usage: unknown): Tokens {
  const u = (usage && typeof usage === "object" ? usage : {}) as Record<string, unknown>;
  return { fresh: n(u.input_tokens) + n(u.cache_creation_input_tokens), cached: n(u.cache_read_input_tokens), out: n(u.output_tokens) };
}

export const addTokens = (a: Tokens, b: Tokens): Tokens => ({ fresh: a.fresh + b.fresh, cached: a.cached + b.cached, out: a.out + b.out });

/** 1234 → «1234», 45 600 → «45,6k», 2 300 000 → «2,3 Mio.» */
export function shortCount(v: number): string {
  if (v < 10_000) return Math.round(v).toLocaleString(locale());
  if (v < 1_000_000) return `${(v / 1000).toFixed(v < 100_000 ? 1 : 0).replace(".", ",").replace(/,0$/, "")}k`;
  return `${(v / 1_000_000).toFixed(1).replace(".", ",").replace(/,0$/, "")} Mio.`;
}

export function formatTokens(t: Tokens): string {
  const parts = [tr("{n} neu", { n: shortCount(t.fresh) })];
  if (t.cached) parts.push(tr("{n} aus dem Cache", { n: shortCount(t.cached) }));
  parts.push(tr("{n} raus", { n: shortCount(t.out) }));
  return parts.join(" · ");
}
