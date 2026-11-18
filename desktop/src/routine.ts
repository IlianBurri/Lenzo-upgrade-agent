// Routinen (routine.rs): aufgezeichnete Abläufe im Lenzo-Browser. Hier: Aufnahme aufräumen, Felder für Werte, die sich
// ändern ({monat}), und kurze Beschreibungen für die Anzeige.
export interface Target { tag: string; text?: string; label?: string; name?: string; type?: string; css?: string; href?: string }
export type Step =
  | { a: "open"; url: string }
  | { a: "click"; target: Target }
  | { a: "type"; target: Target; text: string; secret?: boolean; submit?: boolean }
  | { a: "select"; target: Target; value: string };
export interface Routine { name: string; note?: string; steps: Step[]; fields: string[]; createdAt: number }

const same = (a: Target, b: Target) => a.css === b.css && a.name === b.name && a.label === b.label && a.text === b.text && a.tag === b.tag;

/** Aufnahme aufräumen: gleiche Seite nicht zweimal hintereinander, nur die letzte Eingabe pro Feld, Klick ins Feld vor dem Tippen weg */
export function tidy(raw: Step[]): Step[] {
  const out: Step[] = [];
  for (const s of raw) {
    const prev = out[out.length - 1];
    if (s.a === "open" && prev?.a === "open") { out[out.length - 1] = s; continue; }
    if (s.a === "open" && prev && "url" in prev && prev.url === s.url) continue;
    if (s.a === "type" && prev?.a === "type" && same(prev.target, s.target)) { out[out.length - 1] = { ...s, submit: s.submit || prev.submit }; continue; }
    if (s.a === "type" && prev?.a === "click" && same(prev.target, s.target)) { out[out.length - 1] = s; continue; }
    out.push(s);
  }
  return out;
}

const FIELD = /\{([\p{L}\p{N}_ -]{1,40})\}/gu;
/** Felder einer Routine, in der Reihenfolge des ersten Auftretens */
export function fieldsOf(steps: Step[]): string[] {
  const seen = new Set<string>();
  for (const s of steps) {
    const text = s.a === "type" ? s.text : s.a === "select" ? s.value : "";
    for (const m of text.matchAll(FIELD)) seen.add(m[1].trim());
  }
  return [...seen];
}

/** Eingabe eines Schritts zum Feld machen: «November» → {monat} */
export function makeField(steps: Step[], index: number, name: string): Step[] {
  const key = name.trim().toLowerCase().replace(/[^\p{L}\p{N}_ -]/gu, "").slice(0, 40);
  if (!key) return steps;
  return steps.map((s, i) => (i !== index ? s : s.a === "type" && !s.secret ? { ...s, text: `{${key}}` } : s.a === "select" ? { ...s, value: `{${key}}` } : s));
}

const what = (t: Target) => t.label || t.text || t.name || t.href || t.tag;
/** Ein Schritt in einem Satz */
export function describeStep(s: Step): string {
  if (s.a === "open") { try { const u = new URL(s.url); return `Öffnet ${u.hostname}${u.pathname === "/" ? "" : u.pathname}`; } catch { return `Öffnet ${s.url}`; } }
  if (s.a === "click") return `Klickt «${what(s.target)}»`;
  if (s.a === "select") return `Wählt «${s.value}» bei «${what(s.target)}»`;
  if (s.secret) return `«${what(s.target)}»: gibst du selbst ein`;
  return `Tippt «${s.text}» in «${what(s.target)}»${s.submit ? " und schickt ab" : ""}`;
}

export function newRoutine(name: string, steps: Step[], note = ""): Routine {
  return { name: name.trim(), note: note.trim() || undefined, steps, fields: fieldsOf(steps), createdAt: Date.now() };
}
