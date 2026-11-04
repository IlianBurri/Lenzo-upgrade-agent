# 7. Rezept: Einen neuen Agent an einem Wochenende bauen

Am Beispiel einer beliebigen Idee, z. B. «Agent, der Lint-Fehler behebt»,
«Agent, der fehlende Tests schreibt» oder «Agent, der i18n-Texte übersetzt».

## Samstag Vormittag: Aufgabe schärfen

Beantworte schriftlich (5 Minuten):

1. **Ziel in einem Satz:** «Der Agent ____, damit ____.»
2. **Prüfung:** Mit welchem Befehl weiss ich, dass es geklappt hat?
   Wenn es keinen gibt, schreib zuerst einen (wie den EMBERFALL-Smoke-Test).
3. **Material:** Was muss der Agent wissen, das nicht im Repo steht?
4. **Rechte:** Welche Tools braucht er mindestens?
5. **Abbruch:** Was darf er auf keinen Fall tun?

## Samstag Nachmittag: Minimal-Version

1. Kopiere `examples/agent-template.ts`.
2. Fülle ① Ziel, ② Check, ③ Tools aus.
3. Lass ihn auf **einem** deiner Repos laufen. Schau jeden Tool-Aufruf an.

## Sonntag Vormittag: Robust machen

- Eigener Git-Branch + Abbruch bei ungespeicherten Änderungen (→ `src/cli.ts`)
- Material automatisch holen statt von Hand (→ `src/changelog.ts`)
- Report-Datei schreiben
- Kosten anzeigen

## Sonntag Nachmittag: Messen

- 3–5 Testfälle laufen lassen (→ [06-testen.md](06-testen.md))
- Prompt verbessern, wo es scheitert
- Ergebnisse notieren

## Typische Probleme und Lösungen

| Problem | Lösung |
|---|---|
| Agent läuft im Kreis | `maxTurns` senken, Fehler im Prompt genauer beschreiben |
| Agent «schummelt» (Test gelöscht, `@ts-ignore`) | Verbot explizit in die Regeln + im Diff danach prüfen |
| Viel zu grosse Diffs | «Nur nötige Änderungen, kein Refactoring, weil ein Mensch reviewt» |
| Zu teuer | Kleineres Modell, weniger Kontext, kleinere Schritte |
| Klappt mal ja, mal nein | Mehr Testfälle, Erfolgsquote messen statt Einzelfälle anschauen |
| Er findet die richtige Stelle nicht | Im Prompt sagen, wo er suchen soll, oder vorher selbst mit `grep` eingrenzen |
