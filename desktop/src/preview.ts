// «Ausprobieren»: die App aus der Kopie des Agenten starten, bevor du die Änderungen übernimmst (preview.rs, Anzeige in TryRow.tsx).
// Dabei läuft Code vom Agenten. Darum fragt Lenzo wie bei den Tests einmal pro Projekt, und nochmals, sobald der Befehl oder
// seine Skripte anders sind. Die Erlaubnis ist eine eigene: Wer Tests erlaubt, hat noch keinen Server erlaubt.
import { invoke } from "./invoke";
import { build, manager, readPkg, type Check, type Clue } from "./proof";
import { t as tr } from "./i18n";

/** Womit startet die App? Dein eigener Befehl, sonst das Skript «dev», sonst «start» */
export function findStart(clues: Clue[], own = ""): Check | null {
  const scripts = readPkg(clues)?.scripts ?? {};
  if (own.trim()) return build(own.trim(), "eigen", scripts);
  const name = ["dev", "start"].find((n) => scripts[n]);
  return name ? build(`${manager(clues)} run ${name}`, "eigen", scripts) : null;
}

/** So wie Rust es meldet */
export interface RunStatus { tree: string; state: "startet" | "laeuft" | "beendet"; url: string | null; output: string; missing: string[]; code: number | null; seconds: number }
/** Bevor etwas läuft: nichts, Erlaubnis nötig, kein Startbefehl, neue Pakete fehlen, wird vorbereitet, ging nicht */
export type Before =
  | { state: "bereit" | "keine" | "vorbereiten" }
  | { state: "fragen"; check: Check; changed: boolean; force: boolean }
  | { state: "pakete" }
  | { state: "fehler"; text: string };

type Look = "ruhig" | "laeuft" | "gut" | "fragen" | "unklar";
/** Nach so vielen Sekunden ohne Adresse sagt Lenzo, dass etwas nicht stimmen könnte */
const SLOW = 20;

/** Überschrift, Zusatz und Zeichen der Zeile. `tree`: der Stand, den die Karte gerade zeigt. */
export function tryText(before: Before, run: RunStatus | null, tree: string, name: string, tester = ""): { look: Look; title: string; note: string } {
  if (before.state === "vorbereiten") return { look: "laeuft", title: tr("App wird vorbereitet…"), note: "" };
  if (before.state === "fragen") return { look: "fragen",
    title: before.changed ? tr("Der Start-Befehl ist jetzt anders") : tr("Darf Lenzo die App starten?"),
    note: before.changed ? tr("Er oder seine Skripte wurden geändert, seit du ihn erlaubt hast. Schau ihn dir an, bevor er läuft.") : tr("Dabei läuft auf deinem Rechner auch Code, den der Agent geschrieben hat.") };
  if (before.state === "keine") return { look: "unklar", title: tr("Kein Start-Befehl gefunden"), note: tr("In package.json gibt es kein Skript «dev» oder «start».") };
  if (before.state === "pakete") return { look: "unklar", title: tr("Neue Pakete"), note: tr("Die Änderungen brauchen andere Pakete als das Projekt. Sind sie dort noch nicht installiert, startet die App vielleicht nicht.") };
  if (before.state === "fehler") return { look: "unklar", title: tr("App konnte nicht starten"), note: before.text };
  const env = run?.missing.length ? tr("In der Kopie fehlt {files}. Lenzo kopiert solche Dateien nicht, weil oft Schlüssel darin stehen.", { files: run.missing.join(", ") }) : "";
  const join = (...parts: string[]) => parts.filter(Boolean).join(" ");
  if (run?.state === "startet") return { look: "laeuft", title: tr("App startet…"), note: run.seconds >= SLOW ? join(tr("Lenzo hat noch keine Adresse gefunden. Schau in die Ausgabe."), env) : "" };
  if (run?.state === "laeuft") return run.tree === tree
    ? { look: "gut", title: tr("App läuft"), note: [run.url, env].filter(Boolean).join(" · ") }
    : { look: "fragen", title: tr("App läuft mit einem älteren Stand"), note: tr("{name} hat seither weitergearbeitet. Starte neu, um das Neue zu sehen.", { name }) };
  if (run?.state === "beendet") return { look: "unklar", title: tr("App ist von selbst beendet"), note: join(tr("Der Grund steht meistens in der Ausgabe."), env) };
  return { look: "ruhig", title: tr("Läuft die App auch wirklich?"), note: tr("Starte sie selbst oder lass {tester} sie durchklicken. Der Test braucht etwas vom Abo.", { tester }) };
}

export const startPreview = (dir: string, agent: string, tree: string, command: string) => invoke<void>("preview_start", { dir, agent, tree, command });
export const stopPreview = () => invoke<void>("preview_stop");
export const previewStatus = (dir: string, agent: string) => invoke<RunStatus | null>("preview_status", { dir, agent });
