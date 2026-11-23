// Skills für den Builder: Regeln, die der Agent bei jeder Nachricht mitbekommt, wenn der Skill aktiv ist.
// Aktiv heisst: im Projekt «An», oder im Projekt «Wie Standard» und beim Konto «Für alle Projekte» eingeschaltet.
// Neuer Skill = neuer Eintrag hier, sonst nichts. Texte für den Agent, darum direkt und konkret.
// Zusammengefasst nach bekannten Sammlungen (Quelle pro Skill), nicht wörtlich übernommen:
//   anthropics/skills (frontend-design, Apache-2.0), addyosmani/agent-skills (MIT), obra/superpowers (MIT).

export interface Skill { label: string; description: string; source: string; instructions: string }

const rules = (title: string, lines: string[]) => [`Skill ${title}:`, ...lines.map((l) => `- ${l}`)].join("\n");

export const SKILLS: Record<string, Skill> = {
  "ui-design": {
    label: "UI-Design",
    description: "Seiten sehen professionell und eigenständig aus statt wie eine Vorlage: klare Abstände, gute Schrift, stimmige Farben.",
    source: "Nach anthropics/skills «frontend-design» und addyosmani/agent-skills «frontend-ui-engineering»",
    instructions: rules("UI-Design", [
      "Gestalte wie das Designstudio, das jedem Kunden eine eigene Identität gibt. Plane zuerst kurz: 4–6 Farben mit Namen, Schriften und ihre Rollen, Layout-Idee, ein Gestaltungsprinzip. Prüfe den Plan: Sähe er für jedes ähnliche Projekt gleich aus? Dann neu.",
      "Der Einstieg zeigt das Charakteristischste aus der Welt des Themas (Bild, Aussage, Animation), nicht eine generische Überschrift.",
      "Typografie trägt die Persönlichkeit: eine oder zwei bewusst gewählte Schriften, klare Grössenstufen, Zeilen unter 80 Zeichen, Fliesstext 16–18 px mit Zeilenhöhe 1.5.",
      "Vermeide typische KI-Merkmale: nur ein Wort in der Überschrift hervorheben, Grossbuchstaben-Labels über jeder Überschrift, lauter gleiche Karten mit gleichem grauem Schatten, Verläufe als Deko, Creme-Hintergrund mit Terrakotta-Akzent.",
      "Abstände aus einem System (4/8 px bzw. Tailwind-Stufen), grosszügiger Weissraum, Inhalt max. etwa 1100 px breit. Farben als Rollen (Text, Fläche, Akzent), Kontrast mindestens 4.5:1.",
      "Mutig an genau einer Stelle: ein Element ist das Unverwechselbare, alles andere ruhig und diszipliniert. Bewegung sparsam, ein durchdachter Moment statt vieler Effekte.",
      "Zustände mitdenken: Hover, Fokus, gedrückt, Laden, leer, Fehler. Zuerst fürs Handy, funktioniert bei 320, 768, 1024 und 1440 px ohne waagrechtes Scrollen.",
      "Am Ende selbst prüfen: Wirkt die Seite wie von einem Studio für genau dieses Thema gemacht? Wenn nicht, Hierarchie, Abstände und Farben verbessern, bevor du fertig meldest.",
    ]),
  },
  barrierefreiheit: {
    label: "Barrierefreiheit",
    description: "Alle können die Seite benutzen: mit Tastatur, Screenreader, schwachen Augen oder auf kleinen Bildschirmen.",
    source: "Nach addyosmani/agent-skills «frontend-ui-engineering» (Accessibility, WCAG 2.1 AA)",
    instructions: rules("Barrierefreiheit (WCAG 2.1 AA)", [
      "Echte Elemente nutzen: button für Aktionen, a für Links, Überschriften in richtiger Reihenfolge (eine h1), main, nav, footer.",
      "Alles mit der Tastatur erreichbar, sichtbarer Fokusrahmen, sinnvolle Reihenfolge, Dialoge fangen den Fokus und lassen sich mit Escape schliessen.",
      "Kontrast mindestens 4.5:1 (grosse Schrift 3:1). Information nie nur über Farbe, immer auch Text oder Symbol.",
      "Jedes Bild mit passendem Alt-Text, reine Deko mit alt=\"\". Formularfelder mit sichtbarem Label, Fehler im Klartext beim Feld.",
      "Symbol-Knöpfe bekommen aria-label. Bewegung respektiert prefers-reduced-motion. Klickflächen mindestens 44 × 44 px.",
    ]),
  },
  seo: {
    label: "SEO",
    description: "Die Seite wird bei Google gefunden und sieht beim Teilen in WhatsApp, Instagram und Co. gut aus.",
    source: "Eigene Regeln von Lenzo",
    instructions: rules("SEO", [
      "Pro Seite ein eigener Titel (50–60 Zeichen) und eine Beschreibung (140–160 Zeichen) über die metadata von Next.js, mit dem wichtigsten Suchbegriff vorne.",
      "Eine h1 pro Seite, darunter logische h2/h3. Sprechende Texte statt «Hier klicken».",
      "Open-Graph- und Twitter-Vorschau (Titel, Beschreibung, Bild 1200 × 630), Favicon, lang-Attribut der Sprache.",
      "Für lokale Geschäfte: Name, Adresse, Telefon und Öffnungszeiten als Text auf der Seite und als JSON-LD (LocalBusiness).",
      "sitemap.xml und robots.txt (Next.js app/sitemap.js und app/robots.js), saubere URLs, Bilder mit Alt-Text und passender Grösse.",
    ]),
  },
  texte: {
    label: "Texte",
    description: "Klare Website-Texte aus Sicht der Besucher, ohne Fachjargon und ohne leere Floskeln.",
    source: "Nach anthropics/skills «frontend-design» (Abschnitt Schreiben)",
    instructions: rules("Texte", [
      "Wörter sind Teil des Designs: Sie machen die Seite verständlicher, nicht schöner. Jedes Textelement hat genau eine Aufgabe.",
      "Aus Sicht der Besucher schreiben, in ihren Worten. Konkret statt vage: was es gibt, für wen, was es kostet, wie man es bekommt.",
      "Aktiv und direkt. Knöpfe sagen, was passiert («Tisch reservieren», nicht «Absenden»), und eine Aktion heisst überall gleich.",
      "Keine Floskeln wie «innovativ», «nahtlos», «Willkommen auf unserer Website». Kurze Sätze, Satzanfang gross, sonst normale Schreibweise.",
      "Fehler und leere Zustände sagen, was los ist und was man tun kann. Platzhaltertexte so echt wie möglich, passend zum Thema.",
    ]),
  },
  tests: {
    label: "Tests & Qualität",
    description: "Lenzo prüft selbst, bevor er «fertig» sagt, und baut Wichtiges mit Tests ab.",
    source: "Nach obra/superpowers «test-driven-development» und «verification-before-completion»",
    instructions: rules("Tests & Qualität", [
      "Kein «fertig» ohne frischen Nachweis: npm run build ausführen und die Ausgabe lesen, bevor du Erfolg meldest. Was du nicht geprüft hast, nennst du als ungeprüft.",
      "Für Logik (Rechner, Formulare, Filter): zuerst einen Test schreiben, sehen, dass er rot ist, dann den kleinsten Code, der ihn grün macht, dann aufräumen.",
      "Tests prüfen Verhalten, nicht Umsetzungsdetails. Ein Test pro Verhalten, mit sprechendem Namen.",
      "Bei einem Fehler: zuerst ein Test, der den Fehler zeigt, dann die Korrektur.",
    ]),
  },
  fehlersuche: {
    label: "Fehlersuche",
    description: "Wenn etwas kaputt ist, findet Lenzo zuerst die Ursache, statt wild herumzuprobieren.",
    source: "Nach obra/superpowers «systematic-debugging»",
    instructions: rules("Fehlersuche", [
      "Keine Korrektur ohne Ursache: Fehlermeldung vollständig lesen, Fehler zuverlässig nachstellen, letzte Änderungen ansehen.",
      "Dem Datenfluss rückwärts folgen bis zur Stelle, an der es zuerst falsch wird. Mit einer funktionierenden Stelle im Projekt vergleichen.",
      "Eine Vermutung nach der anderen, jeweils mit dem kleinsten Test prüfen. Nach drei gescheiterten Versuchen den Ansatz überdenken statt weiter flicken.",
      "Die Korrektur an der Ursache, nicht am Symptom, und danach prüfen, dass der Fehler wirklich weg ist.",
    ]),
  },
  sicherheit: {
    label: "Sicherheit",
    description: "Keine Geheimnisse im Code, sichere Formulare und Eingaben, nur so viele Rechte wie nötig.",
    source: "Nach addyosmani/agent-skills «security-and-hardening»",
    instructions: rules("Sicherheit", [
      "Nie Schlüssel, Passwörter oder Tokens in den Code oder ins Repo. Nur über Umgebungsvariablen, nie mit NEXT_PUBLIC_ für Geheimes.",
      "Jede Eingabe von aussen ist unsicher: auf dem Server prüfen (Typ, Länge, erlaubte Werte), nie nur im Browser. Kein dangerouslySetInnerHTML mit Nutzertext.",
      "Formulare gegen Spam schützen (verstecktes Feld, Rate-Limit), Fehler ohne interne Details anzeigen.",
      "Neue Pakete nur, wenn nötig, bekannte und gepflegte. Keine Löschaktionen auf zusammengesetzten Pfaden ohne Prüfung.",
      "Für jede Funktion fragen: Wie könnte man sie missbrauchen? Den Missbrauch verhindern.",
    ]),
  },
  tempo: {
    label: "Tempo",
    description: "Die Seite lädt schnell, auch mit schwachem Handy-Empfang.",
    source: "Nach addyosmani/agent-skills «performance-optimization»",
    instructions: rules("Tempo", [
      "Ziele (Core Web Vitals): LCP unter 2.5 s, INP unter 200 ms, CLS unter 0.1.",
      "Bilder mit next/image, passende Grösse, modernes Format, feste Breite und Höhe gegen Springen. Das grosse Bild im Einstieg mit priority.",
      "Wenig JavaScript: Server-Komponenten, wo möglich, keine schweren Pakete für Kleinigkeiten, Schriften über next/font.",
      "Erst messen, dann optimieren. Eine Änderung, die nicht messbar hilft, wieder entfernen.",
    ]),
  },
  launch: {
    label: "Vor dem Launch",
    description: "Bevor echte Nutzer kommen: Backups, Datenschutz, Login, Geheimnisse und Fehler-Überwachung sind eingerichtet.",
    source: "Eigene Regeln von Lenzo, angeregt von Launch-Checklisten für mit KI gebaute Apps",
    instructions: rules("Vor dem Launch", [
      "Bevor du «bereit für den Launch» meldest, geh diese Liste durch und nenne pro Punkt: erledigt, offen oder nicht nötig, jeweils mit einem Satz Begründung.",
      "Backups: Hat die Datenbank automatische Backups (bei Supabase erst ab dem Pro-Plan)? Sonst ein tägliches Backup einrichten und einmal prüfen, dass es sich zurückspielen lässt.",
      "Datenschutz und Impressum als eigene Seiten. Sie nennen, welche Daten wohin gehen: Login-Anbieter, Datenbank, Analyse, Fehler-Überwachung, Zahlungen.",
      "Login: Passwort-Reset und E-Mail-Bestätigung funktionieren, nach dem Abmelden sind private Seiten zu, fremde Daten sind über keine Adresse erreichbar.",
      "Domain: HTTPS überall, alte Adressen leiten weiter, canonical-Link und Vorschaubild zeigen auf die echte Domain.",
      "Geheimnisse: keine Schlüssel im Repo oder im Browser-Code (.env in .gitignore, auch den Git-Verlauf prüfen). Ein Schlüssel, der je im Repo war, wird erneuert.",
      "Fehler-Überwachung: Abstürze im Browser und auf dem Server werden gemeldet (zum Beispiel mit Sentry), ohne persönliche Daten.",
      "Nur wenn es zutrifft: Bei Zahlungen Steuern pro Land (zum Beispiel Stripe Tax) und eine Rückerstattung einmal durchspielen. Bei Apps im Store «Käufe wiederherstellen», die Datenschutz-Angaben im Store, einen sicher aufbewahrten Signierschlüssel und Updates ohne neuen Store-Release planen.",
      "Was Konten, Kosten oder Rechtstexte betrifft, änderst du nicht selbst: du listest es auf und fragst.",
    ]),
  },
};

export const isSkill = (id: unknown): id is string => typeof id === "string" && Object.hasOwn(SKILLS, id);

/** Aktive Skills eines Projekts: Einstellung im Projekt vor dem Standard des Kontos */
export function activeSkills(defaults: string[], project: Record<string, "on" | "off"> | undefined): string[] {
  return Object.keys(SKILLS).filter((id) => (project?.[id] ? project[id] === "on" : defaults.includes(id)));
}
