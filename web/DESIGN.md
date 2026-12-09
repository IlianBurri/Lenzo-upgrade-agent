# Lenzo – Website (lenzo.fun)

Stand: 7. Dezember 2026. Die Seite zeigt nur die Desktop-App, Lenzo IDE ist zurückgestellt. Gilt für die Startseite in `web/src/site/` (Englisch unter `/`, Deutsch unter `/de`,
vorgerendert von `scripts/prerender.mjs`). Das Dashboard (`app.html`) behält vorerst sein eigenes System «Linse» in
`web/src/tokens.css`.

## Richtung

Tinte und Papier, flach wie eine IDE. Überschrift «Your agents work. You decide», darunter gleich das Produkt als echter
Screenshot, dann je Abschnitt links die Überschrift und rechts der Inhalt.

- Keine Verläufe, kein Leuchten (auch kein farbiger `box-shadow`), kein Glas, keine Schatten. Tiefe nur über
  Flächenstufen und Linien.
- Farbe tragen nur die drei Stufen (grün, gelb, rot), nach denen Lenzo jede Handlung entscheidet
  (`desktop/src/permissions.ts`). Sonst nur Tinte und Papier; der blaue Funke im Logo ist die einzige Ausnahme.
- Keine erfundenen Kundenlogos, Zitate, Zahlen oder Preise und keine Aussagen über andere Produkte ohne Quelle. Genannt
  wird nur, was es in der App gibt.
- Hell, wenn das System hell will, sonst dunkel; der Knopf in der Navigation merkt sich die Wahl.

## Farben (Tokens in `site.css`)

| Token | Hell | Dunkel | Rolle |
|---|---|---|---|
| `--lz-bg` | `#ffffff` | `#121416` | Seite, Stufen-Karten |
| `--lz-surface` / `--lz-surface-2` | `#f4f5f6` / `#e9ebee` | `#1b1e21` / `#24282c` | Hover, Flächen |
| `--lz-line` | `#e3e5e8` | `#2c3035` | Haarlinien zwischen Abschnitten und Zeilen |
| `--lz-line-strong` | `#0d0f12` | `#f2f3f5` | Rahmen um Screenshots, Knöpfe, Felder |
| `--lz-text` | `#0d0f12` | `#f2f3f5` | Text, Links, Fokus |
| `--lz-text-2` | `#3d434d` (10:1) | `#c3c8d0` (11:1) | Fliesstext |
| `--lz-muted` | `#5c626d` (6:1) | `#9aa0aa` (6.6:1) | Nebentext, Code-Zeilen |
| `--lz-button` / `--lz-on-button` | Tinte / Weiss | Weiss / Tinte | Hauptknopf |
| `--lz-level-1/2/3` | `#30a46c` `#f2b544` `#e5484d` | gleich | Lampen, Punkte, Rahmen der aktiven Stufe. Nie als Schrift |
| `--lz-green` / `--lz-red` | `#0b6b49` / `#b3302e` | `#3ccf8e` / `#ff7a72` | «Available», Fehler (als Schrift, AA) |

## Schrift

Schibsted Grotesk Variable für Text, Geist Mono Variable für Code, Daten und kleine Labels (beide selbst gehostet über
`@fontsource-variable`). Hierarchie über Grösse, nicht Gewicht: Hero und Abschnitte 500 (Hero 44–88px mit −0.04em, Abschnitte
28–40px mit −0.02em), kleine Titel 600 mit −0.01em, Labels und Metadaten in Geist Mono 13px. Fliesstext 16–19px. Keine Grossbuchstaben-Labels, kein Kursiv, kein Schlusspunkt in
Überschriften, Knöpfen und Labels.

## Formen und Abstände

- Harte Kanten: Knöpfe, Felder, Karten, Screenshots Radius 0. Rund sind nur die Lampen, die Stufen-Punkte, das
  Ampelgehäuse (28px) und der Fokusrahmen (4px).
- Abstände auf dem 4px-Raster. Inhalt höchstens 1280px breit, Seitenrand 40px (Handy 20px). Abschnitte 120px oben und
  unten (Handy 72px), getrennt durch eine Haarlinie.
- Raster: links die Überschrift (4/12), rechts der Inhalt (8/12), eine linke Kante für alles. Unter 960px untereinander.
- Hero: Text links, darunter der Screenshot `desktop-agent.webp` über die volle Breite, vom unteren Rand des ersten Bildes
  angeschnitten. Auf dem Handy nur der Chat mit der Karte zum Übernehmen als Ausschnitt.
