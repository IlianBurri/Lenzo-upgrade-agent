# Design der Startseite (lenzo.fun)

Stand 29. Dez. 2026. Ruhig wie DeepSeek Harness, aber mit eigenem Aufbau: wenig Teile, viel Luft, Text links und die App
rechts. Überschriften der Abschnitte stehen links. Farben, Schrift und Wörter sind die von Lenzo.

## Aufbau

1. **Leiste:** Logo links, rechts Sprache, hell/dunkel, GitHub, Herunterladen. Ganz oben liegt sie ohne Rand auf der
   Seite. Beim Scrollen zieht sie sich zu einer schwebenden Glas-Pille zusammen (durchscheinend, unscharfer Hintergrund,
   feine helle Kante) und gleitet ein Stück nach unten.
2. **Titel:** links bündig, darüber «Open Source», darunter ein Satz, zwei Knöpfe und ein Hinweis. Rechts daneben die
   App, bis an den rechten Rand; schmal steht sie darunter. Dahinter ein grosser,
   weicher Schein von rechts wie bei DeepSeek (Silber, dann ein kräftiges Blau, dann das Blau des Funkens, dann dunkel), der sehr langsam
   wandert. Am Handy liegt sein heller Kern hinter dem App-Fenster, damit der Text darüber lesbar bleibt. Die App steht in einem Fenster wie auf dem Mac (Titelleiste mit drei Punkten), aus Glas: Seitenleiste
   und Titelleiste lassen den Schein unscharf durch.
3. **Vier Karten** im 2×2-Raster, je Titel, ein Satz und ein Ausschnitt aus der App.
4. **Was Lenzo besonders macht:** eine breite Karte fürs Handy (links Text, rechts das Gerät, unten angeschnitten), darunter
   vier Karten im 2×2-Raster: ein Feld für jeden Auftrag, Schritte, Testen, Businessplan. Unter dem Handy steht immer, dass es eine
   eigene https-Adresse braucht, solange es keinen öffentlichen Vermittler gibt.
5. **Loslegen:** Desktop-App (Download aus den GitHub-Releases) und Terminal (Einzeiler zum Kopieren).
6. **Open Source:** kurzer Abschluss mit Link zu GitHub.
7. **Footer:** Datenschutz, Impressum, GitHub.

## App-Ausschnitte: gebaut, nicht fotografiert

Die App im Titel und die Ausschnitte in den Karten sind React-Bausteine (`src/site/AppMock.tsx`), keine Screenshots.
Aufbau und Wörter folgen der Desktop-App, die Texte stehen in `copy.ts` unter `ui`. Das Fenster im Titel zeigt das Aussehen ab Lenzo Desktop mit Projektleiste: oben die Leiste mit Projekt, Branch und Agenten, links «Braucht dich» und Zustände als Punkt mit Wort (gelb braucht dich, blau arbeitet, grün fertig, Farben `--lz-warn`, `--lz-busy`, `--lz-ok` wie in der App). Schmal fallen Branch und ruhige Agenten weg. So sind sie in jeder Sprache und
in hell wie dunkel scharf, und eine neue Sprache braucht nur Text. Projekt, Agenten und Auftrag sind ein Beispiel.
Für Screenreader trägt das Fenster eine Beschreibung, der Inhalt selbst ist ausgeblendet.

## Sprachen

Englisch unter `/`, Deutsch unter `/de`, Chinesisch (vereinfacht) unter `/zh`. Alle Texte in `src/site/copy.ts`, neue
Sprachen dort und in `LANGS` eintragen, dann in `scripts/prerender.mjs`, `vite.config.ts` und `vercel.json`.
Die Desktop-App selbst spricht im Moment Deutsch, das steht in «Loslegen».

## Farben und Schrift

- Dunkel ist Standard, hell umschaltbar. Tokens in `site.css` (`--lz-*`).
- Schrift Geist, Code Geist Mono, für Chinesisch die Systemschrift (PingFang SC, Microsoft YaHei, Noto Sans SC).
- Licht gibt es nur hinter dem Titel, Glas nur in der gescrollten Leiste und im App-Fenster im Titel. Sonst flach:
  keine Schatten, keine Verläufe.
- Nur Knöpfe sind rund (Pille), Karten und Fenster leicht gerundet (12px, innen 8–10px).

## Bewegung

Der Titelbereich ist sofort da und wartet nicht auf das Skript. Darunter: Einblenden beim Scrollen (opacity und transform, eine Kurve: cubic-bezier(0.22, 1, 0.36, 1)), die Leiste beim
Scrollen und das langsame Licht. Wo ein Agent arbeitet, fallen die Bausteine des Zeichens einzeln an ihren Platz, wie in der App. `prefers-reduced-motion` schaltet alles ab.

## Texte

Nichts erfinden: keine Kundenlogos, Zitate, Zahlen oder Preise, nur zeigen, was es in der App gibt. Überschriften,
Knöpfe und Labels ohne Schlusspunkt.
