// Befehle der Palette und wie sie zur Eingabe passen: zusammenhängende Treffer und Wortanfänge zählen mehr,
// sonst reichen die Buchstaben in der richtigen Reihenfolge («nproj» findet «Neues Projekt»).

export interface Command<I = unknown> {
  id: string;
  label: string;
  group: string;
  detail?: string;
  keys?: string;
  icon?: I;
  /** Weitere Suchwörter, die nicht angezeigt werden */
  words?: string;
  run: () => void;
}

const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Punkte für einen Text, null wenn er nicht passt */
export function score(text: string, query: string): number | null {
  const t = fold(text), q = fold(query).trim();
  if (!q) return 0;
  const at = t.indexOf(q);
  if (at >= 0) {
    const starts = at === 0 || /\W/.test(t[at - 1]);
    const whole = starts && (at + q.length === t.length || /\W/.test(t[at + q.length]));
    return 100 - Math.min(at, 50) + (starts ? 50 : 0) + (whole ? 20 : 0);
  }
  // Buchstaben der Reihe nach, Wortanfänge bevorzugt. Weit verstreute Treffer zählen nicht.
  const letters = q.replace(/\s+/g, "");
  let pts = 0, i = 0;
  for (const ch of letters) {
    const j = t.indexOf(ch, i);
    if (j < 0) return null;
    pts += j === 0 || /\W/.test(t[j - 1]) ? 8 : j === i ? 4 : 0;
    i = j + 1;
  }
  return pts >= letters.length * 4 ? pts : null;
}

export function rankCommands<I>(commands: Command<I>[], query: string): Command<I>[] {
  if (!query.trim()) return commands;
  return commands
    .map((c, i) => {
      const own = score(c.label, query);
      // Gruppe, Pfad und Suchwörter nur als zusammenhängender Text, sonst passt fast alles
      const extra = fold(`${c.group} ${c.detail ?? ""} ${c.words ?? ""}`).includes(fold(query).trim()) ? 40 : null;
      const s = own ?? (extra === null ? null : extra / 2);
      return { c, i, s };
    })
    .filter((x): x is { c: Command<I>; i: number; s: number } => x.s !== null)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.c);
}
