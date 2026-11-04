# Messungen

Eine Zeile pro Lauf. Vorlage und Erklärung: [06-testen.md](06-testen.md).
Kosten mit Abo-Login (Pro/Max) sind ein geschätzter API-Gegenwert (`total_cost_usd`), keine echte Rechnung.

| Datum | Repo | Paket | Von → Nach | Grün? | Runden | Dauer | Kosten | Von Hand geschätzt | Notizen |
|---|---|---|---|---|---|---|---|---|---|
| 2026-11-04 | emberfall | three | 0.170.0 → 0.171.0 | ja | 1 | 1:50 min | ≈ $0.50 (Abo, Opus 5.5) | ? | Smoke-Test schon vor dem Agent grün, kein Code geändert. Agent prüfte die Release Notes gegen den Code (4 Tool-Aufrufe), Migration Guide nicht per WebFetch gelesen. Diff: nur package.json/-lock + Report. |
| 2026-11-04 | emberfall | three | 0.171.0 → 0.172.0 | nein | 3 | 2:38 min | ≈ $0.47 (Abo, Sonnet 5.5) | ? | Ungültig: Fehler im Tool, nicht im Upgrade. Das Dashboard gab `PORT=4399` an den Smoke-Test weiter, `server.js` bevorzugt `PORT` → EADDRINUSE. Agent hat das korrekt erkannt und nichts geändert. Behoben (`childEnv()`), Branch gelöscht. |
| 2026-11-04 | emberfall | three | 0.171.0 → 0.172.0 | ja | 1 | 2:00 min | ≈ $0.44 (Abo, Opus 5.5) | ? | Erster Lauf über die Weboberfläche, eigener Worktree. Agent las diesmal den Migration Guide per WebFetch, kein Code geändert. |
