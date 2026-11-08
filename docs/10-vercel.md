# 10. Lenzo auf Vercel mit Clerk

Damit läuft Lenzo ohne eigenen Server: Du meldest dich im Browser mit GitHub an, wählst
ein Repo, und am Ende eines Laufs liegt ein Pull Request auf GitHub. Das Repo von Lenzo
selbst kann privat bleiben, Vercel baut es, Besucher sehen nur die fertige Seite.

## So greift es ineinander

```
Browser (Dashboard)  ──Clerk-Token──▶  Vercel Function (api/main.ts)  ◀──▶  Postgres
                                            │  ▲
                        startet Sandbox     │  │  Log und Ergebnis per HTTP
                                            ▼  │
                                       Vercel Sandbox: Repo + Worker + Agent
```

- **Clerk** prüft, wer du bist. **`RELVO_OWNER_GITHUB`** ist der Admin: dieses GitHub-Konto kommt
  immer rein. Alle anderen landen auf der Warteliste, bis der Admin sie unter *Einstellungen → Warteliste*
  freischaltet. Ohne den Wert kommt niemand rein.
- **Getrennte Daten:** Jedes Konto sieht nur seine eigenen Repos, Agents, Jobs, Läufe und Einstellungen.
  Freigeschaltete Konten laufen in ihren eigenen GitHub Actions mit ihrem eigenen Schlüssel, die Sandbox
  mit dem Agent-Zugang des Servers bleibt dem Admin vorbehalten.
- **Anmeldung mit Google:** In Clerk unter *Configure → SSO connections* Google einschalten. Wer sich so
  anmeldet, verbindet GitHub danach im Dashboard über «GitHub verbinden».
- Eine **Function** läuft nur Minuten, ein Lauf länger. Darum startet sie eine **Sandbox**, eine
  eigene VM für genau diesen Lauf. Die meldet sich mit einem Token zurück, das nur für diesen Lauf gilt.
- **Ergebnis:** Grüne Läufe werden ein Pull Request, rote ein Entwurf. Gemergt wird nur von dir.

## Was du brauchst

| Dienst | Wofür | Kosten |
|---|---|---|
| Vercel (Hobby) | Hosting, Sandbox, Cron | gratis: 5 CPU-Stunden Sandbox pro Monat, danach pausiert |
| Clerk | Anmeldung | Gratis-Plan reicht für eine Person |
| Postgres (Supabase oder Neon) | Daten | Gratis-Plan reicht |
| Anthropic | Der Agent selbst | API-Key nach Verbrauch, oder dein Abo-Token (nur für dich) |

## Einrichten

### 1. Clerk

