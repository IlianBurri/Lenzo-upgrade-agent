# 2. Architektur: Fester Rahmen, flexibler Kern

Der häufigste Anfängerfehler: **alles** dem Modell überlassen («Hier ist das Repo, mach ein Upgrade»).
Das funktioniert manchmal, ist aber unzuverlässig, teuer und schwer zu debuggen.

Besser: **Alles, was immer gleich abläuft, programmierst du normal. Nur der kreative Teil geht an den Agent.**

```
upgrade-agent
│
├─ Normaler Code (deterministisch, immer gleich)
│   ├─ Version herausfinden           project.ts
│   ├─ Release Notes holen            changelog.ts
│   ├─ Git-Branch erstellen           cli.ts
│   ├─ package.json ändern + install  project.ts
│   └─ Checks laufen lassen           shell.ts
│
├─ Agent (flexibel, nur hier entscheidet die KI)
│   └─ «Repariere den Code anhand dieser Fehler»   agent.ts
│
└─ Normaler Code
    ├─ Checks NOCHMAL selbst laufen lassen  ← dem Agent nicht einfach glauben!
    ├─ Report schreiben
    └─ Commit
```

## Die 5 Regeln

1. **Vorher & nachher selbst prüfen.** Der Agent sagt gerne «Alles erledigt ✅».
   Dein Code prüft danach trotzdem selbst. Nur das zählt.
2. **Runden begrenzen.** Maximal N Versuche (`--rounds 3`) und maximal M Tool-Aufrufe
   pro Versuch (`maxTurns`). Sonst läuft er im Kreis und verbrennt Geld.
3. **Rückgängig machbar.** Eigener Git-Branch, nie direkt auf `main`.
4. **Kleiner Kontext ist besser als grosser.** Gib dem Agent genau das, was er braucht
   (Fehler + Changelog), nicht das ganze Internet. Er kann selbst nachlesen (Read, Grep).
5. **Alles loggen.** Jeder Tool-Aufruf wird ausgegeben (`🔧 Edit src/…`). Wenn etwas
   schiefgeht, siehst du sofort, wo.

## Muster, die du wiederverwenden kannst

| Muster | Beschreibung | Beispiel |
|---|---|---|
| **Fix-Loop** | Prüfen → Fehler an Agent → prüfen → … | upgrade-agent |
| **Plan → Ausführen** | Agent schreibt zuerst einen Plan, Mensch bestätigt, dann Ausführung | grosse Refactorings |
| **Extrahieren** | Agent liest unstrukturierte Daten und füllt ein Schema (JSON) | Rechnungen → Buchhaltung |
| **Reviewer** | Zweiter Agent prüft die Arbeit des ersten, ohne dessen Begründung zu sehen | Code-Review |
| **Fan-out** | Viele kleine Agents parallel (pro Datei/Paket einer) | Monorepo mit 30 Paketen |
