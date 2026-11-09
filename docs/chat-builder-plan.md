# Chat-Builder: Plan

Stand: 8. November 2026. Ziel: In einem Chat beschreiben, was man will, Lenzo baut daraus eine Website,
Web-App oder Mobile-App, zeigt sie live und stellt sie online. Der Unterschied zu anderen Buildern:
Die Upgrade-Runs halten jedes Projekt danach aktuell. Vorerst nur für den Admin, öffentlich nur die Warteliste.

Grundsätze: alles gratis (nur Free Tiers), bestehender Code wird ergänzt statt ersetzt, Texte ohne Fachjargon,
Deutsch und Englisch.

## Entscheidungen

| Thema | Entscheidung | Warum |
|---|---|---|
| Name | Lenzo | Seit November 2026 umbenannt |
| Warteliste | Formular ohne Konto (E-Mail, Name, «Was willst du bauen?») zusätzlich zur Anmeldung | Weniger Hürde |
| Spamschutz | Verstecktes Feld (Honeypot) und höchstens 5 Einträge pro Stunde je IP (gehasht) | Ohne Bezahldienst |
| Zugang zum Builder | Bestehendes System: Admin über `RELVO_OWNER_GITHUB`, später Haken «Builder» bei freigeschalteten Konten | Freischalten ohne Umbau |
| Stack neuer Projekte | Next.js + Tailwind | Vercel baut es direkt |
| Agent | Claude Agent SDK in den GitHub Actions des Projekt-Repos (schon gebaut, `relvo-action`) | Gratis-Minuten von GitHub |
| KI-Kosten | Für eigene Projekte das Claude-Abo (`CLAUDE_CODE_OAUTH_TOKEN`) als Secret im Projekt-Repo | Keine Kosten pro Nutzung |
| Kostenbremsen | Budget, Schritte und Runden pro Agent (vorhanden), Läufe pro Tag (vorhanden), neu: Summe pro Projekt und Tageslimit in Dollar | Bei API-Schlüssel |
| Versionen | Builder-Projekte: jede Chat-Nachricht ein Commit auf `main`. Bestehende Repos: Branch und Pull Request wie bisher | Einfach für Nicht-Entwickler |
| Live-Vorschau | Vorschau-Deploys von Vercel im rechten Fenster, hinter einer eigenen Schnittstelle (`PreviewProvider`) | Gratis, kein neuer Dienst, auch am Handy |
| Veröffentlichen | Vercel Hobby: privates GitHub-Repo pro Projekt, verbundenes Vercel-Projekt, `VERCEL_TOKEN` als Umgebungsvariable | Gratis für persönliche Projekte |
| Datenbank für Apps | Ein gemeinsames Supabase-Projekt «Lenzo Apps», ein Schema pro App | Free Tier hat nur 2 Projekte |
| Mobile | Zuerst Web-Version über Vercel mit QR-Code, Expo Go später im lokalen Modus | Expo-Server gehostet kostet |
| Updates übernehmen | Nur Builder-Projekte, Schalter pro Projekt, nur Patch-Updates mit grünem Build und Smoke-Test. Grössere: «Übernehmen» / «Später» | «Lenzo mergt nie» bleibt für fremde Repos |
| Upgrade-Checks | Bestehender täglicher Vercel-Cron | Gratis, schon da |

## Gratis-Dienste und ihre Grenzen

| Dienst | Wofür | Grenze (Free/Hobby) |
|---|---|---|
| Vercel Hobby | Lenzo selbst, Vorschau und Veröffentlichen der Projekte | Nur nicht-kommerziell, 100 Deploys pro Tag, 1 Cron pro Tag |
| Supabase Free | Lenzo-Daten, später Apps | 2 Projekte, 500 MB Datenbank, pausiert nach 7 Tagen ohne Nutzung |
| GitHub Free | Repos, Actions für den Agent | Private Repos 2000 Actions-Minuten pro Monat, öffentliche unbegrenzt |
| Clerk Free | Anmeldung | 10 000 aktive Nutzer pro Monat |
| Gemini / Groq Free | «Auftrag verbessern» | Tageslimits der Anbieter, Gemini darf Inhalte im Gratis-Tier nutzen |
| Claude-Abo | Agent für eigene Projekte | Zählt gegen das Abo-Limit, nur für eigene Nutzung |

## Phasen

**P1: Öffentliche Warteliste**
- Formular ohne Konto auf der Startseite, Spamschutz, Einträge in der bestehenden Datenbank.
- CSV-Export in der Admin-Ansicht.
- Startseite auf Englisch.
- Datenschutz um das Formular ergänzen.

