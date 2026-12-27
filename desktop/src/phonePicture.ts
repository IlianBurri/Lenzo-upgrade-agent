// Ein Bild der Seite fürs Handy (phone.rs): genau der Stand, der zum Übernehmen bereitliegt. Dafür läuft Code vom Agenten,
// darum gilt dieselbe Erlaubnis wie beim Ausprobieren (preview.ts). Ohne sie fragt Lenzo auf dem Handy.
import { invoke } from "./invoke";
import type { Shot } from "./phone";
import { findStart, previewStatus, startPreview, stopPreview } from "./preview";
import { copyClues, loadRule, packagesChanged, saveRule } from "./proof";
import { copyChanges } from "./workCopy";
import { t } from "./i18n";

export interface ShotOf { root: string; agent: string; tree: string }
/** Die eigene Seite (phoneHub.ts), sobald sie läuft: dorthin geht das Bild auch */
let page: { linked(): boolean; picture(act: string, png: string): Promise<void> } | null = null;
export const showOn = (p: typeof page) => { page = p; };
/** Nur bei Dateien, die man auf einer Seite sieht: für eine Änderung an der README braucht es kein Bild */
const WEB = /\.(html?|css|scss|sass|less|jsx|tsx|vue|svelte|astro|svg|png|jpe?g|webp|gif|mdx)$|(^|\/)(public|static|src)\/.*\.(js|ts|mjs)$/i;
export const showsOnPage = (files: { path: string }[]) => files.some((f) => WEB.test(f.path));
/** Auf dem Handy zählt, was schiefging. Die Liste der Aufrufe darunter ist lang und sagt dort nichts. */
export const reason = (output: string) => output.split("\n").filter((l) => l.trim() && !/^\s+at\s|^Node\.js v/.test(l)).join("\n").trim().slice(-400);
/** So lange darf die App brauchen, bis sie eine Adresse meldet */
const START_MAX = 90_000;

interface Way { key: string; command: string; what: "start" | "seite"; page?: string; run?: string; allowed: boolean }
async function wayOf(a: ShotOf): Promise<Way | null> {
  const clues = await copyClues(a.root, a.agent, a.tree), rule = loadRule(a.root, undefined, "start");
  const cmd = findStart(clues.now, rule.own);
  if (cmd) return { key: cmd.key, what: "start", run: cmd.command, command: `${cmd.command}${cmd.scripts.map(([n, s]) => `\n  ${n}: ${s}`).join("")}`, allowed: rule.allowed === cmd.key && !packagesChanged(clues) };
  if (!clues.page) return null;
  const key = `seite:${clues.page}`;
  return { key, what: "seite", page: clues.page, command: t("{file} im Browser anzeigen", { file: clues.page }), allowed: loadRule(a.root, undefined, "seite").allowed === key };
}

export async function canShoot(a: ShotOf): Promise<"ja" | "fragen" | "nein"> {
  try {
    if (!page?.linked() && !(await invoke<boolean>("tg_ready"))) return "nein";
    const c = await copyChanges(a.root, a.agent);
    if (c?.tree !== a.tree || !showsOnPage(c.files)) return "nein";
    const w = await wayOf(a);
    if (!w) return "nein";
    return w.allowed && !(await invoke<boolean>("phone_busy")) ? "ja" : "fragen";
  } catch { return "nein"; }
}

export async function shoot(a: ShotOf, caption: string, to: string, allow?: { key: string; always: boolean }): Promise<Shot> {
  const w = await wayOf(a);
  if (!w) return "nein";
  // Erlaubt ist genau der Befehl, der auf dem Handy stand
  if (!w.allowed && allow?.key !== w.key) return { frage: { key: w.key, command: w.command } };
  if (await invoke<boolean>("phone_busy")) return "belegt";
  if (allow?.always) saveRule(a.root, { ...loadRule(a.root, undefined, w.what), allowed: w.key }, undefined, w.what);
  const picture = async (file: string | null) => {
    const png = await invoke<string | null>("phone_shot", { dir: a.root, agent: a.agent, tree: a.tree, page: file, caption, rows: [], to, key: "" });
    if (png && page?.linked()) await page.picture(to, png);
    return !!png;
  };
  try {
    if (w.page) return (await picture(w.page)) ? "geschickt" : "belegt";
    await startPreview(a.root, a.agent, a.tree, w.run!);
    try {
      for (const end = Date.now() + START_MAX; ;) {
        const s = await previewStatus(a.root, a.agent);
        if (!s || s.tree !== a.tree) return "belegt";
        if (s.state === "laeuft") return (await picture(null)) ? "geschickt" : "belegt";
        if (s.state === "beendet") return { fehler: reason(s.output) || t("App ist von selbst beendet") };
        if (Date.now() > end) return { fehler: t("Lenzo hat noch keine Adresse gefunden. Schau in die Ausgabe.") };
        await new Promise((r) => setTimeout(r, 500));
      }
    } finally {
      // Nur die eigene App wieder beenden
      const s = await previewStatus(a.root, a.agent).catch(() => null);
      if (s?.tree === a.tree) await stopPreview().catch(() => {});
    }
  } catch (e) { return { fehler: String(e) }; }
}
