# Sicherheit

## Lücke melden

Schreib an **lenzoupgrade.ai@gmail.com**, Betreff «Sicherheit». Bitte nicht als öffentliches Issue.
Du bekommst innerhalb von 7 Tagen eine Antwort.

## Wie Lenzo mit Geheimnissen umgeht

- **Kein Server, keine Konten.** Desktop-App und Terminal laufen auf deinem Rechner und schicken Lenzo nichts.
- **Schlüssel** (Anthropic, OpenAI, Bots für Telegram, Discord, Slack) liegen im Schlüsselbund deines Systems,
  nie in Dateien im Projekt und nie im Repo. `.env*` ist ignoriert.
- **Claude Code und Codex** laufen mit deinem eigenen Konto. Lenzo sieht dein Passwort oder Token nie.
- **Drei Stufen für jede Handlung:** Lesen ist frei, Ändern folgt den Rechten des Agenten, Wichtiges wie
  `git push`, `rm -rf`, `sudo` oder ein Deploy fragt immer. Regeln in `desktop/src/permissions.ts`.
- **Eigene Arbeitskopien:** Agenten arbeiten in eigenen Git-Worktrees. In dein Projekt kommt eine Änderung
  erst, wenn du sie übernimmst.

## Geprüft

Die gesamte Git-Geschichte wurde am 9. Dezember 2026 nach Schlüsselmustern (Anthropic, OpenAI, GitHub, Slack,
AWS, Google, Stripe, Telegram, Vercel, Supabase, npm, private Schlüssel, JWTs) und nach `.env`- und
Schlüsseldateien durchsucht. Gefunden wurden nur absichtlich falsche Testwerte.
