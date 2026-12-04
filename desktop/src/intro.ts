// Ein bestehendes Projekt kennenlernen: ein Agent liest es einmal durch, schreibt eine kurze Übersicht nach
// .lenzo/projekt.md und merkt sich 5–15 Punkte im Projekt-Gedächtnis (Blöcke «lenzo-merken», memory.ts).
// Jeder Agent bekommt die Übersicht danach zu Beginn seiner Sitzung.

export const PROJECT_MD = ".lenzo/projekt.md";
const MAX_BRIEF = 5000;
type Store = Pick<Storage, "getItem" | "setItem">;
const skipKey = (root: string) => `lenzo.introSkip:${root}`;

/** Auftrag an den Agenten, der das Projekt kennenlernt */
export function introPrompt(name: string): string {
  return [
    `Lerne das Projekt «${name}» kennen, bevor wir daran arbeiten. Ändere dabei keinen Code.`,
    "1. Lies README, Paket- und Build-Dateien (package.json, Cargo.toml, pyproject.toml, Dockerfile …), die Ordnerstruktur und ein paar zentrale Dateien.",
    `2. Schreib eine kurze Übersicht nach ${PROJECT_MD} mit diesen Abschnitten: Zweck, Stack, Aufbau (wichtige Ordner und Dateien), Starten und Testen (genaue Befehle), Konventionen, Offene Punkte und Risiken. Höchstens etwa 80 Zeilen, nur was du im Code gesehen hast.`,
    "3. Merk dir zusätzlich 5 bis 15 kurze, nützliche Punkte für das Projekt (je ein Merken-Block mit scope «projekt»), zum Beispiel wie man die Tests startet oder wo die Konfiguration liegt.",
    "Antworte am Ende mit drei bis fünf Sätzen: was das Projekt ist und was dir aufgefallen ist.",
  ].join("\n");
}

/** Übersicht für den Start jeder Sitzung, gekürzt */
export function projectBrief(md: string): string {
  const t = md.trim();
  if (!t) return "";
  const body = t.length > MAX_BRIEF ? `${t.slice(0, MAX_BRIEF)}\n…(gekürzt, ganze Datei: ${PROJECT_MD})` : t;
  return `Was über dieses Projekt bekannt ist (${PROJECT_MD}):\n\n${body}`;
}

/** Nachfragen, ob Lenzo das Projekt kennenlernen soll: nur bei bestehenden Projekten ohne Übersicht und Gedächtnis */
export function shouldOfferIntro(o: { draft: boolean; isNew: boolean; hasProjectMd: boolean; hasMemory: boolean; root: string }, s: Pick<Storage, "getItem"> = localStorage): boolean {
  if (o.draft || o.isNew || o.hasProjectMd || o.hasMemory) return false;
  return s.getItem(skipKey(o.root)) !== "1";
}
/** «Nicht jetzt»: für dieses Projekt nicht mehr fragen (über die Befehle bleibt es möglich) */
export const skipIntro = (root: string, s: Store = localStorage) => s.setItem(skipKey(root), "1");