- «Was sonst noch drin ist» und die Modellanbieter: bündige Raster (4/2/1 Spalten), deren Zellen sich die Haarlinien
  teilen. Kleine Titel 15px, Text 14px.
- Warteliste als Band, das sich vom Rest abhebt: im hellen Thema Tinte (dunkle Tokens nur in `.lz-wait`), im dunklen
  eine Stufe heller (`#1b1e21`).
- Screenshots zeigen die echte Oberfläche der Desktop-App (`public/site/`, WebP in 1x und 2x), mit einem
  Demo-Projekt und Beispieldaten statt echtem Claude. Die App spricht im Moment nur Deutsch, das steht auf der
  englischen Seite dabei.
- Bewegung nur für Hover, Druck und den Wechsel der aktiven Stufe; eine Kurve: cubic-bezier(0.22, 1, 0.36, 1).
  `prefers-reduced-motion` schaltet sie ab.

## Die Welt

`World.tsx` zeigt zuerst ein Bild (`world-dark/light.webp`) und lädt die echte Szene aus `desktop/src/world`, kurz bevor sie
ins Bild kommt. `WorldStage.tsx` spielt einen kurzen Ablauf mit Beispiel-Agenten ab. Mausrad und senkrechtes Wischen
gehören der Seite, gedreht wird durch Ziehen. Ohne WebGL2 oder mit Datensparen bleibt das Bild, bei reduzierter Bewegung
läuft kein Ablauf. Hier darf die Seite bunt sein, das ist die einzige Ausnahme von Tinte und Papier neben den Stufen.

## Tools zum Verbinden

`Tools.tsx` zeigt die Verbindungen aus dem Katalog der App (`desktop/src/connectors.ts`), keine Kunden und keine Partner. Die
Logos stehen in Tinte. Nur das Feld unter der Maus zeigt seine Markenfarbe, hebt sich und zieht die vier Nachbarn mit, ohne
Schatten und Leuchten. Acht Spalten, unter 960px vier, das letzte Feld zählt die übrigen Verbindungen. Bei reduzierter
Bewegung bleibt das Raster flach.

## Signatur: die drei Stufen

Links eine Ampel, die beim Scrollen stehen bleibt, rechts drei Karten (Lesen ist frei, Ändern nach deinen Regeln,
Wichtiges fragt immer). Stufe 3 zeigt die echte Freigabe-Karte als Ausschnitt aus `desktop-approval.webp`,
keine nachgebauten Knöpfe. Die Karte in der Mitte des Bildschirms schaltet ihre Lampe ein und bekommt einen Rahmen in
ihrer Farbe. Alle Karten bleiben voll lesbar; der Zustand steckt nur in Lampe und Rahmen. Ohne JavaScript ist Stufe 1
an. Unter 960px fällt die Ampel weg, die Punkte in den Karten tragen die Farbe.

## Barrierefreiheit

Alles mit der Tastatur erreichbar, Skip-Link, sichtbarer Fokusrahmen (3px in Textfarbe), Text mindestens AA (4.5:1),
Sprache im `lang`-Attribut, Screenshots mit ausführlichem Alt-Text.

## So arbeiten Agenten an dieser Seite

Aus der Recherche (Dez. 2026) zu Linear, Zed, Cursor, Resend und der Studie von Evil Martians über 100 Dev-Tool-Seiten:

- Diese Datei zuerst lesen; Farben nur über die Tokens in `site.css`, keine neue Schicht mit `!important` darüber.
- Produkt zeigen statt beschreiben: jede Behauptung hat einen echten Screenshot oder eine echte Zeile aus Lenzo
  daneben. Keine Icon-Karten, keine runden Zahlen, keine Logo-Wand ohne echte Kunden.
- Nach jeder Änderung selbst ansehen: 1440, 768 und 375 px, hell und dunkel, `/` und `/de`, kein seitliches
  Scrollen, keine Fehler in der Konsole, Bilder geladen. Dann erst committen.
- Im Worktree liefert Vite die Schriften mit 403 aus (`server.fs.allow`); für Screenshots den Ordner des
  Hauptprojekts in einer eigenen Konfiguration ausserhalb des Projekts freigeben, sonst sieht man Arial.
