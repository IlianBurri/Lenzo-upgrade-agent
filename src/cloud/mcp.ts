// MCP-Server (Streamable HTTP, ohne Sitzungen): Der eigene Agent des Nutzers holt sich den Bauplan
// direkt bei Lenzo. Nur JSON-Antworten, kein SSE, darum reicht eine Function pro Anfrage.
import { EMPTY_BLUEPRINT, parseBlueprint, stepDone, STEPS, summary, toAgentsMd, toSkillMd, type Blueprint } from "./blueprint.js";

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
  {
    name: "update_blueprint",
    title: "Bauplan ergänzen",
    description: "Trägt eine Entscheidung in einen Schritt des Bauplans ein. Besprich jeden Schritt zuerst mit dem Nutzer (Optionen stehen in get_blueprint) und trag nur ein, was er bestätigt hat. choices ersetzt die Wahl des Schritts, answer den eigenen Text; leere Werte löschen.",
    inputSchema: {
      type: "object",
      properties: {
        step: { type: "string", enum: STEPS.map((s) => s.id), description: "Schritt des Bauplans" },
        choices: { type: "array", items: { type: "string" }, description: "Gewählte Optionen als «Gruppe: Option», z. B. «Frontend: Next.js», oder kurze eigene Empfehlungen" },
        answer: { type: "string", description: "Eigener Text zum Schritt, höchstens 2000 Zeichen" },
        name: { type: "string", description: "Name des Projekts, optional" },
      },
      required: ["step"],
      additionalProperties: false,
    },
  },
];

/** Offene Schritte mit Frage und Optionen, damit der Agent sie mit dem Nutzer besprechen kann */
const openSteps = (bp: Blueprint) => STEPS.filter((s) => !stepDone(bp, s.id)).map((s) =>
  `## ${s.label} (step: ${s.id})
${s.question}
${s.groups.map((g) => `- ${g.label}${"single" in g && g.single ? " (eine)" : ""}: ${g.options.join(" | ")}`).join("\n")}`).join("\n\n");

interface RpcMessage { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> }
export type McpReply = { status: number; body: unknown };

const result = (id: RpcMessage["id"], r: unknown): McpReply => ({ status: 200, body: { jsonrpc: "2.0", id, result: r } });
const error = (id: RpcMessage["id"], code: number, message: string): McpReply => ({ status: 200, body: { jsonrpc: "2.0", id: id ?? null, error: { code, message } } });

const text = (id: RpcMessage["id"], t: string, isError = false) => result(id, { content: [{ type: "text", text: t }], ...(isError ? { isError } : {}) });

/** Eine JSON-RPC-Nachricht. load und save werden nur aufgerufen, wenn ein Werkzeug den Bauplan braucht. */
export async function mcpHandle(msg: unknown, load: () => Promise<Blueprint | undefined>, save: (bp: Blueprint) => Promise<void>): Promise<McpReply> {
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
        serverInfo: { name: "lenzo", title: "Lenzo", version: "0.3.0" },
        instructions: "Lenzo hält den Bauplan des Nutzers. Hol ihn mit get_blueprint, bevor du am Projekt baust. Offene Schritte besprichst du mit dem Nutzer und trägst sie mit update_blueprint ein.",
      });
    }
    case "ping":
      return result(m.id, {});
    case "tools/list":
      return result(m.id, { tools: TOOLS });
    case "tools/call": {
      const name = m.params?.name;
      const args = (m.params?.arguments ?? {}) as Record<string, unknown>;
      if (name === "update_blueprint") {
        const step = STEPS.find((s) => s.id === args.step);
        if (!step) return text(m.id, `Unbekannter Schritt. Erlaubt: ${STEPS.map((s) => s.id).join(", ")}.`, true);
        // Falsche Typen ablehnen statt still zu löschen: Leeres löscht nur ein leerer Array oder ein leerer String
        if (args.choices !== undefined && !Array.isArray(args.choices)) return text(m.id, "choices muss eine Liste von Texten sein.", true);
        if (args.answer !== undefined && typeof args.answer !== "string") return text(m.id, "answer muss ein Text sein.", true);
        const bp = (await load()) ?? EMPTY_BLUEPRINT;
        const next = { ...bp, answers: { ...bp.answers }, choices: { ...bp.choices } };
        if (typeof args.name === "string") next.name = args.name;
        if (args.choices !== undefined) next.choices[step.id] = args.choices;
        if (args.answer !== undefined) next.answers[step.id] = args.answer;
        let parsed: Blueprint;
        try { parsed = parseBlueprint(next); } catch (err) { return text(m.id, (err as Error).message, true); }
        await save(parsed);
        const open = STEPS.filter((s) => !stepDone(parsed, s.id)).map((s) => s.label);
        return text(m.id, `«${step.label}» gespeichert.${open.length ? ` Noch offen: ${open.join(", ")}.` : " Der Bauplan ist vollständig."}`);
      }
      if (name !== "get_blueprint") return error(m.id, -32602, `Unbekanntes Werkzeug: ${String(name)}`);
      const bp = (await load()) ?? EMPTY_BLUEPRINT;
      const guide = openSteps(bp);
      if (!summary(bp)) {
        return text(m.id, `Der Bauplan ist noch leer. Geh die Schritte der Reihe nach mit dem Nutzer durch, schlag passende Optionen vor und trag seine Wahl mit update_blueprint ein.

${guide}`);
      }
      const open = STEPS.filter((s) => !stepDone(bp, s.id)).map((s) => s.label);
      const md = args.format === "skill" ? toSkillMd(bp) : toAgentsMd(bp);
      return text(m.id, md + (open.length ? `
> Noch offen im Bauplan: ${open.join(", ")}. Besprich diese Schritte mit dem Nutzer und trag sie mit update_blueprint ein, bevor du diese Teile baust.

${guide}
` : ""));
    }
    default:
      return error(m.id, -32601, `Methode nicht unterstützt: ${m.method}`);
  }
}
