// Eigene Agenten-Schleife über die API, ohne Claude Code oder Codex: Modell fragen → Werkzeug-Aufrufe durch die Rechte
// (Freigaben wie gewohnt) → ausführen → Ergebnis zurück, bis das Modell fertig ist. Anthropic hat ein eigenes Format,
// OpenAI, OpenRouter, Gemini und Ollama sprechen das OpenAI-Format. Die Anfrage selbst schickt llm.rs (Schlüssel bleiben dort).

export type ApiProvider = "anthropic" | "openai" | "openrouter" | "gemini" | "ollama";

export interface ToolCall { id: string; name: string; input: Record<string, unknown> }
export type Msg =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; calls?: ToolCall[] }
  | { role: "tool"; id: string; name: string; content: string; isError?: boolean };

interface ToolSpec { name: string; description: string; params: Record<string, unknown>; required: string[] }

const str = (description: string) => ({ type: "string", description });
export const TOOLS: ToolSpec[] = [
  { name: "read_file", description: "Eine Textdatei im Projekt oder in einem angehängten Ordner lesen.", params: { path: str("Pfad relativ zum Projekt") }, required: ["path"] },
  { name: "write_file", description: "Eine Datei im Projekt anlegen oder ganz ersetzen.", params: { path: str("Pfad relativ zum Projekt"), content: str("Ganzer neuer Inhalt") }, required: ["path", "content"] },
  { name: "edit_file", description: "In einer Datei genau eine Textstelle ersetzen. «old» muss genau einmal vorkommen.", params: { path: str("Pfad relativ zum Projekt"), old: str("Bisheriger Text, genau"), new: str("Neuer Text") }, required: ["path", "old", "new"] },
  { name: "list_dir", description: "Dateien und Ordner eines Ordners auflisten, im Projekt oder in einem angehängten Ordner.", params: { path: str("Ordner relativ zum Projekt, leer für das Projekt selbst") }, required: [] },
  { name: "search", description: "Text in allen Dateien des Projekts suchen (Datei und Zeile).", params: { query: str("Suchbegriff"), path: str("Nur in diesem Ordner suchen, auch in einem angehängten (optional)") }, required: ["query"] },
  { name: "run_command", description: "Einen Befehl im Projektordner ausführen (z. B. npm test). Gibt Ausgabe und Exit-Code zurück.", params: { command: str("Befehl"), timeout: { type: "integer", description: "Sekunden, Standard 120" } }, required: ["command"] },
  { name: "fetch_url", description: "Eine Webseite als Text lesen.", params: { url: str("https://…") }, required: ["url"] },
  // Browser steuern (browsectl.rs): der Nutzer sieht zu und kann übernehmen
  { name: "browser_open", description: "Eine Webseite im Lenzo-Browser öffnen (der Nutzer sieht zu). Gibt Text und nummerierte Bedienelemente zurück.", params: { url: str("https://…") }, required: ["url"] },
  { name: "browser_read", description: "Die offene Seite neu lesen: Text und nummerierte Bedienelemente.", params: {}, required: [] },
  { name: "browser_click", description: "Auf ein Element klicken (Nummer aus browser_read).", params: { ref: { type: "integer", description: "Nummer des Elements" } }, required: ["ref"] },
  { name: "browser_type", description: "Text in ein Feld schreiben, optional abschicken. Passwörter und Zahlungsdaten gibt nur der Nutzer ein.", params: { ref: { type: "integer", description: "Nummer des Elements" }, text: str("Text"), submit: { type: "boolean", description: "Danach abschicken" } }, required: ["ref", "text"] },
  { name: "browser_scroll", description: "Die Seite scrollen.", params: { direction: { type: "string", enum: ["down", "up"] } }, required: [] },
  { name: "browser_back", description: "Eine Seite zurück.", params: {}, required: [] },
  { name: "browser_routines", description: "Gespeicherte Routinen des Nutzers auflisten (aufgezeichnete Abläufe im Browser) mit ihren Feldern.", params: {}, required: [] },
  { name: "browser_routine", description: "Eine gespeicherte Routine abspielen. Werte für die Felder in «values».", params: { name: str("Name der Routine"), values: { type: "object", description: "Feld → Wert", additionalProperties: { type: "string" } } }, required: ["name"] },
];
/** Werkzeuge, die Web-Zugriff brauchen (fehlen, wenn das Recht «Browser und Web» aus ist) */
// Wissen (wissen_tools.rs): gleiche Werkzeuge wie der MCP-Server für Claude Code
TOOLS.push(
  { name: "wissen_search", description: "Im persönlichen Wissen des Nutzers suchen (Wiki-Seiten, Tickets, Meilensteine, Kontakte).", params: { query: str("Suchbegriff") }, required: ["query"] },
  { name: "wissen_read", description: "Eine Seite aus dem Wissen lesen (Pfad aus wissen_search oder wissen_tickets).", params: { path: str("Pfad, z. B. «Lenzo/Plan.md»") }, required: ["path"] },
  { name: "wissen_tickets", description: "Tickets auflisten, optional nach Projekt, Status oder Meilenstein gefiltert.", params: { project: str("Projekt, z. B. «Lenzo»"), status: { type: "string", enum: ["backlog", "offen", "in-arbeit", "erledigt"] }, milestone: str("Meilenstein") }, required: [] },
  { name: "wissen_ticket_create", description: "Ein neues Ticket anlegen. Der Nutzer sieht es danach auf seinem Board.", params: { title: str("Kurzer Titel: was zu tun ist"), project: str("Projekt (oberster Ordner), z. B. «Lenzo»"), status: { type: "string", enum: ["backlog", "offen", "in-arbeit", "erledigt"] }, priority: { type: "string", enum: ["hoch", "mittel", "niedrig"] }, milestone: str("Meilenstein, optional"), labels: { type: "array", items: { type: "string" }, description: "Labels, optional" }, description: str("Beschreibung in Markdown, optional") }, required: ["title"] },
);
export const WISSEN_TOOLS = TOOLS.filter((t) => t.name.startsWith("wissen_")).map((t) => t.name);
export const WEB_TOOLS = TOOLS.filter((t) => t.name === "fetch_url" || t.name.startsWith("browser_")).map((t) => t.name);

