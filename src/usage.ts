// Liest die Nutzung anderer KI-Werkzeuge auf diesem Rechner aus deren lokalen
// Verlaufsdateien: nur Zahlen (Tokens, Modell, Zeit, Limit-Auslastung), nie Inhalte.
//   Claude Code: ~/.claude/projects/**/*.jsonl  (usage pro Antwort)
//   Codex:       ~/.codex/sessions/**/*.jsonl   (token_count-Ereignisse mit rate_limits)
// Ergebnisse werden pro Datei zwischengespeichert (Grösse + Änderungszeit).
import { createReadStream, existsSync, readdirSync, statSync } from "node:fs";
import { createInterface } from "node:readline";
import os from "node:os";
import path from "node:path";

export interface Tokens { input: number; output: number; cacheRead: number; cacheWrite: number }
const zero = (): Tokens => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
const add = (a: Tokens, b: Tokens) => {
  a.input += b.input; a.output += b.output; a.cacheRead += b.cacheRead; a.cacheWrite += b.cacheWrite;
};

/** Tokens pro Kalendertag (YYYY-MM-DD, lokale Zeit) und pro Modell */
export interface ToolUsage {
  available: boolean;
  days: Record<string, Tokens>;
  models: Record<string, Tokens>;
  total: Tokens;
  sessions: number;
  lastActivity?: string;
}

export interface CodexLimit {
  usedPercent: number;
  windowMinutes: number;
  resetsAt: string;
}

export interface CodexUsage extends ToolUsage {
  plan?: string;
  limits?: { primary?: CodexLimit; secondary?: CodexLimit; observedAt: string };
}

const localDay = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

function listJsonl(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) listJsonl(full, out);
    else if (e.name.endsWith(".jsonl")) out.push(full);
  }
  return out;
}

async function eachLine(file: string, fn: (line: string) => void) {
  const rl = createInterface({ input: createReadStream(file, { encoding: "utf8" }), crlfDelay: Infinity });
  for await (const line of rl) fn(line);
}

// ------------------------------------------------------------ Claude Code

interface ClaudeEntry { key: string; day: string; ts: string; model: string; tokens: Tokens }
const claudeCache = new Map<string, { sig: string; entries: ClaudeEntry[] }>();

async function readClaudeFile(file: string): Promise<ClaudeEntry[]> {
  const entries: ClaudeEntry[] = [];
  await eachLine(file, (line) => {
    if (!line.includes('"usage"') || !line.includes('"assistant"')) return;
    try {
      const j = JSON.parse(line);
      const u = j.message?.usage;
      // «<synthetic>» sind interne Platzhalter von Claude Code ohne echten Modellaufruf
      if (j.type !== "assistant" || !u || !j.timestamp || j.message.model === "<synthetic>") return;
      entries.push({
        // Eine Antwort steht oft mehrfach im Verlauf (ein Eintrag pro Block): nur einmal zählen
        key: `${j.message.id ?? j.uuid}:${j.requestId ?? ""}`,
        day: localDay(j.timestamp),
        ts: j.timestamp,
        model: j.message.model ?? "unbekannt",
        tokens: {
          input: u.input_tokens ?? 0, output: u.output_tokens ?? 0,
          cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0,
        },
      });
    } catch { /* kaputte Zeile überspringen */ }
  });
  return entries;
}

export async function claudeCodeUsage(home = os.homedir()): Promise<ToolUsage> {
  const dir = path.join(home, ".claude", "projects");
  const files = listJsonl(dir);
  const result: ToolUsage = { available: existsSync(dir), days: {}, models: {}, total: zero(), sessions: files.length };
  const seen = new Set<string>();
  for (const file of files) {
    const st = statSync(file);
    const sig = `${st.size}:${st.mtimeMs}`;
    let cached = claudeCache.get(file);
    if (!cached || cached.sig !== sig) {
      cached = { sig, entries: await readClaudeFile(file) };
      claudeCache.set(file, cached);
    }
    for (const e of cached.entries) {
      if (seen.has(e.key)) continue;
      seen.add(e.key);
      add((result.days[e.day] ??= zero()), e.tokens);
      add((result.models[e.model] ??= zero()), e.tokens);
      add(result.total, e.tokens);
      if (!result.lastActivity || e.ts > result.lastActivity) result.lastActivity = e.ts;
    }
  }
  return result;
}

// ------------------------------------------------------------ Codex

interface CodexSession {
  day: string; ts: string; model: string; tokens: Tokens;
  limits?: CodexUsage["limits"]; plan?: string;
}
const codexCache = new Map<string, { sig: string; session: CodexSession | null }>();

const codexLimit = (l: any): CodexLimit | undefined =>
  l && typeof l.used_percent === "number"
    ? { usedPercent: l.used_percent, windowMinutes: l.window_minutes, resetsAt: new Date(l.resets_at * 1000).toISOString() }
    : undefined;

async function readCodexFile(file: string): Promise<CodexSession | null> {
  let session: CodexSession | null = null;
  let model = "unbekannt";
  await eachLine(file, (line) => {
    if (line.includes('"model"') && !line.includes('"token_count"')) {
      const m = line.match(/"model"\s*:\s*"([^"]+)"/);
      if (m) model = m[1];
    }
    if (!line.includes('"token_count"')) return;
    try {
      const j = JSON.parse(line);
      const info = j.payload?.info;
      const rl = j.payload?.rate_limits;
      const t = info?.total_token_usage;
      // total_token_usage ist kumuliert: das letzte Ereignis einer Sitzung zählt
      session = {
        day: localDay(j.timestamp), ts: j.timestamp, model,
        tokens: t ? {
          input: Math.max(0, (t.input_tokens ?? 0) - (t.cached_input_tokens ?? 0)),
          output: t.output_tokens ?? 0,
          cacheRead: t.cached_input_tokens ?? 0,
          cacheWrite: t.cache_write_input_tokens ?? 0,
        } : (session as CodexSession | null)?.tokens ?? zero(),
        // Nicht jedes Ereignis enthält Limits: die letzte vorhandene Angabe behalten
        limits: rl && (codexLimit(rl.primary) || codexLimit(rl.secondary))
          ? { primary: codexLimit(rl.primary), secondary: codexLimit(rl.secondary), observedAt: j.timestamp }
          : (session as CodexSession | null)?.limits,
        plan: rl?.plan_type ?? (session as CodexSession | null)?.plan,
      };
    } catch { /* überspringen */ }
  });
  return session;
}

export async function codexUsage(home = os.homedir()): Promise<CodexUsage> {
  const dir = path.join(home, ".codex", "sessions");
  const files = listJsonl(dir);
  const result: CodexUsage = { available: existsSync(dir), days: {}, models: {}, total: zero(), sessions: 0 };
  for (const file of files) {
    const st = statSync(file);
    const sig = `${st.size}:${st.mtimeMs}`;
    let cached = codexCache.get(file);
    if (!cached || cached.sig !== sig) {
      cached = { sig, session: await readCodexFile(file) };
      codexCache.set(file, cached);
    }
    const s = cached.session;
    if (!s) continue;
    result.sessions++;
    add((result.days[s.day] ??= zero()), s.tokens);
    add((result.models[s.model] ??= zero()), s.tokens);
    add(result.total, s.tokens);
    if (!result.lastActivity || s.ts > result.lastActivity) result.lastActivity = s.ts;
    if (s.limits && (!result.limits || s.limits.observedAt > result.limits.observedAt)) {
      result.limits = s.limits;
      result.plan = s.plan;
    }
  }
  return result;
}