1. Auf [clerk.com](https://clerk.com) eine Anwendung anlegen und bei den Anmeldearten nur **GitHub** aktivieren.
2. Unter **SSO connections → GitHub** eine eigene OAuth-App hinterlegen (**Use custom credentials**).
   Die Callback-URL zeigt Clerk an. Die OAuth-App legst du auf GitHub unter
   Settings → Developer settings → OAuth Apps an.
3. Bei der GitHub-Verbindung den Scope **`repo`** ergänzen. Ohne ihn sieht Lenzo keine privaten Repos und
   kann keine Pull Requests öffnen.
4. Schlüssel kopieren: `VITE_CLERK_PUBLISHABLE_KEY` und `CLERK_SECRET_KEY`.

Der Scope `repo` gilt für alle deine Repos. Deshalb bekommt der Agent dieses Token nie, siehe unten.

### 2. Postgres

Projekt bei Supabase oder Neon anlegen und die **Pooler-Adresse** als `DATABASE_URL` kopieren.
Die Tabellen legt Lenzo beim ersten Aufruf selbst an, mit aktivierter Row Level Security und ohne
Regeln: Über die öffentliche API des Anbieters ist nichts lesbar, nur Lenzo selbst kommt an die Daten.

### 3. Vercel

1. Das GitHub-Repo in Vercel importieren. `vercel.json` liefert die Einstellungen.
2. Unter **Settings → Environment Variables** setzen:

| Variable | Wert |
|---|---|
| `VITE_CLERK_PUBLISHABLE_KEY` | aus Clerk, wird beim Bauen eingesetzt |
| `CLERK_SECRET_KEY` | aus Clerk |
| `RELVO_OWNER_GITHUB` | dein GitHub-Benutzername |
| `DATABASE_URL` | aus Schritt 2 |
| `ANTHROPIC_API_KEY` | von console.anthropic.com |
| `CRON_SECRET` | langer Zufallswert (`openssl rand -hex 32`) |
| `RELVO_PUBLIC_URL` | optional, Standard ist die Produktionsadresse von Vercel |
| `RELVO_SANDBOX_ALLOW` | optional, weitere Hosts für die Sandbox, kommagetrennt |

Statt `ANTHROPIC_API_KEY` geht `CLAUDE_CODE_OAUTH_TOKEN` aus `claude setup-token`, aber nur, solange
ausschliesslich du Lenzo benutzt.

3. Deployen, die Adresse öffnen, mit GitHub anmelden, unter **Repos** ein Repo wählen.

Prüfe, dass die Produktionsadresse **nicht** hinter Vercel Authentication liegt. Sonst erreichen die
Rückmeldungen der Sandbox den Server nicht, und Läufe enden mit einem Zeitlimit.

## Läufe in GitHub Actions statt in der Sandbox

Ein Repo mit der Datei `.github/workflows/relvo.yml` läuft in seinen eigenen GitHub Actions:
mit den Actions-Minuten und dem KI-Schlüssel des Repos. Dich kostet das nichts, und die Sandbox-Stunden
bleiben frei. Repos ohne die Datei laufen weiter in der Vercel Sandbox.

1. In Clerk bei der GitHub-Verbindung zu `repo` den Scope **`workflow`** ergänzen, dann einmal ab- und
   wieder anmelden. Ohne ihn darf Lenzo keine Workflow-Dateien vorschlagen.
2. Im Dashboard unter **Repos** auf **In GitHub Actions einrichten** klicken. Lenzo öffnet einen PR mit der Datei.
3. Den PR mergen und im Repo unter Settings → Secrets and variables → Actions einen Schlüssel hinterlegen:
   `ANTHROPIC_API_KEY`, `CLAUDE_CODE_OAUTH_TOKEN` oder `OPENAI_API_KEY`.

Der Workflow benutzt die öffentliche Action [`IlianBurri/relvo-action@v1`](https://github.com/IlianBurri/relvo-action).
Sie wird mit `node scripts/build-action.mjs` aus diesem Repo gebaut (Ausgabe in `dist-action/`).

So weist sich ein Lauf aus: Lenzo startet den Workflow nur mit der Lauf-Nummer. Der Workflow holt sich bei
GitHub ein signiertes OIDC-Token für die Lenzo-Adresse und tauscht es gegen Auftrag und Lauf-Token. Lenzo
prüft Signatur, Repo und Workflow-Datei und gibt jeden Lauf nur einmal frei. Gepusht wird in einem eigenen
Schritt nach dem Agent, mit dem kurzlebigen `GITHUB_TOKEN` des Workflows. Den PR öffnet Lenzo mit deinem
Zugang, damit die CI des Repos darauf läuft.

## Sicherheit

Der Agent führt Befehle aus und liest fremde Texte wie Release Notes. Darum ist er eingegrenzt:

- **Eigene VM pro Lauf**, danach gestoppt.
- **Das GitHub-Token sieht der Agent nie.** Beim Klonen ist es dabei und wird entfernt, bevor der Agent
  startet. Gepusht wird erst nach dem Lauf, mit dem Token nur für diesen einen Befehl, ohne Git-Hooks
  und mit fester Zieladresse.
- **Netz nur auf Liste:** npm, GitHub, Anthropic, OpenAI und deine Lenzo-Adresse.
- **Angaben aus der Sandbox gelten als unsicher:** Branch-Namen und Status werden geprüft.

Eine Grenze bleibt: Der **Anthropic-Schlüssel** muss in der Sandbox liegen, der Agent könnte ihn also
lesen. Die Netz-Liste erschwert das Abfliessen, verhindert es aber nicht ganz, denn GitHub steht auf der
Liste. Setze deshalb in der Anthropic-Konsole ein Ausgabenlimit für diesen Schlüssel.

## Grenzen gegenüber dem lokalen Betrieb

- **Zeitpläne:** Der Hobby-Plan erlaubt einen Cron-Lauf pro Tag. Lenzo prüft um 05:00 UTC, was fällig ist.
  «Alle 6 Stunden» läuft also höchstens täglich, Uhrzeiten gelten als UTC.
- **Laufzeit:** höchstens 40 Minuten pro Lauf (Hobby-Limit der Sandbox: 45).
- **Veraltete Pakete:** Die Liste liest nur die `package.json` im Wurzelordner. Ein Lauf selbst sieht das ganze Monorepo.
- **Nutzung:** Die Seite zeigt nur Läufe von Lenzo, keine Abo-Limits.
- **Pfade in Workflows:** Der Scope `repo` erlaubt keine Änderungen an `.github/workflows`. Betrifft ein
  Upgrade solche Dateien, schlägt der Push fehl.
- **Checks mit Browser** (Playwright) brauchen zusätzliche Hosts in `RELVO_SANDBOX_ALLOW`.

Lokal entwickeln geht weiter wie bisher: Ohne `VITE_CLERK_PUBLISHABLE_KEY` bleibt alles beim lokalen Modus.

## Stand

Automatisch getestet sind die API mit Ersatz für Sandbox und GitHub (`npm test`) und der echte Worker
gegen ein Test-Repo. **Noch nie gelaufen ist das Zusammenspiel mit echtem Clerk, echter Sandbox und
echtem Postgres.** Mach den ersten Lauf deshalb mit einem kleinen Paket in einem Test-Repo.
