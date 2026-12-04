// Quellen einer Websuche aus der Ausgabe von Claude Code lesen (für rare/WebSearch.tsx).
// WebSearch liefert als Ergebnis Text mit «Links: [{"title": …, "url": …}, …]», WebFetch ruft eine einzelne Seite ab.

export interface WebSource { id: string; title: string; url: string }

/** Titel und Adressen aus dem Ergebnis von WebSearch (JSON-Liste oder einzelne Paare), ohne Doppelte */
export function parseSearchLinks(text: string): WebSource[] {
  const out: WebSource[] = [];
  const add = (title: string, url: string) => {
    if (!/^https?:\/\//i.test(url) || out.some((s) => s.url === url)) return;
    out.push({ id: url, title: title.trim() || hostOf(url), url });
  };
  const list = text.match(/Links:\s*(\[[\s\S]*?\])\s*(?:\n|$)/);
  if (list) {
    try {
      const data = JSON.parse(list[1]);
      if (Array.isArray(data)) for (const d of data) if (d && typeof d.url === "string") add(String(d.title ?? ""), d.url);
    } catch { /* weiter mit den einzelnen Paaren */ }
  }
  for (const m of text.matchAll(/"title"\s*:\s*"((?:[^"\\]|\\.)*)"\s*,\s*"url"\s*:\s*"((?:[^"\\]|\\.)*)"/g)) {
    try { add(JSON.parse(`"${m[1]}"`), JSON.parse(`"${m[2]}"`)); } catch { /* kaputtes Paar */ }
  }
  return out;
}

/** Text eines tool_result (Zeichenkette oder Liste von Textblöcken) */
export function resultText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((c) => (c && typeof c === "object" && "text" in c ? String((c as { text: unknown }).text) : "")).join("\n");
  return "";
}

export const hostOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; } };
/** developer.mozilla.org → «mozilla» */
export const siteName = (url: string) => { const p = hostOf(url).split("."); return p.length > 1 ? p[p.length - 2] : p[0]; };
/** Gleichbleibende Farbe pro Seite (für das Buchstaben-Symbol, ohne Favicon von fremden Servern) */
export function siteHue(url: string): number {
  let h = 2166136261;
  for (const ch of siteName(url)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return (h >>> 0) % 360;
}