**P2: Builder-Grundversion (nur Admin)**
- Projekt anlegen mit Vorlage «Website» (Next.js + Tailwind): privates GitHub-Repo, Workflow, Vercel-Projekt.
- Builder-Ansicht: Chat links, Vorschau rechts (Vercel-Vorschau), Umschalter Desktop/Tablet/Handy.
- Chat-Nachricht startet einen Lauf, der direkt auf `main` committet. Versionsverlauf aus den Commits.
- «Veröffentlichen» setzt die Produktions-Adresse. Projektliste mit Live-Adresse und letztem Deploy.
- Kostensumme pro Projekt, Tageslimit.

**P3: Bestehende Repos mit Vorschau**
- Vorschau-Deploy pro Branch, Änderungen weiter als Pull Request. Erledigt: «Bestehendes Repo im Builder öffnen» auf der Startseite, eigenes Vercel-Projekt «<name>-lenzo» nur für die Vorschau.

**P4: Upgrades im Builder**
- Builder-Projekte automatisch als Upgrade-Job registrieren.
- Patch-Updates automatisch übernehmen (Schalter), grössere mit «Übernehmen» / «Später».
- Zurück per Klick (vorheriger Live-Stand wird neu gebaut, der Code bleibt). Upgrade-Ereignisse im Chat-Verlauf. Erledigt.

**P5: Web-Apps mit Login und Datenbank**
- Vorlage Next.js + Supabase, eigenes Schema pro App im gemeinsamen Projekt. Gebaut, Einrichtung in [apps-supabase.md](apps-supabase.md).

**P6: Mobile**
- Vorlage Expo, Web-Version über Vercel mit QR-Code. Erledigt.

## Nächste Runde (Antworten vom 8. November 2026)

Reihenfolge nach Nutzen. Jeder Punkt wird einzeln gebaut, getestet und committet.

**1. Skills für den Builder (zuerst nur «UI-Design»)**
- Neuer Bereich «Skills» im Dashboard. Ein Skill ist eine Sammlung von Regeln, die der Agent bei jeder
  Nachricht mitbekommt (wie heute `BUILDER_INSTRUCTIONS` in `src/cloud/app.ts`).
- Erster Skill «UI-Design»: Abstände, Typografie, Farben, Komponenten, Responsiveness, professionelle
  Bildsprache. Inhalt in `src/cloud/skills/ui-design.md`, damit er sich ohne Code pflegen lässt.
- Schalter pro Skill: «Für alle Projekte» (Einstellung des Kontos) und pro Projekt «an», «aus» oder
  «wie Standard». Gespeichert in den Einstellungen und im Projekt (Repo.builder.skills).
- Beim Lauf: aktive Skills werden an die Anweisungen gehängt. Später weitere Skills (Barrierefreiheit, SEO,
  Texte) ohne neuen Code, nur neue Dateien.
- Test: Skill an/aus global und pro Projekt, Anweisungen im Lauf enthalten den Skill.

**2. OpenCode als weiterer Agent**
- Im Worker (`src/agent.ts`) ein dritter Anbieter neben Claude und Codex: OpenCode ohne Bildschirm
  (`opencode run`), Modell und Schlüssel aus dem Agent-Profil bzw. den Secrets des Repos.
- Vorher prüfen: aktuelle Installations- und Startbefehle, welche Umgebungsvariablen es liest.
- Action neu veröffentlichen (1.3.0), Tag v1 nachziehen (wie bei 1.2.0, Befehle für dich).
- Erst wenn ein echter Lauf mit OpenCode grün war: Logo ins Werkzeug-Band der Startseite.

**3. Dashboard: Chat als Startseite**
- Nach dem Login zuerst ein grosses Feld «Was willst du bauen?» (wie auf der Startseite), darunter die
  Builder-Projekte als Karten. Absenden legt ein neues Builder-Projekt an und schickt die erste Nachricht.
- Die bisherige Übersicht mit Statistiken bleibt als eigener Punkt «Upgrades» erreichbar.
- Nichts wird entfernt, nur neu angeordnet.

**4. VM auf Oracle Always Free (Vorbereitung)**
- Anleitung `docs/vm-oracle.md`: Konto, Server (ARM, Ubuntu), Docker, Desktop-Container «webtop» im Browser,
  Absicherung (nur über Tailscale, kein offener Port). Erledigt: [vm-oracle.md](vm-oracle.md).
- Die Einrichtung machst du mit der Anleitung (Kreditkarte nötig, Oracle belastet sie nicht im Free Tier).
- Danach im Builder ein Bereich «Agent zusehen», der den Desktop live zeigt. Erst bauen, wenn der Server läuft.

## Was später mit bezahlten Diensten anders wäre

- Vorschau in Sekunden statt Minuten (Cloud-Sandbox oder WebContainers mit Lizenz).
- Eigenes Supabase-Projekt pro App statt Schemas.
- Kommerzielle Nutzung: Vercel Pro.
- Läufe mit Lenzo-Credits statt eigenem Schlüssel (siehe `docs/ideen.md`).
