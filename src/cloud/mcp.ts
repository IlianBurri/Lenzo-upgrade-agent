// MCP-Server (Streamable HTTP, ohne Sitzungen): Der eigene Agent des Nutzers holt sich den Bauplan
// direkt bei Lenzo. Nur JSON-Antworten, kein SSE, darum reicht eine Function pro Anfrage.
import { stepDone, STEPS, summary, toAgentsMd, toSkillMd, type Blueprint } from "./blueprint.js";

const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];

const TOOLS = [
  {
    name: "get_blueprint",
    title: "Bauplan holen",
    description: "Holt den Bauplan, den der Nutzer in Lenzo erarbeitet hat: Problem, Kunden, Plattform, Budget, Aufbau, Stack, Hosting und Regeln fürs Bauen. Ruf das zu Beginn auf, bevor du am Projekt baust, und halte dich an die Entscheidungen darin.",
    inputSchema: {
      type: "object",
      properties: { format: { type: "string", enum: ["skill", "agents"], description: "skill = SKILL.md mit Kopf für Claude Code, agents = AGENTS.md. Standard: agents." } },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
];

interface RpcMessage { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> }
export type McpReply = { status: number; body: unknown };

const result = (id: RpcMessage["id"], r: unknown): McpReply => ({ status: 200, body: { jsonrpc: "2.0", id, result: r } });
const error = (id: RpcMessage["id"], code: number, message: string): McpReply => ({ status: 200, body: { jsonrpc: "2.0", id: id ?? null, error: { code, message } } });

/** Eine JSON-RPC-Nachricht. load wird nur aufgerufen, wenn ein Werkzeug den Bauplan braucht. */
export async function mcpHandle(msg: unknown, load: () => Promise<Blueprint | undefined>): Promise<McpReply> {
  if (!msg || typeof msg !== "object" || Array.isArray(msg)) return error(null, -32600, "Erwartet wird eine einzelne JSON-RPC-Nachricht.");
  const m = msg as RpcMessage;
  if (m.jsonrpc !== "2.0" || typeof m.method !== "string") return error(m.id, -32600, "Ungültige JSON-RPC-Nachricht.");
  // Benachrichtigungen (ohne id) und Antworten des Clients: angenommen, keine Antwort nötig
  if (m.id === undefined || m.id === null) return { status: 202, body: {} };

  switch (m.method) {
    case "initialize": {
      const asked = String(m.params?.protocolVersion ?? "");
      return result(m.id, {
        protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
        capabilities: { tools: {} },
        serverInfo: { name: "lenzo", title: "Lenzo", version: "0.2.0" },
        instructions: "Lenzo hält den Bauplan des Nutzers. Hol ihn mit get_blueprint, bevor du am Projekt baust.",
      });
    }
    case "ping":
      return result(m.id, {});
    case "tools/list":
      return result(m.id, { tools: TOOLS });
    case "tools/call": {
      if (m.params?.name !== "get_blueprint") return error(m.id, -32602, `Unbekanntes Werkzeug: ${String(m.params?.name)}`);
      const bp = await load();
      if (!bp || !summary(bp)) {
        return result(m.id, { isError: true, content: [{ type: "text", text: "Der Bauplan ist noch leer. Bitte den Nutzer, ihn zuerst in Lenzo unter «Bauplan» auszufüllen." }] });
      }
      const format = (m.params?.arguments as { format?: unknown } | undefined)?.format;
      const open = STEPS.filter((s) => !stepDone(bp, s.id)).map((s) => s.label);
      const text = (format === "skill" ? toSkillMd(bp) : toAgentsMd(bp))
        + (open.length ? `\n> Noch offen im Bauplan: ${open.join(", ")}. Frag den Nutzer dazu, bevor du diese Teile baust.\n` : "");
      return result(m.id, { content: [{ type: "text", text }] });
    }
    default:
      return error(m.id, -32601, `Methode nicht unterstützt: ${m.method}`);
  }
}
