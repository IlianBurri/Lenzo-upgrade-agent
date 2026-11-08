# Sicherheit

## Lücke melden

Schreib an **lenzoupgrade.ai@gmail.com**, Betreff «Sicherheit». Bitte nicht als öffentliches Issue.
Du bekommst innerhalb von 7 Tagen eine Antwort.

## Wie Lenzo mit Geheimnissen umgeht

- **Schlüssel für den Agent** (Anthropic, OpenAI): Werden im Browser eingegeben, auf dem Server mit dem
  öffentlichen Schlüssel deines Repos verschlüsselt (libsodium sealed box) und direkt als GitHub-Secret
  angelegt. Lenzo speichert und protokolliert sie nie. Siehe `src/cloud/secrets.ts`.
- **GitHub-Zugriff:** Das Token verwaltet Clerk. Lenzo holt es pro Anfrage und speichert es nicht.
- **Workflows:** Melden sich mit dem OIDC-Token von GitHub. Ein Lauf wird nur einmal und nur an genau
  das Repo und die Workflow-Datei freigegeben, für die er angelegt wurde. Siehe `src/cloud/actions.ts`.
- **Pull Requests:** Lenzo pusht nur auf eigene Branches (`upgrade/…`, `relvo/…`) und mergt nie selbst.
- **KI-Funktionen:** Protokolliert werden nur Anbieter, Modell, Tokens und Status, nie Inhalte.
- **Server-Schlüssel** liegen nur als Umgebungsvariablen bei Vercel, nie im Repo. `.env*` ist ignoriert.

## Geprüft

Die gesamte Git-Geschichte wurde am 8. November 2026 nach Schlüsselmustern (Anthropic, OpenAI, GitHub,
Clerk, Stripe, Google, Groq, Datenbank-Adressen, private Schlüssel) durchsucht. Gefunden wurde nur ein
absichtlich falscher Testwert in `test/cloud.test.ts`.
