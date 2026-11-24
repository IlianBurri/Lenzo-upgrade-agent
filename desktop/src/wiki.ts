// «Wissen» (wiki.rs): Seiten als Markdown, verlinkt mit [[Seitenname]] wie in Obsidian.
// Der Editor (Milkdown) kennt [[…]] nicht und würde die Klammern beim Speichern maskieren. Darum wird beim Laden
// aus [[Name]] ein normaler Link [Name](#wiki=Name), beim Speichern wieder [[Name]]. Die Dateien bleiben Obsidian-tauglich.

export interface WikiEntry { path: string; dir: boolean; modified: number }

/** «Lenzo/Plan.md» → «Plan» */
export const titleOf = (path: string) => (path.split("/").pop() ?? path).replace(/\.md$/i, "");
export const dirOf = (path: string) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");

const WIKI = /\[\[([^\]|\n]+?)(?:\|([^\]\n]+))?\]\]/g;

/** Präfix der internen Links im Editor (ein Anker: andere Schemata zeigt der Editor nicht als Link an) */
export const WIKI_HREF = "#wiki=";
/** Datei → Editor: [[Name]] und [[Name|Text]] als Links mit «#wiki=» */
export function toEditor(md: string): string {
  return md.replace(WIKI, (_, target: string, alias?: string) => `[${(alias ?? target).trim()}](${WIKI_HREF}${encodeURIComponent(target.trim())})`);
}

/** Editor → Datei: Links mit «#wiki=» und maskierte \[\[…\]\] wieder als [[…]], Listen mit «-» wie in Obsidian */
export function fromEditor(md: string): string {
  return md
    .replace(/\[([^\]\n]+)\]\(#wiki=([^)\s]+)\)/g, (_, text: string, enc: string) => {
      const target = safeDecode(enc);
      return text.trim() === target ? `[[${target}]]` : `[[${target}|${text.trim()}]]`;
    })
    .replace(/\\\[\\\[([^\]\n]+?)\\?\]\\?\]/g, "[[$1]]")
    .replace(/^(\s*)\* /gm, "$1- ");
}
const safeDecode = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };

/** Alle Ziele, auf die eine Seite verlinkt ([[…]] und Markdown-Links auf .md) */
export function linksIn(md: string): string[] {
  const out = new Set<string>();
  for (const m of md.matchAll(WIKI)) out.add(m[1].trim());
  for (const m of md.matchAll(/\]\(([^)\s]+\.md)\)/gi)) if (!/^[a-z]+:\/\//i.test(m[1])) out.add(titleOf(safeDecode(m[1])));
  return [...out];
}

/** Ziel eines Links finden: zuerst gleicher Ordner, dann irgendwo (ohne Gross/Klein). Sonst eine neue Seite im gleichen Ordner. */
export function resolveLink(target: string, from: string, pages: string[]): { path: string; exists: boolean } {
  const want = target.replace(/\.md$/i, "").trim();
  const lower = want.toLowerCase();
  const dir = dirOf(from);
  const byPath = pages.find((p) => p.replace(/\.md$/i, "").toLowerCase() === lower);
  const sameDir = pages.find((p) => dirOf(p) === dir && titleOf(p).toLowerCase() === lower);
  const anywhere = pages.find((p) => titleOf(p).toLowerCase() === lower);
  const hit = byPath ?? sameDir ?? anywhere;
  if (hit) return { path: hit, exists: true };
  const clean = want.replace(/[\\:*?"<>|]/g, "-");
  return { path: want.includes("/") ? `${clean}.md` : `${dir ? `${dir}/` : ""}${clean}.md`, exists: false };
}

/** Seiten, die auf `path` verlinken */
export function backlinks(path: string, contents: Record<string, string>): string[] {
  const pages = Object.keys(contents);
  return pages.filter((p) => p !== path && linksIn(contents[p]).some((t) => resolveLink(t, p, pages).path === path)).sort();
}

/** Bildpfad im Markdown (relativ zur Seite) → Pfad im Wissen */
export function assetPath(url: string, page: string): string | null {
  if (/^([a-z]+:|\/\/|#)/i.test(url)) return null;
  const parts = [...(dirOf(page) ? dirOf(page).split("/") : []), ...safeDecode(url).split("/")];
  const out: string[] = [];
  for (const p of parts) {
    if (!p || p === ".") continue;
    if (p === "..") { if (!out.length) return null; out.pop(); } else out.push(p);
  }
  return out.join("/");
}
/** Pfad im Wissen → wie die Seite darauf verweist (z. B. ../_anhaenge/bild.png) */
export function relativeTo(page: string, target: string): string {
  const up = dirOf(page) ? dirOf(page).split("/").length : 0;
  return `${"../".repeat(up)}${target.split("/").map(encodeURIComponent).join("/")}`;
}

/** Neue Seite: freier Name im Ordner (Neue Seite, Neue Seite 2, …) */
export function freePage(dir: string, pages: string[], base = "Neue Seite"): string {
  const taken = new Set(pages.map((p) => p.toLowerCase()));
  for (let i = 1; ; i++) {
    const p = `${dir ? `${dir}/` : ""}${i === 1 ? base : `${base} ${i}`}.md`;
    if (!taken.has(p.toLowerCase())) return p;
  }
}
