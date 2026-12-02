# Lenzo als Agent-Harness: Terminal zuerst

Stand 2. Dez. 2026. Lenzo wird wieder ein Harness, also das Programm um die Modelle herum: Es startet Agenten,
entscheidet über ihre Rechte, merkt sich Dinge und lässt mehrere Agenten zusammenarbeiten. Vorbilder sind
Freebuff (Apache-2.0, spezialisierte Agenten, parallele Sitzungen), Hermes Agent (MIT, Gedächtnis, Skills,
Gateway) und für die Übersicht im Terminal Agent Deck. Übernommen werden Ideen und, wo es passt, Code mit
Lizenzhinweis. Namen, Logos und Werbemodell nicht.

## Was Lenzo anders macht

- **Drei Stufen:** Lesen ist frei, Ändern folgt den Rechten des Buddys, Wichtiges (git push, rm -rf, sudo,
  Deploy) fragt immer. Regeln aus `desktop/src/permissions.ts`.
- **Buddies:** Agenten mit Name, Rolle, Farbe, Rechten, Anbieter und Modell. Gleiches Format wie in der IDE:
  `.lenzo/agents/<id>.json` im Projekt, eigene unter `~/.lenzo/agents/`.
- **Dein Abo:** Claude Code und Codex laufen mit dem Konto des Nutzers. Lenzo speichert keine Schlüssel.
- **Mehrere Sitzungen gleichzeitig**, umschaltbar zwischen Dashboard (alle Agenten als Liste mit Status) und
  Sitzungen (alle Verläufe nebeneinander), dazu eine Fokus-Ansicht für eine Sitzung.

## Aufbau

```
harness/
  src/core/     Kern ohne Oberfläche: Hub (alle Sitzungen), Buddies, Gedächtnis, Einstellungen
  src/tui/      Terminal-Oberfläche (Ink), nur Anzeige und Eingabe
  src/cli.tsx   Befehl «lenzo»
```

Der Kern meldet Änderungen als Ereignisse und nimmt Befehle an (senden, freigeben, stoppen). Die Oberfläche hält
keinen eigenen Zustand über Agenten. Damit kann später die Desktop-App denselben Kern benutzen.
Die Sitzungen für Claude Code und Codex kommen aus `ide/extension/src/claude.ts` und `codex.ts` und ziehen
später ganz in den Kern um.

## Schritte

1. **Kern:** Hub mit mehreren Sitzungen, Status pro Sitzung (arbeitet, wartet auf dich, fertig, Fehler),
   Freigaben nach den drei Stufen, Buddies laden, Kosten pro Sitzung.
2. **Terminal:** Dashboard, Sitzungen nebeneinander, Fokus. Eingabe mit `@name` an einen Buddy, Befehle
   `/neu`, `/ansicht`, `/buddies`, `/stop`. Freigabe mit j/n. Gewählte Ansicht bleibt gespeichert.
3. **Gedächtnis:** `.lenzo/memory.md` im Projekt und `~/.lenzo/memory.md` gehen in den Systemprompt.
   Danach Skills im offenen Format (SKILL.md) wie bei Hermes.
4. **Zusammenarbeit:** Dein Buddy verteilt Aufträge an andere Buddies (erledigt über `lenzo-auftrag`-Blöcke).
   Jeder Buddy arbeitet in eigenem Git-Worktree auf `lenzo/<id>` unter `~/.lenzo/worktrees/` (erledigt);
   der Agent ohne Rolle in deinem Checkout. `/diff`, `/übernehmen` (merge in deinen Branch, nur mit sauberem
   Checkout, bei Konflikt Abbruch) und `/aufräumen` (nur wenn nichts verloren geht).
5. **Später:** eigene Agenten-Schleife für API-Schlüssel, OpenRouter und Ollama, Gateway (Telegram, Discord),
   Desktop-App auf demselben Kern.

## Idee: die App in Rust (Wunsch vom 2. Dez. 2026)

Wenn die Desktop-App kommt, soll der Harness darunter in Rust laufen, damit sie sehr schnell und leicht ist
(Start, Speicher, viele parallele Sitzungen). Die CLI bleibt vorerst TypeScript.
Was Rust bringt: schneller Start, wenig Speicher, eine einzelne Datei ohne Node, sichere Nebenläufigkeit für
viele Agenten. Was es nicht schneller macht: die Antwortzeit der Modelle, die den grössten Teil ausmacht.
Ansatz: den Kern (Hub, Rechte, Buddies, Worktrees, Skills, Gedächtnis) als Rust-Crate nachbauen, mit denselben
Tests als Massstab (die TypeScript-Tests werden zu Fällen, die beide Fassungen bestehen müssen), und die App
(Tauri, wie die alte Lenzo-App) darauf setzen. Vorarbeit gibt es: `feat/rust-permissions` (classify-rs,
354/354 Fälle) und rust-anything ist installiert.

## Prüfen

Ende-zu-Ende mit den vorhandenen Fake-Agenten (`ide/extension/test/e2e/fake-claude.mjs`, `fake-codex.mjs`),
nie mit echten Konten. Tests für Hub und Rechte mit `tsx --test`.
