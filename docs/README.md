# Anleitung: KI-Agents bauen (am Beispiel Relvo)

Eine praktische Anleitung, wie man eigene KI-Agents baut, die echte Arbeit erledigen,
geschrieben anhand von Relvo in diesem Repo.

| Kapitel | Inhalt |
|---|---|
| [1. Was ist ein Agent?](01-was-ist-ein-agent.md) | Die Schleife, die 4 Bausteine, wann sich ein Agent lohnt |
| [2. Architektur](02-architektur.md) | Fester Rahmen + flexibler Kern, 5 Regeln, wiederverwendbare Muster |
| [3. Claude Agent SDK](03-claude-agent-sdk.md) | `query()`, Nachrichten, Optionen, Kosten |
| [4. Prompts](04-prompts.md) | Aufbau einer Arbeitsanweisung, Tipps, Prompts testen |
| [5. Sicherheit](05-sicherheit.md) | Prompt Injection, Rechte, Geheimnisse, Kundendaten |
| [6. Testen & Messen](06-testen.md) | Test-Set, Kennzahlen, Messtabelle |
| [7. Eigenen Agent bauen](07-eigenen-agent-bauen.md) | Wochenend-Rezept + typische Probleme |
| [8. Vom Tool zum Produkt](08-vom-tool-zum-produkt.md) | Roadmap, GitHub Action, Warteliste, Interviews, Rechtliches |
| [9. Dauerhaft laufen lassen](09-hosting.md) | Docker, eigener Server mit HTTPS oder Tailscale, Login, Handy |

Vorlage zum Kopieren: [`examples/agent-template.ts`](../examples/agent-template.ts)
