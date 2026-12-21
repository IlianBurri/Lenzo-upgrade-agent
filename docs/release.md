# Neue Desktop-Version veröffentlichen

Der Ablauf [`release.yml`](../.github/workflows/release.yml) baut Lenzo Desktop für Windows, Linux und Mac und legt alles
als **Entwurf** auf GitHub. Öffentlich wird nichts, bevor du den Entwurf prüfst und selbst auf «Veröffentlichen» klickst.
Erst dann zeigt lenzo.fun den Download und liefert ihn aus (die Seite bietet nur Versionen ab 0.3.0 an, siehe
`MIN_VERSION` in `web/src/site/download.ts`).

## Einmalig: Schlüssel für die automatische Aktualisierung

Die App prüft Updates mit dem öffentlichen Schlüssel aus `desktop/src-tauri/tauri.conf.json`. Zu ihm gehört ein privater
Schlüssel, den nur du hast (aus den früheren Versionen, oder neu mit `npx @tauri-apps/cli@2 signer generate`).
Lege ihn unter GitHub → Settings → Secrets and variables → Actions an:

- `TAURI_SIGNING_PRIVATE_KEY`: der Inhalt der Schlüsseldatei
- `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`: das Passwort, falls er eins hat

Ohne diese Secrets klappt es trotzdem, die Version bekommt dann nur Installer zum Herunterladen und keine Dateien für die
automatische Aktualisierung (`latest.json`). Fehlen sie bei einer Version, lässt sich das nicht nachholen: Der Ablauf
ergänzt nur Entwürfe, also braucht es dann eine neue Versionsnummer. Wird der Schlüssel getauscht, muss auch der öffentliche in
`tauri.conf.json` getauscht werden, sonst nehmen alte Apps keine Updates mehr an.

Versionen bis 0.2.7 fragen noch `https://lenzo.fun/api/desktop/update` nach Updates. `vercel.json` leitet diese Adresse auf
das `latest.json` der neuesten Version auf GitHub weiter. Seit 0.3.1 gilt aber ein neuer Schlüssel (der alte
`8933402F0E691468` ging verloren): Versionen bis 0.3.0 lehnen darum neue Updates ab und müssen einmal von Hand auf
0.3.1 oder neuer gebracht werden. Ab da laufen Updates wieder von selbst.

## Jedes Mal

1. Version in `desktop/src-tauri/tauri.conf.json`, `desktop/src-tauri/Cargo.toml` und `desktop/package.json` erhöhen und auf `main` bringen. Der Ablauf bricht ab, wenn sie nicht übereinstimmen.
2. GitHub → Actions → **Release** → Run workflow, die Version eintragen (z. B. `0.3.0`).
3. Warten (etwa 20 bis 40 Minuten). Unter Releases liegt jetzt ein Entwurf `desktop-v0.3.0` mit den Installern.
4. Entwurf prüfen, am besten die Datei für dein System ausprobieren, dann **Publish release**.

Die Mac-Version ist nicht von Apple signiert (kein Entwicklerkonto): Beim ersten Öffnen Rechtsklick → «Öffnen».
