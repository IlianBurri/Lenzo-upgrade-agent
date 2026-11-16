# Lenzo

**Planen wie ein AI-Engineer, Projekte managen mit Lenzo.**

- **Planen:** Im Bauplan entscheidest du Schritt für Schritt Problem, Kunden, Plattform, Budget,
  Aufbau, Stack und Hosting. Zu jedem Schritt zeigt Lenzo Optionen mit Begründung und Nachteil.
  Daraus entsteht ein `SKILL.md` (Claude Code) oder `AGENTS.md` (Codex, Cursor und andere),
  oder dein Agent holt sich den Bauplan per MCP direkt bei Lenzo. Gebaut wird mit deinem eigenen Agent.
- **Managen:** Lenzo baut Library-Updates **inklusive Breaking Changes** selbst ein, erledigt freie
  Aufträge und läuft nach Zeitplan. Dependabot erhöht nur die Versionsnummer, Lenzo liest die
  Release Notes, passt deinen Code an, lässt deine Checks laufen und bessert nach, bis alles grün ist.
  Am Ende steht ein Pull Request, gemergt wird nur von dir.

**Ausprobieren:** [lenzo.fun](https://lenzo.fun), im Browser, ohne Installation (zurzeit nur auf Einladung).

![Startseite von Lenzo](docs/assets/landing.jpg)

| Wo | Was |
|---|---|
| Web (Cloud) | Repo hinzufügen, «Einrichten» schlägt den Workflow per PR vor, Läufe laufen in deinen eigenen GitHub Actions. |
| Lokal (CLI und Dashboard) | `relvo three --repo ../emberfall --check "node scripts/smoke.mjs"`, siehe [Einrichten](#einrichten). |
| GitHub Action | [IlianBurri/relvo-action](https://github.com/IlianBurri/relvo-action), öffentlich, wird von «Einrichten» eingebunden. |

📚 **Anleitung zum Bauen solcher Agents:** [docs/README.md](docs/README.md) · 🔒 **Sicherheit:** [SECURITY.md](SECURITY.md) · ⚖️ **Lizenz:** [LICENSE](LICENSE)

## So funktioniert ein Upgrade

1. Er findet heraus, in welchen `package.json` das Paket steht und welche Version du hast.
2. Er holt die Release Notes zwischen alter und neuer Version (npm-Registry + GitHub-Releases).
3. Er erstellt einen eigenen Git-Branch `upgrade/<paket>-<version>`, deine `main` bleibt unberührt.
4. Er hebt die Version an und installiert.
5. Er lässt die Checks laufen, gibt die Fehler und das Changelog an Claude (Agent SDK) weiter, und Claude repariert den Code.
6. **Lenzo prüft selbst nochmal** (er glaubt dem Agent nicht einfach) und wiederholt das bis zu 3 Runden.
7. Am Ende schreibt er einen Report nach `.relvo/…md` und macht einen Commit.

## Einrichten

Voraussetzungen: Node 20+, Git und Zugang zu Claude, auf eine dieser zwei Arten:

- **Lokal zum Ausprobieren:** dein Claude-Code-Login (Pro/Max-Abo). Wenn `claude` auf dem
  Rechner angemeldet ist, nutzt das SDK diesen Login automatisch, ganz ohne API-Key.
  Es entstehen keine Zusatzkosten, aber der Lauf zählt gegen dein Abo-Limit. Die angezeigten
  Kosten sind dann nur ein geschätzter API-Gegenwert.
- **Für CI (GitHub Action) und alles, was andere benutzen:** ein Anthropic-API-Key
  (https://console.anthropic.com). Produkte für andere dürfen laut Anthropic keinen
  claude.ai-Login verwenden.

```bash
cd upgrade-agent  # Ordnername bleibt
npm install
npm run build
npm link            # danach gibt es den Befehl "relvo" überall
```

API-Key setzen (nicht nötig, wenn du den Claude-Code-Login nutzt). Ist er gesetzt, hat er Vorrang:
```bash
# Windows (PowerShell)
$env:ANTHROPIC_API_KEY="sk-ant-..."
# macOS/Linux
export ANTHROPIC_API_KEY="sk-ant-..."
```
Optional `GITHUB_TOKEN` setzen, damit GitHub dich beim Abrufen der Releases nicht drosselt.

> ⚠️ Der Agent darf Dateien ändern und Befehle ausführen, aber nur auf dem neuen Branch.
> Lass ihn nur auf **deine eigenen** Repos los und schau dir den Diff an, bevor du mergst.

## Testplan

### Test 1: EMBERFALL (Three.js 0.170.0 → neueste)

EMBERFALL hat keine Tests, deshalb gibt es zuerst einen Smoke-Test, der das Spiel
im Browser öffnet und auf Fehler prüft:

```bash
cd ../emberfall
mkdir scripts
cp ../upgrade-agent/examples/emberfall-smoke.mjs scripts/smoke.mjs
npm install --save-dev playwright
npx playwright install chromium
node scripts/smoke.mjs        # muss VOR dem Upgrade ✅ zeigen!
git add -A && git commit -m "test: smoke test"
```

Dann zuerst ohne Änderungen schauen, was kommt:
```bash
relvo three --repo ../emberfall --check "node scripts/smoke.mjs" --dry-run
```
Und dann wirklich:
```bash
relvo three --repo ../emberfall --check "node scripts/smoke.mjs"
```
Danach `npm start` und eine Runde **selbst spielen**. Der Smoke-Test findet Abstürze,
aber keine Grafikfehler (z. B. falsche Farben oder Licht).

**Tipp:** Fang mit einem kleinen Schritt an (`relvo three 0.171.0 …`) und
mach erst danach den grossen Sprung auf die neueste Version.

### Test 2: Hoverwing (pnpm-Monorepo)

Hier erkennt der Agent die Checks automatisch (`typecheck`, `lint`, `test`, `build`).
Gute erste Kandidaten sind Pakete mit vielen Breaking Changes, z. B. `openai`, `zod`
oder `@modelcontextprotocol/sdk`:

```bash
relvo openai --repo ../Hoverwing-Agent-First-IDE --dry-run
relvo openai --repo ../Hoverwing-Agent-First-IDE
```
E2E-Tests (`test:e2e`) laufen nicht automatisch mit. Starte sie danach von Hand.

### Was du notieren solltest (für später, Warteliste/Pitch)

Für jedes Upgrade: Wie lange hätte es von Hand gedauert, wie lange hat der Agent gebraucht,
was hat er gekostet, und hat es geklappt? Genau diese Zahlen brauchst du später für die
Landingpage («Three.js-Upgrade in 4 Minuten statt 2 Stunden»).

## Optionen

| Option | Bedeutung |
|---|---|
| `--repo <pfad>` | Projektordner (Standard: aktueller Ordner) |
| `--check "<befehl>"` | Eigener Check, mehrfach möglich |
| `--rounds <n>` | Max. Nachbesserungs-Runden (Standard 3) |
| `--model <name>` | Claude-Modell |
| `--budget <usd>` | Max. Kosten für den ganzen Lauf in Dollar (Standard 2) |
| `--worktree` | In eigenem Git-Worktree arbeiten, dein Checkout bleibt unberührt |
| `--dry-run` | Nur Changelog holen, nichts ändern |
| `--no-commit` | Nicht automatisch committen |

Als Version geht auch `next` (nur bis zur nächsten Version, z. B. `relvo three next`).

## Weboberfläche

```bash
npm run build           # einmal, baut auch die Oberfläche
relvo serve     # oder: npm run serve
```

Dann http://localhost:4317 öffnen. Dort kannst du:

- **Repos** eintragen (Ordner mit Git + package.json), Checks festlegen und veraltete Pakete sehen
- **Agents** anlegen: Profile mit Modell, Budget, Runden, erlaubten Tools und Zusatzanweisungen
- **Jobs** mit Zeitplan anlegen (täglich, wöchentlich, alle N Stunden): bestimmte Pakete oder «alle veralteten»
- **Läufe** live verfolgen (Log), danach Report, Diff und Release Notes ansehen, Läufe abbrechen
- **Messungen kopieren**: Zeilen im Format von `docs/messungen.md`

Wichtig zu wissen:

- Jeder Lauf arbeitet in einem **eigenen Git-Worktree** und zweigt vom gerade ausgecheckten Branch ab.
  Ungespeicherte Änderungen in deinem Checkout stören nicht und werden nie angefasst.
  Der Branch `upgrade/…` bleibt im Repo, gemergt wird nur von dir.
- Es läuft immer nur **ein Lauf gleichzeitig**, weitere warten in der Warteschlange.
- Geplante Jobs laufen nur, **solange `serve` läuft**. Verpasste Termine werden beim Start einmal nachgeholt.
- Daten (Repos, Agents, Jobs, Läufe, Logs) liegen in `~/.relvo/`, nicht in deinen Projekten.
  Anderer Ort: `RELVO_HOME=/pfad relvo serve`.
  Wer schon Daten im alten Ordner `~/.upgrade-agent/` hat (Name vor Relvo), behält ihn, bis `~/.relvo/` existiert.
- Der Server hört nur auf `127.0.0.1` und lehnt Anfragen von anderen Webseiten ab, denn der Agent darf
  in deinen Repos Befehle ausführen. Nicht ins Netz freigeben.

**Dauerhaft laufen lassen und vom Handy steuern** (eigener Server oder Gerät zu Hause mit Tailscale,
mit Passwort, Docker und HTTPS): siehe [docs/09-hosting.md](docs/09-hosting.md).

**Ohne eigenen Server, im Browser mit GitHub-Anmeldung und Pull Requests** (Vercel und Clerk): siehe [docs/10-vercel.md](docs/10-vercel.md).

Entwicklung an der Oberfläche: `npm run serve` und daneben `npm run dev:web` (Vite mit Hot Reload auf
Port 5173, leitet `/api` an den Server weiter).

## KI & Credits

Im Dashboard auf Vercel gibt es «Auftrag verbessern»: Eine KI formuliert einen vagen Auftrag klar und prüfbar, bevor der Lauf startet. Jede Anfrage kostet 1 Credit. Die Agent-Läufe selbst (Claude, Codex) kosten keine Credits.

**Ablauf:** Browser → `POST /api/ai/improve` → Anmeldung prüfen → Rate Limit → Credit atomar abziehen → KI-Anbieter → Antwort. Fallen alle Anbieter aus, wird der Credit zurückgebucht und es kommt «KI gerade ausgelastet». `GET /api/ai/credits` liefert Plan und Restguthaben. Die Schlüssel liegen nur auf dem Server.

### Einrichten

In Vercel unter *Settings → Environment Variables* (oder lokal in `.env`, Vorlage in `.env.example`):

| Variable | Wofür | Wo holen |
|---|---|---|
| `GEMINI_API_KEY` | Standard-Anbieter, Gratis-Tier | [Google AI Studio](https://aistudio.google.com/apikey) |
| `GROQ_API_KEY` | 1. Ersatz | [Groq Console](https://console.groq.com/keys) |
| `MISTRAL_API_KEY` | 2. Ersatz, optional (laut Stand 11/2026 kein Gratis-Plan mehr) | [Mistral Console](https://console.mistral.ai/api-keys) |
| `AI_PROVIDERS` | Reihenfolge, Standard `gemini,groq,mistral` | |
| `GEMINI_MODEL`, `GROQ_MODEL`, `MISTRAL_MODEL` | Modell überschreiben | Doku des Anbieters |

Standardmodelle (geprüft am 7.11.2026): `gemini-3.6-flash`, `llama-3.3-70b-versatile`, `mistral-small-latest`. Ein Anbieter ohne Schlüssel wird übersprungen. Bei 429, 5xx, 401/403, Zeitüberschreitung oder leerer Antwort kommt der nächste dran. Ohne jeden Schlüssel ist die Funktion im Dashboard ausgeblendet.

Die Tabellen `ai_accounts` und `ai_usage_log` legt Lenzo beim ersten Aufruf selbst an (mit Row Level Security).

**Datenschutz:** Im Gratis-Tier darf Google Anfragen zum Training nutzen. Im Dialog steht ein Hinweis dazu.

### Pläne und Limits ändern

Alles in [`src/ai/plans.ts`](src/ai/plans.ts):

- `PLANS`: Credits pro Monat (free 5, pro 40, max 150). Neue Credits gibt es am Monatsersten (UTC).
- `AI_LIMITS`: Eingabelänge (2000 Zeichen), Anfragen pro Minute (5), Antwortlänge, Zeitlimit pro Anbieter.

Plan eines Kontos wechseln: `setUserPlan(store, userId, plan)` in [`src/ai/credits.ts`](src/ai/credits.ts). Dort schliesst später der Stripe-Webhook an (TODO-Notiz in der Datei). Für bezahlte Abos braucht es vorher Vercel Pro, Hobby ist nur für nicht-kommerzielle Nutzung.

**Kosten pro Credit berechnen:** `ai_usage_log` enthält pro Anfrage Anbieter, Modell, Tokens und Status, aber keine Inhalte.

## Rückgängig machen

```bash
git checkout -                       # zurück auf deinen alten Branch
git branch -D upgrade/three-<version>  # Upgrade-Branch löschen (Name steht am Ende der Ausgabe)
```

## Nächste Schritte (Phase 2)

- [x] Lokale Weboberfläche mit Zeitplan, Agent-Profilen und Reports (`relvo serve`)
- [ ] GitHub Action: läuft wöchentlich und öffnet automatisch einen Pull Request
- [ ] Report als PR-Beschreibung
- [ ] Mehrere Pakete in einem Durchlauf
- [ ] Python/pip-Support
