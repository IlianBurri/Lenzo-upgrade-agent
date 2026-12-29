<div align="center">

<img src="web/public/icon.svg" width="56" alt="" />

**Deutsch** · [English](README.en.md) · [中文](README.zh-CN.md)

# Lenzo

**Deine Agenten arbeiten. Du entscheidest.**

Ein Team aus KI-Agenten für deine Projekte, als Desktop-App und im Terminal.<br />
Läuft mit deinem eigenen Abo von Claude Code oder Codex. Lenzo speichert keine Schlüssel.

[Website](https://lenzo.fun) · [Apache-2.0](LICENSE) · [Im Terminal installieren](#im-terminal) · [Aufbau](#aufbau) · [Mitmachen](#mitmachen)

</div>

<br />

## Was Lenzo macht

- **Ein Team statt eines Chats.** Buddies sind Agenten mit Name, Rolle, Rechten und Modell. Ein Manager pro
  Projekt verteilt Aufträge an die anderen und bekommt die Ergebnisse zurück.
- **Drei Stufen für jede Handlung.** Lesen ist frei. Ändern folgt den Rechten des Agenten. Wichtiges wie
  `git push`, `rm -rf`, `sudo` oder ein Deploy fragt immer, egal welche Rechte gelten.
- **Jeder Agent in eigener Arbeitskopie.** Agenten arbeiten in eigenen Git-Worktrees und überschreiben sich
  nichts. Du siehst den Vergleich und übernimmst ganz oder gar nicht. Bei einem Konflikt bleibt dein Projekt unberührt.
- **Geprüftes Ergebnis.** Ist ein Agent fertig, führt Lenzo die Tests selbst aus, statt dem Agenten zu glauben.
- **Ein Feld, jeder Schritt sichtbar.** In der Desktop-App schreibst du, was du willst. Lenzo wählt den Agenten oder
  schlägt einen Plan vor, und jeden Schritt kannst du öffnen und nachlesen.
- **Ausprobieren vor dem Übernehmen.** Starte die App aus der Kopie des Agenten, oder lass einen anderen Agenten
  sie durchklicken, mit einem Bild zu jedem Schritt.
- **Vom Handy aus weiterbauen.** Eine Seite im Browser verbindet dein Handy verschlüsselt mit Lenzo auf dem Laptop. Den
  kleinen Vermittler dafür betreibst du im Moment selbst: [so geht es](desktop/relay/README.md#handy-seite).
- **Skills und Gedächtnis.** Anleitungen im offenen Format `SKILL.md` und Notizen pro Projekt gehen in jede
  Sitzung. Agenten schlagen neue Skills vor, gespeichert wird erst nach deinem OK.
- **Dein Abo, deine Daten.** Claude Code und Codex laufen mit deinem eigenen Konto auf deinem Rechner.

## Im Terminal

```bash
curl -fsSL https://lenzo.fun/install.sh | sh
```

Braucht Node 20 und Claude Code oder Codex. Das Skript lädt eine einzelne Datei, prüft ihre Prüfsumme und legt
`lenzo` in `~/.local/bin` an, ohne Administratorrechte. Nochmal ausführen aktualisiert. [Skript ansehen](web/public/install.sh).

```bash
cd mein-projekt
lenzo
```

Lieber im Browser? `lenzo web` öffnet dieselben Agenten als Webseite: links das Team, in der Mitte der Chat, Freigaben
mit einem Klick. Die Seite läuft nur auf deinem Rechner (127.0.0.1) und lässt nur herein, wer den Link aus dem
Terminal hat. Andere Adresse mit `--port`, ohne Browser mit `--no-open`.

**Container-Modus (neu, noch wenig erprobt).** Mit `lenzo --sandbox` (auch `lenzo web --sandbox`) läuft Claude Code in
einem Docker- oder Podman-Container und sieht nur die Arbeitskopie des Agenten. Dein Home-Ordner, deine Schlüssel und
dein Checkout sind unsichtbar, das Git-Verzeichnis ist schreibgeschützt (Lenzo committet beim Übernehmen selbst), und
Testläufe laufen im Container ohne Netzwerk. Einrichten:

```bash
lenzo sandbox build    # baut das Image mit Claude Code, einmalig
lenzo sandbox login    # meldet Claude Code im Container an, getrennt von deiner eigenen Anmeldung
lenzo --sandbox
```

Das schützt nicht vor dem Netzwerk (die KI braucht es) und nicht vor dem, was in der Arbeitskopie selbst passiert.
Codex läuft ohnehin in der eingeschränkten Codex-Sandbox.

| Eingabe | Was passiert |
|---|---|
| `@Rita schau dir die Tests an` | Nachricht an einen Buddy |
| `Tab` | Dashboard, Sitzungen nebeneinander, eine im Fokus |
| `j` / `n` / `i` | Freigabe erlauben, ablehnen, für die Sitzung immer |
| `/diff Tom`, `/übernehmen Tom` | Arbeit eines Buddys ansehen und in deinen Branch mergen |
| `/skills`, `/hilfe` | Skills und alle Befehle |

Buddies liegen in `.lenzo/agents/*.json` (Projekt) und `~/.lenzo/agents/` (eigene), das Gedächtnis in
`.lenzo/memory.md` und `~/.lenzo/memory.md`.

## Desktop-App

Lenzo Desktop ist eine [Tauri](https://tauri.app)-App mit Rust-Backend und React-Oberfläche, für Linux, Windows und macOS.

```bash
cd desktop
npm ci
cargo tauri dev
```

Dafür braucht es Rust und die [Voraussetzungen von Tauri](https://tauri.app/start/prerequisites/). Installer
baut der Ablauf [installer.yml](.github/workflows/installer.yml) auf GitHub.

## Aufbau

| Ordner | Was drin ist |
|---|---|
| [`desktop/`](desktop) | Lenzo Desktop: Oberfläche in `src/`, Rust-Backend in `src-tauri/` |
| [`harness/`](harness) | Lenzo im Terminal: Kern ohne Oberfläche (`src/core/`), Ink-Oberfläche (`src/tui/`) und `lenzo web` (`src/web/`) |
| [`web/`](web) | Website (`src/site/`) und Web-App auf lenzo.fun |
| [`src/`](src), [`api/`](api) | Upgrade-Agent und Cloud-Backend, siehe [docs/upgrade-agent.md](docs/upgrade-agent.md) |
| [`test/`](test) | Tests für Backend, Rechte und Desktop-Logik |
| [`docs/`](docs) | Anleitung zum Bauen eigener Agents, Pläne, Hosting |

Die Regeln für die drei Stufen stehen an einer Stelle: [`desktop/src/permissions.ts`](desktop/src/permissions.ts).
Desktop-App und Terminal benutzen dieselbe Datei.

## Mitmachen

```bash
npm ci
npm run typecheck
npm test
```

Für das Terminal: `cd harness && npm ci && npm test`, zum Ausprobieren `npm run dev`. Tests laufen mit
Fake-Agenten, nie mit echten Konten. GitHub prüft jeden Pull Request mit [pruefung.yml](.github/workflows/pruefung.yml).

Sicherheitslücken bitte nicht als Issue melden, sondern wie in [SECURITY.md](SECURITY.md) beschrieben.

## Lizenz

[Apache License 2.0](LICENSE). Du darfst Lenzo benutzen, ändern und weitergeben, auch kommerziell. Behalte dabei
den Lizenztext und die Hinweise in [NOTICE](NOTICE) bei und kennzeichne, was du geändert hast.
