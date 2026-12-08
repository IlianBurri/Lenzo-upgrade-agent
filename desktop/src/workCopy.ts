// Arbeitskopien der Agenten (copies.rs): Agenten im Team arbeiten in ihrem eigenen Git-Worktree. Ins Projekt kommt ihre
// Arbeit erst, wenn du sie übernimmst (CopyCard.tsx). Der allgemeine Chat arbeitet immer direkt im Projekt.
import { invoke } from "@tauri-apps/api/core";

export interface CopyPlace { path: string; copy: boolean; reason: string }
export interface CopyFile { path: string; status: string; added: number | null; removed: number | null }
export interface CopyChanges { tree: string; files: CopyFile[] }

export const prepareCopy = (dir: string, agent: string) => invoke<CopyPlace>("copy_prepare", { dir, agent });
export const copyChanges = (dir: string, agent: string) => invoke<CopyChanges | null>("copy_changes", { dir, agent });
export const copyDiff = (dir: string, agent: string, tree: string, path: string) => invoke<string>("copy_diff", { dir, agent, tree, path });
/** Gibt die Dateien mit Konflikt zurück; leer = alles ist im Projekt */
export const takeCopy = (dir: string, agent: string, tree: string) => invoke<string[]>("copy_take", { dir, agent, tree });
/** Kennung des letzten Übernehmens, solange es sich zurücknehmen lässt */
export const takenCopy = (dir: string, agent: string) => invoke<string | null>("copy_taken", { dir, agent });
/** conflicts: dieselben Stellen wurden weiterbearbeitet, dann ist nichts passiert. open: die Änderungen liegen wieder auf der Karte. */
export const undoCopy = (dir: string, agent: string, id: string) => invoke<{ conflicts: string[]; open: boolean }>("copy_undo", { dir, agent, id });
export const discardCopy = (dir: string, agent: string) => invoke<void>("copy_discard", { dir, agent });
export const catchUpCopy = (dir: string, agent: string) => invoke<string[]>("copy_catch_up", { dir, agent });
/** Kopie aufräumen, wenn nichts offen ist */
export const releaseCopy = (dir: string, agent: string) => invoke<boolean>("copy_release", { dir, agent });

export const filesLabel = (n: number) => `${n} ${n === 1 ? "Datei" : "Dateien"}`;
const some = (files: string[], max = 8) => files.slice(0, max).join(", ") + (files.length > max ? ` und ${files.length - max} weitere` : "");

/** Was nach «Rückgängig» im Chat steht */
export const undoNote = (r: { conflicts: string[]; open: boolean }) => (r.conflicts.length
  ? `Nicht zurückgenommen: Dieselben Stellen wurden inzwischen weiterbearbeitet (${some(r.conflicts)}). Dein Projekt ist unverändert.`
  : `Zurückgenommen. Was du seither selbst geändert hast, ist geblieben. ${r.open ? "Die Änderungen des Agenten liegen wieder offen auf der Karte." : "Die neue Arbeit des Agenten passt nicht dazu, darum ist seine Kopie unverändert."}`);

/** Was der Agent über seinen Arbeitsort wissen muss (am Anfang einer Sitzung) */
export const copyBrief = (project: string) => [
  `Du arbeitest in deiner eigenen Kopie des Projekts (Git-Worktree), nicht im Projektordner ${project} selbst. So kommst du anderen Agenten nicht in die Quere.`,
  "Ändere Dateien nur in deinem Arbeitsordner. Committe, pushe und wechsle keine Branches, ausser ich verlange es ausdrücklich: Ich prüfe deine Änderungen und übernehme sie selbst ins Projekt.",
].join(" ");

/** Zusatz zum Ergebnis an den Auftraggeber: die Änderungen sind noch nicht im Projekt */
export const pendingNote = (agent: string, c: CopyChanges | null) => (c?.files.length
  ? `\n\n(Hinweis von Lenzo: ${agent} hat ${filesLabel(c.files.length)} geändert: ${some(c.files.map((f) => f.path))}. Das liegt noch in der Arbeitskopie und wartet darauf, dass der Nutzer es übernimmt. Im Projekt und bei den anderen Agenten ist es bis dahin nicht sichtbar. Vergib nichts, was darauf aufbaut, bevor es übernommen ist.)`
  : "");

/** Auftrag nach einem Konflikt: der neue Stand liegt schon in der Kopie */
export const conflictPrompt = (files: string[]) => (files.length
  ? `Im Projekt hat sich inzwischen etwas geändert, das sich mit deinen Änderungen überschneidet. Ich habe den neuen Stand in deine Kopie geholt. In diesen Dateien gibt es Konflikte, meist mit Marken (<<<<<<<, =======, >>>>>>>): ${some(files, 30)}. Der obere Teil ist der Stand im Projekt, der untere sind deine Änderungen. Löse sie so auf, dass beides erhalten bleibt, entferne alle Marken und prüfe das Ergebnis. Bist du unsicher, was gelten soll, frag mich.`
  : "Im Projekt hat sich inzwischen etwas geändert. Ich habe den neuen Stand in deine Kopie geholt, Konflikte gab es keine. Prüfe kurz, ob deine Änderungen noch passen.");
