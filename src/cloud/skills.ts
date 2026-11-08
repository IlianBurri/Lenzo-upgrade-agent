// Skills für den Builder: Regeln, die der Agent bei jeder Nachricht mitbekommt, wenn der Skill aktiv ist.
// Aktiv heisst: im Projekt «An», oder im Projekt «Wie Standard» und beim Konto «Für alle Projekte» eingeschaltet.
// Neuer Skill = neuer Eintrag hier, sonst nichts. Texte für den Agent, darum direkt und konkret.

export interface Skill { label: string; description: string; instructions: string }

export const SKILLS: Record<string, Skill> = {
  "ui-design": {
    label: "UI-Design",
    description: "Seiten sehen professionell aus: klare Abstände, gute Schrift, stimmige Farben, sauber auf dem Handy.",
    instructions: [
      "Skill UI-Design: Gestalte wie ein erfahrener Designer, nicht wie eine Vorlage.",
      "- Raster und Abstände: ein Abstandssystem (4/8 px, Tailwind-Stufen), grosszügiger Weissraum, Inhalte max. etwa 1100 px breit, Fliesstext max. 65 Zeichen pro Zeile.",
      "- Typografie: höchstens zwei Schriften, klare Hierarchie (eine grosse Überschrift pro Abschnitt, ruhiger Fliesstext 16–18 px, Zeilenhöhe 1.5), keine Grossbuchstaben-Wände.",
      "- Farbe: eine Hauptfarbe passend zum Thema, neutrale Flächen, Akzentfarbe sparsam für Handlungen. Kontrast mindestens 4.5:1 für Text.",
      "- Aufbau: starker Einstieg (Hero mit klarer Aussage und einem Hauptknopf), dann Abschnitte mit je einer Aufgabe, am Ende Kontakt oder nächster Schritt.",
      "- Komponenten: Knöpfe mit klaren Zuständen (Hover, Fokus, gedrückt), Karten mit sanften Schatten oder feinen Rändern, abgerundete Ecken einheitlich.",
      "- Bilder: echte, thematisch passende Motive (SVG-Illustrationen oder placehold.co mit sinnvollen Grössen), nie verzerrt, immer mit Alt-Text.",
      "- Responsiv: zuerst für das Handy denken, Navigation auf dem Handy als einfaches Menü, keine waagrechte Scrollleiste.",
      "- Bewegung: nur dezent (Einblenden, leichtes Anheben bei Hover), respektiere prefers-reduced-motion.",
      "- Prüfe am Ende selbst: Wirkt die Seite wie von einem Studio gemacht? Wenn nicht, verbessere Abstände, Hierarchie und Farben, bevor du fertig meldest.",
    ].join("\n"),
  },
};

export const isSkill = (id: unknown): id is string => typeof id === "string" && Object.hasOwn(SKILLS, id);

/** Aktive Skills eines Projekts: Einstellung im Projekt vor dem Standard des Kontos */
export function activeSkills(defaults: string[], project: Record<string, "on" | "off"> | undefined): string[] {
  return Object.keys(SKILLS).filter((id) => (project?.[id] ? project[id] === "on" : defaults.includes(id)));
}
