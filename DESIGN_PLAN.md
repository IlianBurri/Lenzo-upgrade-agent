# Design-Plan: Lenzo «Linse»

Stand: 9. November 2026 · Branch `redesign/linse` · Noch kein Code geändert, wartet auf OK.

## 1. Analyse: Was wirklich im Repo ist

| Annahme aus dem Auftrag | Befund | Folge |
|---|---|---|
| Vite-SPA mit Ladebildschirm | Stimmt. React 18, Vite 6, eine `index.html` für alles, auch `/app`. Inline-Loader in `web/index.html`. | Prerender braucht zwei Einstiege (§7). |
| Dark `#0e0e10`, Akzent `#5b8ff0` | Stimmt für das Dashboard. Die Landing hat eigene Tokens in `landing.css`. | Ein gemeinsames Token-System ersetzt beide. |
| Systemschrift | Stimmt. | Geist wird Hauptschrift. |
| «über 40 Keyframes» | Stimmt: 20 + 19 + 3 = 42. | Stark reduzieren. |
| Sternbild-Netz (Canvas) | Stimmt: `landing/graph.tsx` in `Mesh`, dazu Farbflächen. | Fällt weg. |
| «Roboter-Maskottchen» | **Eigentlich «Kistl»**, ein Paket mit Gesicht und Pfeil (`landing/art.tsx`). | Kistl bleibt die Figur und schaut durch die Linse. |
| Zwei 4-Schritt-Sektionen | Stimmt: `Story` (#ablauf) und `Walkthrough`. | Werden eine Sektion. |
| Auth: GitHub-Login | **Clerk** mit GitHub und Google. | Bleibt unverändert. |
| Bring your own agent: Claude Code / Codex | Dazu **OpenCode** und OpenRouter. | Copy ergänzen. |

Weitere Stellen: Routen im Dashboard sind Hash-Routen (`useRoute`). Die Texte laufen über `t()` mit `landing-en.ts`, `builder-en.ts`, `en.ts`, `fr.ts`, `it.ts`. Die Bau-Animation `BuildScene.tsx` enthält Wolken und muss angepasst werden. In den Landing-Dateien gibt es 26 Zugriffe auf `window`/`document`, die fürs Prerendern abgesichert werden.

## 2. Konzept

Aus einem unscharfen Wunsch wird durch die Linse ein scharfes Ergebnis. Es gibt genau ein Leitbild: die Linse, das gebündelte Licht und den Moment, in dem etwas scharf wird. Alles andere bleibt ruhig.

## 3. Tokens

Kontraste sind gerechnet (Verhältnis in Klammern), alle erfüllen AA für normalen Text.

| Token | Dark «Nachtlabor» | Light «Porzellan» |
|---|---|---|
| `--bg` | `#0a0b0f` | `#f7f6f3` |
| `--surface` | `#12141a` | `#ffffff` |
| `--surface-glass` | `rgba(255,255,255,.04)` + Blur | `rgba(255,255,255,.6)` + Blur |
| `--hairline` | `rgba(255,255,255,.07)` | `rgba(20,20,30,.08)` |
| `--text` | `#eef0f5` (17.3) | `#16171d` (16.6) |
| `--text-muted` | `#8b90a0` (6.2) | `#62656f` (5.4), **dunkler als Vorschlag** |
| `--accent` | `#7c8cff` (6.6) | `#4b55e6` (5.2) |
| `--on-accent` | `#0a0b0f` (6.6) | `#ffffff` (5.6) |
| `--green` | `#3ddc97` (10.4) | `#0b7a53` (5.0) |
| `--amber` | `#f5b14c` (9.9) | `#9a5b00` (5.0) |
| `--red` | `#ff6b6b` (6.6) | `#c23535` (5.0) |
| `--spectrum` | `conic-gradient(from 200deg, #6ee7ff, #8b7bff, #ff8ad8, #ffc46b, #6ee7ff)`, nur Kanten und Glanz | gleich |

Radius 6 / 12 / 20 / 28 px, Pillen nur für Chips, Haupt-CTA 12 px. Schatten dreilagig: inset-Haarlinie, Kontaktschatten, weiter getönter Umgebungsschatten (Dark: Akzent-Glow). Korn per SVG `feTurbulence`, 2–4 %.

**Typografie:** Geist (variabel), Instrument Serif kursiv für ein Wort pro grosser Headline, Geist Mono. Display `clamp(2.75rem, 6vw + 1rem, 6rem)`, 500, −0.035em, Zeilenhöhe 1.02. H2 `clamp(2rem, 3vw + 1rem, 3.5rem)`. Body 17–18 px, 1.6, max. 62ch. Nichts unter 13 px, Zahlen `tabular-nums`.

## 4. Motion

`--dur-1` 120 ms, `--dur-2` 220 ms, `--dur-3` 420 ms, `--dur-4` 720 ms. `--ease-out` `cubic-bezier(.23,1,.32,1)`, `--ease-inout` `cubic-bezier(.65,0,.35,1)`, `--ease-in` `cubic-bezier(.5,0,.75,0)`. Dazu eine Feder `--spring` als CSS `linear()` mit Fallback auf `--ease-out`.

Reveals einmalig per IntersectionObserver, 16 px, Stagger 50 ms. Theme-Wechsel als kreisförmiges Linsen-Reveal per View Transitions, sonst Crossfade. CTA magnetisch bis 6 px, Spektrum-Kante beim Hover, 0.97 beim Klick. Nur `transform`/`opacity`, Blur nur auf kleinen Elementen, ein rAF-Loop, WebGL pausiert offscreen, DPR max. 2. Reduced Motion: keine Parallax, Reveals nur Opacity, Linse statisch.

## 5. Libraries

| Thema | Wahl | Grund |
|---|---|---|
| Schriften | `@fontsource-variable/geist`, `@fontsource-variable/geist-mono`, `@fontsource/instrument-serif` | Selbst gehostet, keine Drittanfragen |
| Linse | Eigener WebGL-Fragment-Shader, lazy | Wenige KB statt rund 170 KB für Three.js. Wichtig für LCP unter 2 s. |
| Linsen-Fallback | Statisches WebP, aus dem Shader erzeugt | Kein WebGL oder Reduced Motion |
| Federn | CSS `linear()`, **kein** `motion` | 0 KB, reicht für Buttons, Toasts und Karten. Sollte es nicht hochwertig wirken, kommt `motion` nur im App-Teil dazu. |
| Smooth Scroll | **Kein Lenis** | Kollidiert mit Sticky-Scrollytelling und Anker-Links. Native Scroll ist auf Handys ohnehin besser. |
| Prerender | Eigenes Build-Skript mit `renderToString`, keine neue Abhängigkeit | Nur 2 statische Seiten (`/`, `/en`), das Dashboard nutzt Hash-Routen |

## 6. Landing-Sektionen

1. Nav: schwebendes Glas, beim Scrollen kompakter.
2. Hero asymmetrisch: links Headline, Prompt-Box mit rotierenden Platzhaltern, 3 Chips, ein Satz zum Ablauf. Rechts die Linse mit Kistl dahinter.
3. Live-Beweis (sticky): Prompt, Bauschritte, Vorschau wird scharf, Desktop ↔ Handy, Toast «ist online», «KI-Kosten: $0.42» sichtbar. Baut auf `Walkthrough.tsx` auf.
4. Galerie: 4 Beispiele in Geräterahmen, Drag/Scroll mit Snap.
5. So läuft es: eine Sektion, Lichtstrahl über 4 Schritte.
6. Bento «Was Lenzo dir abnimmt»: 6 Kacheln, unterschiedlich gross, lebendige Mini-Visuals.
7. Für Entwickler: dunkler Modus, Mono, Terminal-Karte, Diff, Bring your own agent, Werkzeug-Band.
8. Transparenz als typografischer Satz.
9. FAQ zweispaltig.
10. Finale: Linse kehrt zurück, Fokus auf `Projekt starten` / Warteliste.
11. Footer neu gruppiert, grosse angeschnittene Wortmarke, DE/EN.

Headline-Entwurf: «Sag es. Lenzo bringt es in *Fokus*.»

**Texte müssen stimmen:** Der Satz «merged nie ohne dich» ist für Builder-Projekte falsch, weil kleine Updates dort automatisch live gehen (Schalter pro Projekt). Vorschlag für §6.8: «In der Testphase kostet Lenzo **0 CHF**, bessert **bis zu 3×** nach und schreibt in deinen Repos **nie** direkt auf main.» «Merges ohne dein OK: 0» bleibt, aber nur in der Entwickler-Sektion.

## 7. Technik

- Build erzeugt `index.html` und `en/index.html` vorgerendert sowie `app.html` für Dashboard und Rechtsseiten. `vercel.json` zeigt `/app`, `/impressum` usw. auf `app.html`.
- Inline-Script im `<head>` setzt das Theme vor dem ersten Paint.
- Kritisches CSS inline, Fonts mit `preload`, `font-display: swap` und angepassten Fallback-Metriken.
- Der Lade-Bildschirm verschwindet von der Landing. Im Dashboard ersetzen Skeletons die Spinner.

## 8. App

Gemeinsame Bibliothek auf Basis von `ui.tsx`: Button, Input, Card, Badge mit Live-Puls, Tabelle, Tabs, Toast, Modal/Sheet, Tooltip, Dropdown, Skeleton. Keine Änderung an Logik, Routen, APIs oder Auth. Builder, Lauf-Ansichten, Leerzustände und `BuildScene` (ohne Wolken, mit Linse) werden übertragen.

## 9. Anti-Kopier-Checkliste (vorher → nachher)

| Punkt | Vorher | Nachher |
|---|---|---|
| Nav-Labels | Produkt, Lösungen, Preise, Sicherheit, Anmelden, Kostenlos starten | Builder, Für Entwickler, Beispiele, Preise, FAQ, Einloggen, Projekt starten |
| Footer | Produkt, Lösungen, Unternehmen, Rechtliches | Bauen, Entwickeln, Lenzo, Rechtliches & Kontakt |
| Akzentverlauf | `linear-gradient(180deg,#3c74da,#2b63ca)` | entfernt, flacher Akzent |
| CTA-Ink | `#0b1220` | entfernt, `--on-accent` |
| Easing | `.16,1,.3,1` und `.34,1.5,.64,1` | Tokens aus §4 |
| H1 | 40px / 600 / −1.2px | `clamp(2.75rem, …)`, 500, −0.035em |
| Hero | Maskottchen auf der Box, zentriert | asymmetrisch, Kistl hinter der Linse |
| Sektionsfolge | Marquee, 2× Schritte, Bento, Tabs, Zahlen | §6 |
| «Für deine X gemacht» | zu prüfen | keine solche Headline |
| Himmel, Wolken, Pastell | Farbflächen, Wolken in `BuildScene` | entfernt |
| Logo-Raster | Tool-Marquee | Werkzeug-Band nur in der Entwickler-Sektion, keine Kacheln |

## 10. Phasen

(a) Tokens, Fonts, Theme, Basis-Komponenten → (b) Hero und Linse → (c) restliche Sektionen → (d) Prerender und Performance → (e) App. Pro Phase ein Commit auf `redesign/linse`, Build grün, Screenshots bei 375/768/1280/1440 in Light und Dark und einmal Reduced Motion. Nichts wird gepusht oder deployt, ohne zu fragen.

**Grenzen beim Prüfen:** Das eingebaute Browserfenster lässt Animationen und Scroll-Effekte nicht immer laufen. Einzelne Momente prüfe ich darum, indem ich Animationen gezielt anhalte. Das Dashboard hinter der Anmeldung kann ich nur mit Testdaten prüfen, nicht mit deinem Konto. Lighthouse läuft lokal gegen den Produktions-Build, falls das Installieren erlaubt wird.

## 11. Entscheidungen, die noch offen sind

1. **Standard-Theme:** Der Auftrag sagt Systemeinstellung, im Dashboard hattest du «Dunkel zuerst» gewählt. Empfehlung: System auf der Landing, und im Dashboard gilt die gespeicherte Wahl.
2. **Beispiele-Galerie:** Empfehlung: echte Screenshots. Café und Coiffeur gibt es schon, Fotografin und Verein würden in Lenzo gebaut (zwei Läufe).
3. **Nav-Punkt «Preise»:** Der Auftrag hat keine Preis-Sektion. Empfehlung: Link auf die Transparenz-Sektion, bis es echte Preise gibt.
4. **Sprachen:** Die Landing ist DE und EN. Das Dashboard hat auch FR und IT. Empfehlung: neue Landing-Texte DE und EN, FR/IT unverändert.

## 12. Entscheid nach dem unslop-Audit: Mittelweg

Geprüft mit [unslop](https://github.com/heydamir/unslop) von Damir Sokolovsky (CC BY 4.0). Die Linse ist das eine leuchtende Element, alles andere bleibt ruhig. Dieser Abschnitt geht den Abschnitten 3 bis 6 vor.

- **Richtung:** Charakter genau, geduldig, ein wenig verspielt. Welt: eine Optikwerkstatt mit geschliffenem Glas, Messing und Prüfstand. Kennzeichen: die Fokus-Marke für alles, was geprüft ist.
- **Akzent:** Messing statt Indigo, `#d9a866` dunkel (9.1:1) und `#8a5a14` hell (5.5:1).
- **Bleibt:** Linse, Kistl, Spektrum nur am Linsenrand und beim «ist online»-Moment, ein Serif-Wort in der Hero-Headline.
- **Glas:** Entscheid vom 10. November 2026: dezentes Liquid Glass bleibt bei Navigation und Prompt, Produktfenster bekommen es nicht. Ohne Glas-Effekt bleiben Korn, farbige Schatten und Akzent-Glow.
- **Entfällt:** Korn, farbige Schatten und Akzent-Glow, Spektrum-Kante und Magnet an den Buttons, Feder-Überschwingen, Dauerwippen von Kistl, Bento-Kacheln (ersetzt durch unterschiedlich grosse Reihen).
- **Headline:** «Ein Satz genügt. Lenzo baut deine *Website*», sagt, was das Produkt tut.
