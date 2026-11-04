# 3. Claude Agent SDK – die Grundlagen

Das Claude Agent SDK ist dieselbe Technik, die hinter Claude Code steckt, als Library.
Du bekommst die Schleife (denken → Tool → Ergebnis → …) und fertige Tools
(Dateien lesen/ändern, Bash, Suche, Web) geschenkt.

> Die Optionen ändern sich manchmal. Wenn etwas nicht kompiliert: aktuelle Doku auf
> https://docs.claude.com (Bereich «Agent SDK») prüfen.

## Installation

```bash
npm install @anthropic-ai/claude-agent-sdk
export ANTHROPIC_API_KEY="sk-ant-..."
```

Ohne `ANTHROPIC_API_KEY` nimmt das SDK den Login von Claude Code (`claude` im Terminal,
Pro/Max-Abo). Für eigene Tests reicht das. In der `system`/`init`-Nachricht steht dann
`apiKeySource: "none"`, und `total_cost_usd` ist nur ein geschätzter API-Gegenwert.
Für Produkte, die andere benutzen, und für CI brauchst du einen API-Key.

## Das kleinste mögliche Agent-Programm

```ts
import { query } from "@anthropic-ai/claude-agent-sdk";

for await (const msg of query({
  prompt: "Finde alle TODO-Kommentare in diesem Projekt und liste sie mit Datei auf.",
  options: {
    cwd: "/pfad/zum/projekt",
    allowedTools: ["Read", "Glob", "Grep"],   // nur lesen, nichts ändern
    maxTurns: 20,
  },
})) {
  if (msg.type === "result" && msg.subtype === "success") {
    console.log(msg.result);
    console.log("Kosten:", msg.total_cost_usd, "$");
  }
}
```

`query()` liefert einen Strom von Nachrichten, während der Agent arbeitet:

| `msg.type` | Bedeutung |
|---|---|
| `system` | Start-Infos (Modell, Tools, …) |
| `assistant` | Was Claude sagt oder tut: `content` enthält `text`- und `tool_use`-Blöcke |
| `user` | Tool-Ergebnisse, die zurück an Claude gehen |
| `result` | Ende: `subtype` = `success` oder ein Fehlergrund (z. B. zu viele Turns), dazu Kosten |

## Die wichtigsten Optionen

| Option | Wofür | Tipp |
|---|---|---|
| `cwd` | In welchem Ordner der Agent arbeitet | Immer setzen |
| `allowedTools` | Tools, die er ohne Rückfrage nutzen darf | So wenig wie möglich |
| `disallowedTools` | Tools, die verboten sind | z. B. `WebSearch`, wenn er nicht ins Netz soll |
| `permissionMode` | Wie streng Rückfragen sind (`default`, `acceptEdits`, `plan`, `dontAsk`, `auto`, …) | Immer ausdrücklich setzen, sonst gilt die Voreinstellung aus den Settings bzw. `auto`. Für Automatik `acceptEdits` + eigener Branch |
| `maxTurns` | Maximale Anzahl Schritte | Schützt vor Endlosschleifen und Kosten |
| `maxBudgetUsd` | Kostendeckel in Dollar, danach bricht der Agent ab (`subtype: "error_max_budget_usd"`) | Gilt pro `query()`. Bei mehreren Runden nur das Restbudget mitgeben |
| `settingSources` | Welche Settings geladen werden (`user`, `project`, `local`) | Ohne Angabe wird **alles** geladen, auch deine `~/.claude`-Plugins und Hooks. `["project"]` lädt nur Projekt-Settings und CLAUDE.md, `[]` gar nichts |
| `model` | Welches Claude-Modell | Kleines Modell für einfache, grosses für schwierige Aufgaben |
| `systemPrompt` | Eigene Grundanweisungen | Für die Rolle des Agents |
| `mcpServers` | Eigene Tools über MCP anbinden | z. B. Datenbank, Jira, eigene API |

## Eigene Tools

Die eingebauten Tools reichen oft. Wenn dein Agent etwas Spezielles können muss
(z. B. «Frag die npm-Registry» oder «Lies ein Jira-Ticket»), baust du einen MCP-Server
oder ein eigenes Tool. Faustregel: **Erst mit Bash + Read probieren.** Ein eigenes Tool
lohnt sich, wenn der Agent dieselbe Sache immer wieder umständlich mit Bash macht.

## Kosten im Griff behalten

- `total_cost_usd` aus der `result`-Nachricht immer anzeigen und speichern.
- `maxTurns` begrenzen (upgrade-agent: 60 pro Runde).
- `maxBudgetUsd` setzen (upgrade-agent: `--budget`, Standard 2 $ für den ganzen Lauf).
- Kontext klein halten: Fehlerausgaben kürzen (upgrade-agent schneidet bei 12'000 Zeichen ab).
- Zum Testen kleine Upgrades nehmen (eine Version statt zehn).
