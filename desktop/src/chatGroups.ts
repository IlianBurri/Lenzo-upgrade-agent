// Chat-Verlauf wie bei Claude: Zwischentexte und Werkzeug-Schritte eines Auftrags werden zu einem aufklappbaren
// Block zusammengefasst. Sichtbar bleiben deine Nachrichten, die Antwort am Ende, Fehler und Karten mit Knöpfen.

export interface GroupItem { kind: string; open?: boolean; hasCard?: boolean; /** Hinweis von Lenzo: kein Schritt des Agenten */ aside?: boolean }
type Segment = { type: "item"; index: number } | { type: "work"; key: number; indices: number[]; running: boolean };

/** Immer sichtbar, nie im Block */
const visible = (it: GroupItem) => it.kind === "user" || it.kind === "error" || it.kind === "note" || it.kind === "check" || !!it.hasCard;

/** Verlauf in Abschnitte teilen. `busy`: der letzte Auftrag läuft noch (dann bleibt nur der Text sichtbar, der gerade entsteht). */
export function groupItems(items: GroupItem[], busy: boolean): Segment[] {
  const out: Segment[] = [];
  // Aufträge: jede Nachricht von dir beginnt einen neuen
  const turns: number[][] = [];
  items.forEach((it, i) => { if (it.kind === "user" || turns.length === 0) turns.push([]); turns[turns.length - 1].push(i); });
  turns.forEach((turn, t) => {
    const running = busy && t === turns.length - 1;
    // Antwort am Ende: der letzte Text des Agenten, nach dem kein Schritt mehr kam (läuft er noch: nur der, der gerade entsteht)
    let answer = -1;
    for (let k = turn.length - 1; k >= 0; k--) {
      const it = items[turn[k]];
      if (it.kind === "assistant") { if (!running || it.open) answer = turn[k]; break; }
      if (!visible(it) && it.kind !== "memory" && !it.aside) break;
    }
    let work: number[] = [];
    const flush = () => { if (work.length) out.push({ type: "work", key: work[0], indices: work, running: false }); work = []; };
    for (const i of turn) {
      const it = items[i];
      if (visible(it) || i === answer) { flush(); out.push({ type: "item", index: i }); }
      else work.push(i);
    }
    flush();
    // Läuft der Auftrag noch: sein letzter Block ist die laufende Arbeit. Gibt es noch keinen und entsteht gerade
    // kein Text, zeigt ein leerer Block «Arbeitet».
    if (running) {
      const start = out.findIndex((x) => x.type === "item" && x.index === turn[0]);
      const own = out.slice(start < 0 ? 0 : start);
      const lastWork = [...own].reverse().find((x): x is Extract<Segment, { type: "work" }> => x.type === "work");
      if (lastWork) lastWork.running = true;
      else if (!(answer >= 0 && items[answer].open)) out.push({ type: "work", key: -1 - t, indices: [], running: true });
    }
  });
  return out;
}

/** Beschriftung des Blocks: «Arbeitet …» oder «3 Schritte · 2 Gedanken» */
export function workLabel(kinds: string[], running: boolean): string {
  const steps = kinds.filter((k) => k !== "assistant" && k !== "memory").length;
  const thoughts = kinds.filter((k) => k === "assistant").length;
  if (running) return "Arbeitet";
  const parts = [];
  if (steps) parts.push(`${steps} ${steps === 1 ? "Schritt" : "Schritte"}`);
  if (thoughts) parts.push(`${thoughts} ${thoughts === 1 ? "Gedanke" : "Gedanken"}`);
  return parts.join(" · ") || "Gedanken";
}
