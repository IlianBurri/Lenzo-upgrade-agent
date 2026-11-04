# 4. Gute Prompts für Agents

Ein Agent-Prompt ist eine **Arbeitsanweisung**, wie für einen neuen Lernenden
am ersten Tag: Was ist das Ziel, was darf ich, was nicht, wann bin ich fertig?

## Der Aufbau, der funktioniert

```
1. Rolle + Ziel        «Du bist ein Upgrade-Agent. Ziel: Code kompatibel mit X 2.0 machen.»
2. Ausgangslage        «package.json ist schon angepasst und installiert.»
3. Regeln              «Nur nötige Änderungen. Keine Tests deaktivieren. …»
4. Prüfung             «Prüfe selbst mit: npm run typecheck, npm test»
5. Ausgabeformat       «Am Ende: eine Zeile pro geänderte Datei + was ein Mensch testen soll.»
6. Material            Release Notes, Fehlermeldungen
```

Schau dir `src/agent.ts` → `buildPrompt()` als Beispiel an.

## Tipps aus der Praxis

- **Verbote explizit machen.** Agents nehmen gerne Abkürzungen: Test löschen, `// @ts-ignore`,
  Version zurücksetzen. Schreib genau das als Regel hin.
- **«Warum» dazuschreiben.** «Keine Stiländerungen, weil ein Mensch den Diff reviewen muss»
  wirkt besser als nur «keine Stiländerungen».
- **Material ans Ende.** Lange Texte (Changelog, Logs) nach den Anweisungen, damit die Regeln nicht untergehen.
- **Ein Ziel pro Agent.** Lieber zwei Agents nacheinander als ein Prompt mit fünf Aufgaben.
- **Ausgabe strukturieren**, wenn dein Code sie weiterverarbeitet (z. B. JSON verlangen und mit `zod` prüfen).

## Prompts testen wie Code

Leg dir eine kleine Sammlung von Testfällen an, z. B. 5 echte Upgrades, die du kennst.
Wenn du den Prompt änderst, lässt du alle 5 laufen und vergleichst:
Wie viele grün? Wie viele Runden? Wie teuer? Siehe [06-testen.md](06-testen.md).