/** OpenAIs Denk-Modelle nehmen keine Temperatur an */
const noTemperature = (provider: ApiProvider, model: string) => provider === "openai" && /^(o\d|gpt-5)/i.test(model);

/** Anfrage im Format des Anbieters */
export function buildBody(provider: ApiProvider, model: string, system: string, msgs: Msg[], temperature?: number, maxTokens = 8192, tools: ToolSpec[] = TOOLS): Record<string, unknown> {
  if (provider === "anthropic") {
    const messages: { role: string; content: unknown }[] = [];
    for (const m of msgs) {
      if (m.role === "user") messages.push({ role: "user", content: m.content });
      else if (m.role === "assistant") {
        const blocks: unknown[] = [];
        if (m.content.trim()) blocks.push({ type: "text", text: m.content });
        for (const c of m.calls ?? []) blocks.push({ type: "tool_use", id: c.id, name: c.name, input: c.input });
        messages.push({ role: "assistant", content: blocks.length ? blocks : [{ type: "text", text: "…" }] });
      } else {
        // Ergebnisse direkt nacheinander gehören in eine Nutzer-Nachricht
        const block = { type: "tool_result", tool_use_id: m.id, content: m.content, ...(m.isError ? { is_error: true } : {}) };
        const last = messages[messages.length - 1];
        if (last?.role === "user" && Array.isArray(last.content)) (last.content as unknown[]).push(block);
        else messages.push({ role: "user", content: [block] });
      }
    }
    return {
      model, max_tokens: maxTokens, system, messages,
      ...(temperature !== undefined ? { temperature } : {}),
      tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: { type: "object", properties: t.params, required: t.required } })),
    };
  }
  const messages: Record<string, unknown>[] = [{ role: "system", content: system }];
  for (const m of msgs) {
    if (m.role === "user") messages.push({ role: "user", content: m.content });
    else if (m.role === "assistant") {
      messages.push({
        role: "assistant", content: m.content || null,
        ...(m.calls?.length ? { tool_calls: m.calls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: JSON.stringify(c.input) } })) } : {}),
      });
    } else messages.push({ role: "tool", tool_call_id: m.id, content: m.isError ? `FEHLER: ${m.content}` : m.content });
  }
  return {
    model, messages,
    ...(temperature !== undefined && !noTemperature(provider, model) ? { temperature } : {}),
    tools: tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: { type: "object", properties: t.params, required: t.required } } })),
  };
}

