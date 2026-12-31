// «Wer macht weiter?»: welche Agenten es auf diesem Rechner gibt und was vom Abo übrig ist. Für den Chat und das Handy.
import { invoke } from "./invoke";
import { AGENT_KINDS, type AgentKind } from "./agentProfiles";
import { loadLimits, usedNow, type Window } from "./limits";
import { t } from "./i18n";

export interface Installed { name: string; installed: boolean; version: string }
export const LOCAL: AgentKind[] = ["claude", "codex", "copilot", "opencode"];
export const labelOf = (a: AgentKind) => AGENT_KINDS.find(([k]) => k === a)?.[1] ?? a;
/** Zum Einrichten: installieren (npm) und einmal anmelden */
export const SETUP: Partial<Record<AgentKind, { install: string; login: string }>> = {
  claude: { install: "npm install -g @anthropic-ai/claude-code", login: "claude" },
  codex: { install: "npm install -g @openai/codex", login: "codex login" },
  copilot: { install: "npm install -g @github/copilot", login: "copilot login" },
  opencode: { install: "npm install -g opencode-ai", login: "opencode auth login" },
};

const KEY = "lenzo.codexLimits", FRESH = 5 * 60_000;
/** Antwort von codex_limits (codex.rs). null: Codex kennt keinen Verbrauch. */
export function parseCodexLimits(v: any): Window[] | null {
  const list = [v?.primary, v?.secondary].flatMap((w) => (typeof w?.usedPercent === "number" ? [{ used: Math.max(0, Math.min(1, w.usedPercent / 100)), resetsAt: typeof w.resetsAt === "number" ? w.resetsAt * 1000 : Infinity }] : []));
  return list.length ? list : null;
}
let asked = 0;
/** Beim Öffnen der Auswahl nachfragen, höchstens alle fünf Minuten */
export async function refreshCodex(force = false): Promise<void> {
  if (!force && Date.now() - asked < FRESH) return;
  asked = Date.now();
  const w = parseCodexLimits(await invoke("codex_limits").catch(() => null));
  try { if (w) localStorage.setItem(KEY, JSON.stringify({ w, at: Date.now() })); else localStorage.removeItem(KEY); } catch { /* dann ohne Zahl */ }
}
/** Was vom Abo übrig ist, in Prozent. null ohne echte Quelle: dann steht keine Zahl da. */
export function leftOf(a: AgentKind, now = Date.now()): number | null {
  let list: (Window | undefined)[] = [];
  if (a === "claude") { const l = loadLimits(); list = [l?.fiveHour, l?.week]; }
  // JSON kennt kein «nie»: ohne Zeitpunkt gilt der Wert einen Tag
  if (a === "codex") try { const v = JSON.parse(localStorage.getItem(KEY) ?? "null"); list = (v?.w ?? []).map((w: Window) => ({ used: w.used, resetsAt: w.resetsAt ?? v.at + 86_400_000 })); } catch { /* keine Zahl */ }
  const used = list.map((w) => usedNow(w, now)).filter((n): n is number => typeof n === "number");
  return used.length ? Math.round((1 - Math.max(...used)) * 100) : null;
}
export const noteOf = (a: AgentKind): string => { const n = leftOf(a); return n === null ? t("auf diesem Rechner gefunden") : t("dein Abo, noch {n} % übrig", { n }); };
/** Zur Auswahl steht, was installiert ist. Der jetzige bleibt immer in der Liste. */
export const choices = (now: AgentKind, found: Installed[]) =>
  [...LOCAL, ...(LOCAL.includes(now) ? [] : [now])].filter((a) => a === now || found.some((f) => f.name === a && f.installed)).map((a) => ({ id: a, label: labelOf(a), note: LOCAL.includes(a) ? noteOf(a) : "" }));
