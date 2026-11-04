# 6. Agents testen und messen

«Hat einmal funktioniert» reicht nicht. Agents sind nicht deterministisch: Derselbe Lauf
kann einmal klappen und einmal nicht. Du brauchst **Zahlen**.

## Ein Test-Set bauen

Nimm echte Upgrades, bei denen du das richtige Ergebnis kennst:

| # | Repo | Paket | Von → Nach | Schwierigkeit |
|---|---|---|---|---|
| 1 | emberfall | three | 0.170.0 → 0.171.0 | leicht |
| 2 | emberfall | three | 0.170.0 → neueste | schwer |
| 3 | Hoverwing | openai | aktuell → neueste | mittel |
| 4 | Hoverwing | zod | aktuell → neueste | mittel (2 Pakete) |
| 5 | Webshop-UI | (Framework) | … | … |

Tipp: Du kannst auch **alte** Upgrades nachspielen. Geh auf einen alten Commit vor einem
Upgrade, das du damals von Hand gemacht hast, und lass den Agent es machen.
Dann vergleichst du mit deiner eigenen Lösung.

## Was du pro Lauf notierst

Leg eine Tabelle an (`docs/messungen.md` oder ein Sheet):

| Datum | Repo | Paket | Von → Nach | Grün? | Runden | Dauer | Kosten | Von Hand geschätzt | Notizen |
|---|---|---|---|---|---|---|---|---|---|
| | | | | | | | | | |

Mit Abo-Login (statt API-Key) ist «Kosten» nur ein geschätzter API-Gegenwert. Notier, welches von beiden.

## Woran du merkst, dass es besser wird

- **Erfolgsquote** über alle Tests steigt (Ziel: > 80 %)
- **Kosten pro Upgrade** sinken
- **Diffs werden kleiner** (weniger unnötige Änderungen)

Jede Änderung am Prompt oder an den Tools: Test-Set nochmal laufen lassen.

## Diese Zahlen sind dein Marketing

«In 9 von 10 Upgrades grün, im Schnitt 4 Minuten und 0.40 $ statt 2 Stunden von Hand.»
Genau so ein Satz gehört auf die Landingpage.
