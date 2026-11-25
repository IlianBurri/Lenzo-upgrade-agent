# Lenzo IDE – Website (lenzo.fun)

Stand: 25. November 2026. Gilt für die Startseite in `web/src/site/`. Das Dashboard (`app.html`) behält vorerst sein
eigenes System «Linse» in `web/src/tokens.css`.

## Richtung

Wie eine IDE bei Nacht: dunkel, flach, ruhig. Aufbau angelehnt an cursor.com (kurze Aussage, darunter das Produkt als
bedienbares HTML, dann je Abschnitt ein Text und eine Produktansicht). Eigene Texte, eigene Ansichten, eigenes Logo.

- Keine Verläufe, kein Leuchten, keine Glas-Effekte. Tiefe nur über Flächenstufen und feine Linien.
- Ein Akzent: das Blau aus dem Lenzo-Logo. Alles andere neutral.
- Keine erfundenen Kundenlogos, Zitate, Zahlen oder Preise. Was es in Lenzo IDE noch nicht gibt, trägt «Coming to Lenzo IDE».

## Farben

| Token | Dunkel (Standard) | Hell | Rolle |
|---|---|---|---|
| `--lz-bg` | `#0b0c0e` | `#f7f7f5` | Seite |
| `--lz-surface` | `#131418` | `#ffffff` | Karten, Fenster |
| `--lz-surface-2` | `#1a1c21` | `#f0f0ed` | Flächen in Fenstern, Code |
| `--lz-line` | `rgba(255,255,255,.08)` | `rgba(17,19,24,.09)` | Haarlinien |
| `--lz-line-strong` | `rgba(255,255,255,.16)` | `rgba(17,19,24,.18)` | Rahmen, Fokus-nahe Linien |
| `--lz-text` | `#eef0f5` | `#111318` | Text |
| `--lz-muted` | `#8b90a0` | `#5c606b` | Nebentext (AA auf Seite und Karte) |
| `--lz-accent` | `#4aa3ec` | `#1a6db5` | Links, Markierungen |
| `--lz-button` | `#1f78c4` | `#1a6db5` | Hauptknopf, weisse Schrift (AA) |
| `--lz-green` | `#3ddc97` | `#0b7a53` | erledigt, hinzugefügte Zeilen |
| `--lz-amber` | `#f5b14c` | `#9a5b00` | wichtige Befehle, «Coming» |
| `--lz-red` | `#ff6b6b` | `#c23535` | entfernte Zeilen, abgelehnt |

## Schrift

Geist Variable für Text, Geist Mono Variable für Code und Ansichten (beide schon im Projekt, selbst gehostet).
Gewichte nur 400 und 500, Überschriften 500 (Hero −0.03em, Abschnitte −0.02em). Grössen 12/13/14/15/16/18/20, dazu
Hero 40–68px und Abschnitte 28–40px. Fliesstext 16px, Zeilenhöhe 1.6. Keine Grossbuchstaben-Labels, kein Schlusspunkt
in Überschriften, Knöpfen und Labels.

## Formen und Abstände

- Abstände auf dem 4px-Raster. Knöpfe als Pillen (Hero 44px, Nav 32px), Fenster und Screenshots 12px, Flächen 16px,
  kleine Teile 6–8px (innerer Radius = äusserer − Innenabstand).
- Abschnitte mit viel Luft (96–128px oben/unten auf dem Desktop, 64px auf dem Handy), Inhalt höchstens 1200px breit.
- Produktansichten sind echte Screenshots von Lenzo IDE (`public/site/`, WebP in 1x und 2x, 1440×900), aufgenommen mit
  einem Demo-Projekt und einem Skript statt echtem Claude. Nur was es noch nicht in Lenzo IDE gibt (Board, Modelle),
  ist HTML und trägt «Coming». Bewegung nur für Hover und Druck, eine Kurve: cubic-bezier(0.22, 1, 0.36, 1).
- Hero links ausgerichtet: Überschrift links, Text und zwei Knöpfe rechts, darunter der grosse Screenshot.
- Signatur: die gelbe Freigabe-Karte («Important command») ist der eine Moment, der sich durch die Seite zieht.

## Barrierefreiheit

Alles mit der Tastatur erreichbar, sichtbarer Fokusrahmen (2px Akzent), Kontraste AA, Sprache im `lang`-Attribut,
Ansichten mit Beschreibung für Screenreader.
