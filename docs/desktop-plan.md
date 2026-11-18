# Lenzo Desktop: dein Team aus Agenten

Stand: 17. November 2026. Branch `redesign/glas-phase2`.

## Ziel

Eine Desktop-App, in der du mit einem Team aus Agenten arbeitest, wie mit Kollegen. Ein neues Projekt
startet mit einem Plan. Jeder Agent hat Rolle, Persönlichkeit und klare Rechte, wichtige Schritte landen
als Freigabe bei dir. Lenzo soll das werden, was OpenClaw nie war: einfach einzurichten, ohne Terminal,
sicher durch Rechte und Freigaben, und nachvollziehbar.

## Entschieden

- **Desktop bleibt Tauri.** Die App greift direkt auf Dateien, Terminal und Git zu.
- **Agenten laufen über die CLIs** (Claude Code, Codex) mit dem Abo des Nutzers. API-Schlüssel liegen im Schlüsselbund.
- **Planung nur für neue Projekte.** Bestehende Repos öffnen ohne Plan. Der Plan liegt als `.lenzo/bauplan.md` im Projekt.
- **Neues Projekt ohne Ordnerwahl:** startet als Entwurf im Datenordner der App, der Ort kommt mit «Speichern unter».
- **Rechte pro Agent** (Dateien, Befehle, Web, Apps: Nein, Fragen, Ja). Claude Code fragt die App vor jedem Werkzeug
  (`--permission-prompt-tool stdio`), Lenzo entscheidet oder zeigt eine Freigabe. Pushen, Veröffentlichen,
  Löschen mit `rm -rf` und Ähnliches fragt immer. Codex kann nicht nachfragen: dort wirkt «Fragen» wie «Nein».
- **«Dein Buddy»**: ein persönlicher Agent oben in der Seitenleiste, beim ersten Start eingerichtet.
- **Fenster statt Seiten** für Agenten-Chats, Bearbeiten und Einstellungen, mit verschwommenem Hintergrund.
- **Browser** als eigenes Fenster der App (eingebettete Webviews liegen unter Linux falsch).

## Fertig

- Chat mit Claude Code und Codex, Modellwahl, Dateien anhängen, Stopp, Denk- und Schreib-Animation, Status pro Agent
- Plan mit Knöpfen und KI-Vorschlag, danach als Markdown-Dokument mit KI-Überarbeitung
- Code-Reiter mit Dateibaum, Editor (bis 20 MB), Terminal, Icons nach Dateityp
- Jobs-Reiter (Aufträge, Warteschlange im Chat)
- Agenten: 10 Vorlagen mit Skills und Rechten, Teamkollegen-Assistent (Name, Bild, Vorlieben, Arbeitsweise)
- Rechte und Freigaben (Karten im Chat, Freigaben-Kasten in der Seitenleiste)
- Einstellungen: Allgemein, Aussehen, Konto, Anbieter, MCP-Server, Skills (auch Import aus `~/.claude`), Standard-Rechte, Tastenkürzel
- Entwürfe mit «Speichern unter», Browserfenster mit Verlauf
- Mehrere Projekte gleichzeitig offen, jedes mit eigenem Team und eigenen laufenden Agenten (Strg+Tab wechselt)
- Buddy als Manager: schlägt Aufträge an Spezialisten im Projekt-Team vor, Ergebnis kommt zurück
- Agenten-Fenster mit Leseansicht rechts: die Seiten, die der Agent geöffnet hat
- Aussehen wie bei Hermes: 8 Stile, Farbwelten, eigene Akzentfarbe, Schrift, Ecken, Dichte, Glas, Seitenleiste, Bewegung
- Planung: Katalog mit über 100 Techniken nach Gruppen, mehr Knöpfe, Design und Qualität als Schritte,
  «Mit KI planen» als Interview mit Rückfragen, das den ganzen Plan schreibt
- Protokoll pro Projekt (`.lenzo/protokoll.jsonl`, eigener Reiter mit Filtern und Kosten von heute), Tagesbudget pro Agent
- Routinen: Jobs täglich oder wöchentlich zu einer Uhrzeit, bei einem gewählten Agenten, verpasste Läufe werden nachgeholt
- Gedächtnis pro Projekt und Agent (`.lenzo/gedaechtnis.json`): Agenten merken sich selbst etwas, alles sichtbar und löschbar
- Eingabe als grosse Bubble mit «+» und Senden, Logo in der Seitenleiste
- Git-Reiter: Änderungen mit Diff, Branch anlegen und wechseln, Commit (auch mit KI-Nachricht), Push (nie auf main), Pull Request
- GitHub: Anmeldung im Browser per Code (Device Flow), Client-ID in den Einstellungen, Repos klonen («Von GitHub»)
- Verbindungen per Klick (Einstellungen → Verbindungen): Notion, Linear, Jira/Confluence, Sentry, Supabase, Vercel, Stripe.
  Anmeldung nach dem MCP-Standard (Discovery, Registrierung, PKCE, Antwort auf 127.0.0.1), Schlüssel im Schlüsselbund, wird erneuert
- Kalender über den privaten iCal-Link (nur lesen): Knopf im Chat, {termine} in Aufträgen und Routinen
- Lenzo vom Handy (Einstellungen → Handy): eigener Telegram-Bot, gekoppelt mit Einmal-Code, nur dein Chat zählt.
  Freigaben mit Knöpfen, Ergebnisse (wenn Lenzo im Hintergrund ist), Aufträge an den Buddy, /status

## Als Nächstes (Reihenfolge)

1. **GitHub ausprobieren.** Fertig gebaut, braucht noch die Client-ID einer GitHub-OAuth-App mit eingeschaltetem
   Device Flow (Einstellungen → GitHub erklärt die Schritte). Danach im echten Konto testen.
2. **Verbindungen testen und erweitern:** die Anmeldung mit einem echten Konto ausprobieren. Danach Kalender mit
   Schreibzugriff und Mail (Google und Microsoft erlauben keine Registrierung per Klick, das braucht eigene App-Zugänge),
   Slack (offizieller MCP-Server mit Anmeldung prüfen), Asana (ohne Registrierung per Klick).
3. **API-Agenten** mit eigener Werkzeug-Schleife (dort wirkt die Temperatur), OpenRouter, lokale Modelle.
4. **Cloud** für Agenten, die bei geschlossener App weiterarbeiten.

## Offene Fragen

1. Wer zahlt die Modelle bei Cloud-Entwicklung später?
2. Sollen Freigaben auch per Benachrichtigung des Systems kommen, wenn die App im Hintergrund ist?
