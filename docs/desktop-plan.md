# Lenzo Desktop: Planen, dann mit deinem Agent bauen

Stand: 17. November 2026. Branch `redesign/glas-phase2`.

## Ziel

Eine Desktop-App, die wie Cursor oder Hermes funktioniert, aber mit einer Pflichtplanung vor dem Code.
Man verbindet seine eigenen Modelle, legt Agenten an (Modell, Temperatur, Rolle) und arbeitet an
lokalen Projekten. GitHub ist angebunden, damit man pushen kann. Cloud-Entwicklung im Web kommt später.

## Entschieden

- **Reihenfolge:** Planung zuerst, dann Agenten, dann GitHub, zuletzt Cloud.
- **Modelle:** eigene API-Schlüssel (Anthropic, OpenAI, OpenRouter, lokale Modelle). Lenzo hat keine Kosten pro Lauf.
- **Startseite:** zuerst auf das neue Produkt bringen. Stand: Hero und Story sind schon auf Planung ausgerichtet, Akzent Messing, Galerie entfernt.
- **Bestehende Basis:** `desktop/` ist eine Tauri-App mit Dateibaum, Editor (Monaco), Terminal (xterm) und Chat (Claude Code, Codex).

## Phasen

### Phase 1: Planung als Pflicht
- Ein neues Projekt startet im Bauplan (acht Schritte aus `src/cloud/blueprint.ts`: Idee bis Hosting).
- Solange der Bauplan nicht fertig ist, startet kein Agent. Ein Hinweis erklärt, warum.
- Der Bauplan wird im Projekt als `.lenzo/bauplan.md` gespeichert. Der Agent liest ihn bei jedem Lauf.
- Offen: Welche Schritte sind Pflicht, welche optional?

### Phase 2: Eigene Agenten
- Agenten mit Name, Modell, Temperatur, Rolle und erlaubten Werkzeugen.
- Schlüssel im Schlüsselbund des Betriebssystems (Tauri-Plugin), nie in einer Datei.
- Die Agenten arbeiten im lokalen Projektordner. Ausführung und Protokoll sind im Chat sichtbar.
- Offen: Welche Anbieter zuerst? Vorschlag: Anthropic und OpenAI, dann OpenRouter.

### Phase 3: GitHub
- Anmelden per GitHub, Repo verbinden, Branch anlegen, Commit und Push aus der App.
- Der Push läuft nur auf eigene Branches, nie direkt auf `main`.

### Phase 4: Startseite mit echtem Produkt
- Die Story-Szenen zeigen die echte Desktop-App statt Modellen.
- Neuer Abschnitt «Eigener Agent»: welche Modelle, welche Rollen.

### Phase 5: Cloud-Entwicklung (später)
- Agenten im Web an Repos arbeiten lassen. Offen: Sandbox, Kosten, Speicher, Anmeldung.

## Offene Fragen

1. Soll die Desktop-App weiter Tauri sein, oder reicht eine Web-App mit lokalem Server?
2. Wie sieht Pflicht-Planung aus, wenn ein bestehendes Repo geöffnet wird? (Bauplan nachträglich ausfüllen.)
3. Wer zahlt die Modelle bei Cloud-Entwicklung später?