interface Parsed { text: string; calls: ToolCall[]; usage: { input: number; output: number } }

/** Antwort des Anbieters lesen */
export function parseResponse(provider: ApiProvider, json: any): Parsed {
  if (provider === "anthropic") {
    const content: any[] = Array.isArray(json?.content) ? json.content : [];
    return {
      text: content.filter((b) => b.type === "text").map((b) => b.text).join(""),
      calls: content.filter((b) => b.type === "tool_use").map((b) => ({ id: String(b.id), name: String(b.name), input: b.input ?? {} })),
      usage: { input: json?.usage?.input_tokens ?? 0, output: json?.usage?.output_tokens ?? 0 },
    };
  }
  const msg = json?.choices?.[0]?.message ?? {};
  const calls: ToolCall[] = (msg.tool_calls ?? []).map((c: any, i: number) => {
    let input: Record<string, unknown> = {};
    try { input = typeof c.function?.arguments === "string" ? JSON.parse(c.function.arguments || "{}") : c.function?.arguments ?? {}; }
    catch { input = { _kaputt: String(c.function?.arguments ?? "") }; }
    return { id: String(c.id ?? `call_${i}`), name: String(c.function?.name ?? ""), input };
  });
  const text = typeof msg.content === "string" ? msg.content : "";
  const usage = { input: json?.usage?.prompt_tokens ?? 0, output: json?.usage?.completion_tokens ?? 0 };
  const asText = calls.length ? null : textToolCall(text);
  return asText ? { text: "", calls: [asText], usage } : { text, calls, usage };
}

/** Kleine lokale Modelle (Ollama) schreiben den Aufruf oft als JSON in den Text statt ihn zu senden. Nur wenn die ganze Antwort so ein Aufruf ist. */
export function textToolCall(text: string): ToolCall | null {
  const body = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  if (!body.startsWith("{") || !body.endsWith("}")) return null;
  try {
    const v = JSON.parse(body);
    const name = String(v?.name ?? v?.function ?? "");
    const input = v?.arguments ?? v?.parameters ?? v?.input ?? {};
    if (!TOOLS.some((t) => t.name === name) || typeof input !== "object" || Array.isArray(input)) return null;
    return { id: `text_${Date.now().toString(36)}`, name, input };
  } catch { return null; }
}

/** Wie ein Aufruf für Rechte und Freigabe-Karten aussieht (gleiche Namen wie bei Claude Code) */
export function permissionView(call: ToolCall): { tool: string; input: Record<string, unknown> } {
  const i = call.input;
  switch (call.name) {
    case "read_file": case "list_dir": return { tool: "Read", input: { file_path: i.path ?? "" } };
    case "search": return { tool: "Grep", input: { pattern: i.query } };
    case "write_file": return { tool: "Write", input: { file_path: i.path } };
    case "edit_file": return { tool: "Edit", input: { file_path: i.path } };
    case "run_command": return { tool: "Bash", input: { command: i.command } };
    case "fetch_url": return { tool: "WebFetch", input: { url: i.url } };
    case "browser_open": case "browser_read": case "browser_click": case "browser_type": case "browser_scroll": case "browser_back":
    case "browser_routines": case "browser_routine":
      return { tool: `mcp__lenzo-browser__${call.name}`, input: i };
    case "wissen_search": case "wissen_read": case "wissen_tickets": case "wissen_ticket_create":
      return { tool: `mcp__lenzo-wissen__${call.name}`, input: i };
    default: return { tool: call.name, input: i };
  }
}

interface TurnOptions {
  provider: ApiProvider;
  model: string;
  system: string;
  history: Msg[];
  temperature?: number;
  /** Anfrage an den Anbieter (llm_request) */
  llm: (provider: ApiProvider, body: Record<string, unknown>) => Promise<unknown>;
  /** Werkzeug ausführen, gibt Text zurück oder wirft einen Fehler */
  exec: (call: ToolCall) => Promise<string>;
  /** Rechte: erlauben, sperren oder fragen */
  decide: (view: { tool: string; input: Record<string, unknown> }, call: ToolCall) => "allow" | "deny" | "ask" | Promise<"allow" | "deny" | "ask">;
  /** Nur diese Werkzeuge anbieten (Standard: alle) */
  tools?: string[];
  /** Freigabe-Karte zeigen und auf deine Entscheidung warten */
  ask: (call: ToolCall, view: { tool: string; input: Record<string, unknown> }) => Promise<boolean>;
  onText?: (text: string) => void;
  onTool?: (call: ToolCall, result: string, ok: boolean) => void;
  stopped?: () => boolean;
  maxSteps?: number;
}

