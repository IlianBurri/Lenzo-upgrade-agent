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
  Löschen mit `rm -rf` und Ähnliches fragt immer. Bei Codex gilt dasselbe (über `codex app-server`).
  Ausnahmen: eigene Regeln in Codex haben Vorrang (Lenzo weist darauf hin), und vor einer Websuche kann Codex nicht nachfragen.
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
- Verbindungen und MCP-Server in einem Bereich (Einstellungen → Verbindungen): Katalog mit 53 geprüften Apps nach Kategorien
  und Suche (Anmeldung per Klick nach dem MCP-Standard oder ohne Anmeldung), GitHub über die GitHub-Anmeldung,
  darunter deine Verbindungen mit Agenten-Zuweisung und «Eigener Server»
- Google (Gmail, Kalender, Drive) und Microsoft 365 (Outlook, Kalender, OneDrive) mit eigenem App-Zugang:
  Lenzo ist dafür selbst ein MCP-Server (lenzo-desktop --mcp google|microsoft), Mails nur als Entwurf, nie gesendet.
  Lenzos eigene App-IDs gehören nach desktop/src/oauthApps.ts, dann verbindet man mit einem Klick
- Kalender über den privaten iCal-Link (nur lesen): Knopf im Chat, {termine} in Aufträgen und Routinen
- Lenzo vom Handy (Einstellungen → Handy): eigener Telegram-Bot, gekoppelt mit Einmal-Code, nur dein Chat zählt.
  Freigaben mit Knöpfen, Ergebnisse (wenn Lenzo im Hintergrund ist), Aufträge an den Buddy, /status
- Eigene Agenten-Schleife über die API (apiAgent.ts, llm.rs): Anthropic, OpenAI, OpenRouter, Gemini und Ollama lokal.
  Werkzeuge Dateien lesen/schreiben/ändern, suchen, Befehle (mit Zeitgrenze), Webseiten. Gleiche Rechte, Freigaben,
  Protokoll und Gedächtnis wie bei Claude Code; Schlüssel bleiben im Schlüsselbund. Aufrufe, die kleine lokale Modelle
  als Text schreiben, werden erkannt
- Browser steuern (browsectl.rs): öffnen, lesen mit nummerierten Elementen, klicken, tippen, scrollen, zurück.
  Für API-Agenten als Werkzeuge, für Claude Code als MCP-Server «lenzo-browser» über eine lokale Brücke
  (nur 127.0.0.1, Schlüssel pro App-Start), läuft also über das Claude-Abo. Live-Leiste neben dem Chat mit
  «Übernehmen»/«Zurückgeben»; Kaufen, Senden, Anmelden und Löschen fragen immer, Passwort- und Kartenfelder nie
- 13 weitere Liquid-Glass-Hintergründe
- Einfach wie Apple: im Projektkopf vier Bereiche (Chat, Plan, Code, Browser), der Rest unter «Mehr»; Liquid Glass ist
  der Standard; Seitenleiste mit einem «+» statt drei Knöpfen; Chat-Kopf nur Name und Status (Modus, Rechte, Kosten
  beim Klick); Einstellungen wie die Systemeinstellungen mit Suche; Agent anlegen in zwei Schritten, Rest unter «Erweitert»
- Einrichtung beim ersten Start (Onboarding.tsx) wie bei einem neuen Mac: Nutzungsart (Programmieren, Recherche und
  Schreiben, Business), Aussehen mit Live-Vorschau, Name, Anbieter, Arbeitsweise, Buddy und vorgeschlagenes Team.
  Alles überspringbar; die Nutzungsart bestimmt die vier sichtbaren Bereiche im Projektkopf (usage.ts)
- Live-Team, Teil 1 (liveTeam.ts, LiveTeamPanel.tsx, desktop/relay): Team gründen, Einladungslink, Beitritt
  bestätigen, Mitglieder mit online/offline, Entfernen mit neuem Team-Schlüssel. Ende-zu-Ende verschlüsselt
  (ECDH P-256, AES-GCM), Schlüssel im Schlüsselbund, eigenes Relay ohne Speicher
- Live-Team, Teil 2 (liveShare.ts, RemoteChat.tsx): Agenten der anderen mit Status in der Seitenleiste («Live»),
  ihre Chats live mitlesen (nur lesen, ganzer Verlauf auf Anfrage)
- Live-Team, Teil 3 (liveChanges.ts, ChangesView.tsx): Branch und geänderte Dateien jeder Person live (mit dem Agenten,
  der sie geändert hat), Diffs auf Klick, Warnung oben im Projekt bei gleicher Datei, eigener Branch lenzo/<name> per
  Klick
- Live-Team, Teil 4 (coDoc.ts, CoEditor.tsx, Yjs): Plan, Gedächtnis und jede Datei im Code-Editor gemeinsam
  bearbeiten, mit Cursorn und Namen der anderen. Wer startet, ist Gastgeber und speichert automatisch (JSON nur, wenn
  gültig); wer mitmacht, übernimmt den Stand per Klick in die eigene Datei. Einladung erscheint in der Seitenleiste
- Routinen (routine.rs, routine.ts, Routines.tsx): im Lenzo-Browser aufzeichnen (Seiten, Klicks, Eingaben, Auswahl),
  Schritte prüfen, Eingaben zu Feldern machen ({monat}), speichern, abspielen. Agenten haben browser_routines und
  browser_routine (Abspielen fragt immer). Passwörter und Kartendaten werden nie aufgezeichnet: beim Abspielen wartet
  Lenzo, bis du sie selbst eingegeben und zurückgegeben hast

- Wissen, Schritt 1 (wiki.rs, wiki.ts, WissenView.tsx, WikiEditor.tsx): persönliches Wiki wie Obsidian im Ordner
  ~/Lenzo Wissen (Markdown, Bilder in _anhaenge, Papierkorb). Editor wie Notion (Milkdown Crepe), [[Links]] mit
  Rückverweisen, Suche, Umbenennen zieht Links mit. Nur lokal; in Entwickler-Builds an, sonst unter Einstellungen.
  Als Nächstes: Tickets mit Board, Roadmap, Kontakte, Werkzeuge für Agenten

## Als Nächstes (Reihenfolge)

1. **GitHub ausprobieren.** Anmelden per Knopfdruck ist gebaut: Browser öffnet GitHub, nach «Authorize» ist Lenzo verbunden.
   Braucht eine GitHub-OAuth-App (Callback-URL `http://127.0.0.1/callback`) und in Vercel
   `LENZO_DESKTOP_GITHUB_CLIENT_ID` und `LENZO_DESKTOP_GITHUB_CLIENT_SECRET`. Danach im echten Konto testen.
2. **Lenzos eigene App-Zugänge anlegen** (Google, Microsoft) und in oauthApps.ts eintragen, dann mit echten Konten testen.
   Ohne Registrierung per Klick und deshalb noch draussen: Slack, Discord, HubSpot, Box, Asana.
3. **Mehr Messenger:** Discord, Slack, Signal, WhatsApp (nur offiziell), iMessage später.
4. **Cloud** für Agenten, die bei geschlossener App weiterarbeiten.

## Offene Fragen

1. Wer zahlt die Modelle bei Cloud-Entwicklung später?
2. Sollen Freigaben auch per Benachrichtigung des Systems kommen, wenn die App im Hintergrund ist?
