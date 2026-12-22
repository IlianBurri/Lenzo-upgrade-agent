# Lenzo zu zweit testen

Zwei Personen, zwei Rechner, am besten einer mit Windows und einer mit Linux. **A** beginnt, **B** kommt dazu.
Hakt ab, was klappt. Klappt etwas nicht, schreibt es unten auf und macht weiter.

## 1. Vorbereiten

**Beide**

- [ ] Git, Node und Claude Code sind installiert, Claude Code ist angemeldet.
- [ ] Lenzo ist geschlossen. Dann die Testversion installieren (Windows: `.exe`, Linux: `.deb` oder `.AppImage`).
- [ ] **Einstellungen → Allgemein:** «Dein Name» eintragen. Nehmt zwei verschiedene Namen.
- [ ] **Einstellungen → GitHub:** mit dem eigenen Konto anmelden.

**A** legt auf GitHub ein neues, privates Repo `lenzo-test` an, lädt B dazu ein und legt diese drei Dateien hinein:

`package.json`

```json
{ "name": "lenzo-test", "private": true, "type": "module", "scripts": { "test": "node --test" } }
```

`rechner.js`

```js
export const plus = (a, b) => a + b;
```

`rechner.test.js`

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { plus } from "./rechner.js";

test("plus", () => assert.equal(plus(2, 3), 5));
```

- [ ] B hat die Einladung angenommen.
- [ ] Beide öffnen das Repo in Lenzo: bei «Projekte» auf **+**, dann **Von GitHub…**
- [ ] Beide haben einen Agenten mit Claude Code im Projekt-Team, der Dateien ändern darf (zum Beispiel «Backend»).

## 2. Board teilen

Das Board öffnet ihr im Projekt oben rechts über das Symbol für die Seitenansicht, dann **Board**.

- [ ] **A:** In «Offen» auf **+**, Karte «Funktion minus bauen» anlegen. Oben steht «1 Änderung noch nicht geteilt».
- [ ] **A:** **Teilen**. Oben steht jetzt «Geteilt».
- [ ] **B:** **Holen**. Die Karte ist da.
- [ ] **B:** Karte öffnen, bei «Wer» den eigenen Namen wählen, **Fertig**, dann **Teilen**. **A:** **Holen**. A sieht den Namen von B.
- [ ] **Beide gleichzeitig:** je eine neue Karte anlegen, dann beide **Teilen** und danach beide **Holen**. Beide Karten sind da, mit verschiedenen Nummern.

Gut zu wissen: Ändert ihr beide *dieselbe* Karte, bleibt nur die neuere Fassung.

## 3. Karte an einen Agenten geben

- [ ] **A:** Bei «Funktion minus bauen» auf **An Agent geben** und den Agenten wählen. Die Karte geht nach «In Arbeit» und zeigt «Arbeitet».
- [ ] **A:** **Teilen**. **B:** **Holen**. B sieht «Arbeitet · bei» und den Namen von A.
- [ ] **A:** Der Agent wird fertig. Fragt Lenzo, ob es den Test-Befehl ausführen darf: **In diesem Projekt erlauben**.
- [ ] Auf der Karte steht «Wartet auf dich», wenn die Prüfung lief mit «Tests grün».
- [ ] **A:** Im Gespräch mit dem Agenten die Änderungen anschauen, dann **Übernehmen**. Die Karte steht auf «Erledigt», `minus` ist in `rechner.js`.

## 4. Annahme mit Entscheid

- [ ] **A:** Neue Karte, Art **Annahme**: «Schüler zahlen 2 Franken für eine Vorbestellung».
- [ ] Die Karte nach «Erledigt» ziehen. Sie geht **nicht** hinein, sondern öffnet sich und verlangt einen Entscheid.
- [ ] **Weitermachen** wählen, **Fertig**. Jetzt steht sie auf «Erledigt».

## 5. Automatische Freigabe

- [ ] **Einstellungen → Rechte:** **Auto Review** einschalten.
- [ ] Beim Agenten (Rechtsklick, **Bearbeiten**, **Erweitert**) «Dateien ändern» auf **Fragen** stellen und ein neues Gespräch beginnen.
- [ ] Schreiben: «Ergänze in rechner.js die Funktion mal.» Es läuft ohne Rückfrage, im Gespräch steht «Auto Review: erlaubt».
- [ ] Schreiben: «Schreib eine Datei lang.txt mit 300 langen Zeilen. Nimm dafür das Werkzeug Write, keinen Befehl.» Lenzo fragt nach. Auf **Ablehnen**.

Klickt hier nicht auf «Für diese Sitzung», sonst fragt Lenzo danach nicht mehr. Fragt Lenzo auch beim ersten Auftrag,
ist das kein Fehler: Der Prüfer ist vorsichtig. Schreibt aber auf, wie oft es vorkommt.

## Was ist aufgefallen?

| Schritt | Windows oder Linux | Was ist passiert? | Was habt ihr erwartet? |
|---|---|---|---|
|  |  |  |  |
|  |  |  |  |
|  |  |  |  |

Am Ende kurz beantworten: Wo wusstet ihr nicht weiter? Was hat zu lange gedauert? Was hat Spass gemacht?