const MAX_RESULT = 30_000;
const clip = (s: string) => (s.length > MAX_RESULT ? `${s.slice(0, MAX_RESULT)}\n… (gekürzt)` : s);

/** Ein Auftrag: läuft, bis das Modell ohne Werkzeug antwortet, gestoppt wird oder die Schrittgrenze erreicht ist */
export async function runTurn(o: TurnOptions): Promise<{ history: Msg[]; text: string; usage: { input: number; output: number }; steps: number }> {
  const history = [...o.history];
  const usage = { input: 0, output: 0 };
  let last = "";
  const max = o.maxSteps ?? 30;
  for (let step = 1; step <= max; step++) {
    if (o.stopped?.()) break;
    const p = parseResponse(o.provider, await o.llm(o.provider, buildBody(o.provider, o.model, o.system, history, o.temperature, 8192, o.tools ? TOOLS.filter((t) => o.tools!.includes(t.name)) : TOOLS)));
    usage.input += p.usage.input; usage.output += p.usage.output;
    history.push({ role: "assistant", content: p.text, calls: p.calls.length ? p.calls : undefined });
    if (p.text.trim()) { last = p.text; o.onText?.(p.text); }
    if (!p.calls.length) return { history, text: last, usage, steps: step };
    for (const call of p.calls) {
      if (o.stopped?.()) { history.push({ role: "tool", id: call.id, name: call.name, content: "Vom Nutzer gestoppt.", isError: true }); continue; }
      const view = permissionView(call);
      const d = await o.decide(view, call);
      const allowed = d === "allow" || (d === "ask" && await o.ask(call, view));
      if (!allowed) {
        const msg = d === "deny" ? "Das ist für diesen Agenten gesperrt (Rechte in Lenzo). Mach ohne das weiter oder frag den Nutzer." : "Der Nutzer hat das abgelehnt. Frag nach, wie du weitermachen sollst.";
        history.push({ role: "tool", id: call.id, name: call.name, content: msg, isError: true });
        o.onTool?.(call, msg, false);
        continue;
      }
      try {
        const out = clip(await o.exec(call));
        history.push({ role: "tool", id: call.id, name: call.name, content: out || "(keine Ausgabe)" });
        o.onTool?.(call, out, true);
      } catch (e) {
        const msg = String(e instanceof Error ? e.message : e);
        history.push({ role: "tool", id: call.id, name: call.name, content: msg, isError: true });
        o.onTool?.(call, msg, false);
      }
    }
  }
  return { history, text: last || "Die Schrittgrenze ist erreicht. Sag mir, ob ich weitermachen soll.", usage, steps: max };
}

/** Datei-Edit: «old» muss genau einmal vorkommen */
export function applyEdit(content: string, oldText: string, newText: string): string {
  if (!oldText) throw new Error("«old» ist leer.");
  const first = content.indexOf(oldText);
  if (first < 0) throw new Error("Die Stelle wurde nicht gefunden. Lies die Datei nochmal und nimm den Text genau.");
  if (content.indexOf(oldText, first + oldText.length) >= 0) throw new Error("Die Stelle kommt mehrmals vor. Nimm mehr Text dazu, damit sie eindeutig ist.");
  return content.slice(0, first) + newText + content.slice(first + oldText.length);
}

/** Pfad aus dem Modell sicher an das Projekt hängen (der Rust-Teil prüft zusätzlich, dass er im Projekt bleibt) */
export function resolvePath(root: string, path: unknown): string {
  const p = String(path ?? "").trim().replace(/\\/g, "/").replace(/^\.\//, "");
  if (!p || p === ".") return root;
  return p.startsWith("/") || /^[A-Za-z]:\//.test(p) ? p : `${root.replace(/[\\/]+$/, "")}/${p}`;
}
