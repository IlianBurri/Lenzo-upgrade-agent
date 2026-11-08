# Ideen für später

Gedanken, die gerade nicht dran sind, aber wieder auftauchen sollen. Stand: 8. November 2026.
Jede Idee mit dem Moment, in dem sie sich lohnt.

## Start und Sichtbarkeit

**Lenzo in Verzeichnissen und auf Launch-Boards eintragen** (Anstoss: Beitrag über GrokBot)
Tools wie GrokBot tragen ein Produkt automatisch in viele Startup-Verzeichnisse ein. Bringt Backlinks und
ein paar Besucher, aber selten echte Nutzer, und danach kommen viele Angebote, für noch mehr Listen zu zahlen.
- **Wann:** Erst wenn Lenzo ohne Einladung offen ist, die Startseite Nutzer in Konten verwandelt und es
  einen klaren Preis gibt. Vorher landen Besucher nur auf der Warteliste.
- **Besser zuerst:** Ein gezielter Post auf Show HN und in r/javascript oder r/node, mit Demo-GIF eines
  echten Upgrades (zum Beispiel emberfall, three 0.170 auf 0.171).

**Repo-Checkliste für Open Source** (Anstoss: Beitrag «16 Fixes für ein Repo mit null Sternen»)
Das Haupt-Repo bleibt privat. Für die öffentliche Action `relvo-action` gilt die Liste trotzdem:
Demo-GIF im README, Installation in einem Schritt, Lizenz (MIT, vorhanden), «good first issue»-Labels.

## Betrieb und Kosten

**Server bei Oracle Cloud «Always Free»** (Anstoss: Beitrag über Oracles Gratis-Server)
Drei Server, zwei Datenbanken und 10 TB Traffic gratis, auch kommerziell nutzbar.
- **Heute nicht nötig:** Vercel und Supabase laufen, ohne dass wir Server pflegen. Das Dockerfile und die
  Caddyfile im Repo würden aber schon reichen, um Lenzo dort zu betreiben.
- **Wann prüfen:** Sobald Lenzo Geld verdient. Vercel Hobby erlaubt keine kommerzielle Nutzung, dann wären
  es Vercel Pro (rund 20 $ im Monat) oder ein eigener Server.
- **Haken:** Oracle verlangt eine Kreditkarte, holt ungenutzte Gratis-Server zurück, und die grossen
  ARM-Server sind oft ausgebucht. Updates, Backups und Sicherheit müssten wir selbst machen.

**Gratis-Modelle als Ersatz, wenn das Limit erreicht ist** (OmniRoute)
Abgelehnt. Der ganze Code ginge an wechselnde, teils unbekannte Anbieter. Für Lenzo selbst haben wir
schon eine saubere Lösung: Gemini, dann Groq, mit Credits (siehe `src/ai/`).

## Produkt

**Agent mit eigenem Computer, live zuschauen vom Handy** (Anstoss: GrokBot)
Der Agent arbeitet auf einem eigenen Linux-Desktop in einer VM. Man sieht im Browser oder am Handy live zu,
wie er klickt und tippt, und kann ihm per Chat Anweisungen geben.
- **Gratis-Weg für später:** Ein Docker-Container mit leichtem Desktop (Xfce) und noVNC, die Ansicht im
  Dashboard eingebettet. Läuft auf dem eigenen Rechner oder dem Oracle-Always-Free-Server (siehe oben).
- **Heute schon nah dran:** Das Log jedes Laufs und der Verlauf im Chat zeigen live, was der Agent tut.
- **Wann:** Nach dem Chat-Builder (docs/chat-builder-plan.md), wenn die Vorschau steht.

**Lenzo für Software ohne Schnittstelle** (Anstoss: Beitrag über Cua Perception)
Cua erkennt Knöpfe und Felder auf dem Bildschirm, damit ein Agent alte Programme ohne API bedienen kann.
Für Lenzo heute nicht passend, weil Lenzo in Git-Repos arbeitet, nicht in Oberflächen.
- **Denkbar später:** Ein Lauf prüft nach dem Upgrade eine Web-App mit echten Klicks im Browser,
  zusätzlich zu den Tests. Dafür reicht aber Playwright, Cua wäre für Desktop-Programme.

**Läufe mit Lenzo-Credits statt eigenem Schlüssel**
Heute nur «Interesse melden» bei der Einrichtung, der Admin sieht die Zahl unter Einstellungen.
- **Nie** den eigenen Anthropic-Schlüssel als Secret in fremde Repos legen: Der Workflow gehört dem Nutzer,
  er könnte den Schlüssel ausgeben.
- **Bauen, wenn genug Interesse da ist:** Der Workflow schickt KI-Anfragen mit seinem Lauf-Token an Lenzo,
  Lenzo leitet sie mit dem eigenen Schlüssel an Anthropic weiter (ANTHROPIC_BASE_URL im Workflow),
  zählt die Tokens und zieht Credits ab. Ausgabenlimit beim Anbieter setzen.

**Bezahlte Pläne mit Stripe**
Vorbereitet: Pläne Free, Pro und Max, `setUserPlan` in `src/ai/credits.ts` ist die Stelle für den Webhook.
Vorher: Vercel Pro (siehe oben), Nutzungsbedingungen anwaltlich prüfen lassen, Preis auf der Startseite.

**Open Source**
Lenzo bleibt vorerst geschlossen. Wenn öffnen, dann unter AGPL, damit niemand Lenzo als eigenen Dienst
weiterverkauft, ohne den Code zu teilen. Vorher die Git-Geschichte erneut nach Schlüsseln durchsuchen.

## Arbeitsweise mit Claude Code

**Skill-Pakete** (Anstoss: Beiträge über gstack, Agent Skills, Matt Pococks Skills)
Alle drei decken dasselbe ab: planen, in Aufgaben zerlegen, testen, reviewen, ausliefern. Mehrere
gleichzeitig führen zu doppelten Befehlen wie zweimal `/code-review`. Entscheidung: ein Paket.
- **Gewählt:** Matt Pococks Skills, weil sie im offiziellen Plugin-Marktplatz von Anthropic liegen und
  `to-tickets` und `implement-spec` Arbeit in kleine Aufgaben zerlegen und parallel abarbeiten.
- **gstack (Garry Tan):** Nicht jetzt. Braucht Bun, baut einen eigenen Browser, aktualisiert sich bei jedem
  Start still selbst und will, dass Claude keinen anderen Browser mehr nutzt. Interessant, wenn wir im Team
  arbeiten, denn es hat einen Team-Modus.
