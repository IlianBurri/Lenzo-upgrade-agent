# 1. Was ist ein Agent?

Ein **Chatbot** antwortet einmal. Ein **Agent** arbeitet in einer Schleife, bis ein Ziel erreicht ist:

```
        ┌──────────────────────────────────────────┐
        ▼                                          │
  Ziel + Kontext ──▶ Modell denkt ──▶ Tool benutzen ──▶ Ergebnis ansehen
                         │                              (Datei lesen, Befehl,
                         ▼                               Test, Web …)
                    Ziel erreicht? ──ja──▶ Zusammenfassung
```

Ein Agent besteht aus vier Teilen:

| Teil | Beim upgrade-agent |
|---|---|
| **Ziel** | «Mach den Code kompatibel mit three 0.171.0» |
| **Kontext** | Release Notes, Fehlermeldungen der Checks |
| **Tools** | Dateien lesen/ändern, Befehle ausführen, Webseiten lesen |
| **Prüfung** | Typecheck, Tests, Build, Smoke-Test |

Der wichtigste Teil ist die **Prüfung**. Ohne einen automatischen Weg festzustellen,
ob die Arbeit gelungen ist, rät der Agent nur. Mit Prüfung kann er sich selbst korrigieren.

> **Faustregel:** Baue Agents nur für Aufgaben, bei denen ein Computer prüfen kann,
> ob das Ergebnis stimmt. Code (Tests), Daten (Validierung), Formulare (Schema) – ja.
> «Schreib einen guten Blogpost» – schwierig, weil niemand automatisch prüfen kann.

## Wann lohnt sich ein Agent?

Gute Aufgaben für Agents sind:
- **langweilig und wiederkehrend** (Updates, Migrationen, Datenpflege)
- **mehrschrittig** (lesen → ändern → testen → nochmal)
- **prüfbar** (es gibt ein klares «fertig»)
- **Fehler sind billig** (alles auf einem Branch, ein Mensch reviewt am Ende)

Schlechte Aufgaben:
- Ein einziger Schritt → ein normaler API-Call reicht.
- Fehler sind teuer und nicht rückgängig zu machen (Geld überweisen, Mails an Kunden).
- Niemand kann sagen, wann es «gut genug» ist.
