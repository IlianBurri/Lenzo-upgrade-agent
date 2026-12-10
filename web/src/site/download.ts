// Download der Desktop-App: Betriebssystem erkennen und aus der neuesten Version auf GitHub die passende Datei wählen.
// Reine Funktionen ohne Netzwerk, damit man sie testen kann; der Knopf (DownloadButton.tsx) ruft GitHub erst beim Klick auf,
// nicht beim Laden der Seite: Besucher schicken so nichts an GitHub, bevor sie selbst etwas herunterladen wollen.

export type Os = "windows" | "mac" | "linux";
export const OSES: Os[] = ["windows", "mac", "linux"];

export interface Asset { name: string; browser_download_url: string }
export interface Release { tag_name: string; html_url: string; assets: Asset[] }

/**
 * Frühere Versionen vor diesem Stand gehören zur alten App mit Lenzo-Konto und Cloud, die es nicht mehr gibt. Solange die
 * neueste Version darunter liegt, bietet die Seite sie nicht zum Download an. Beim ersten neuen Release anpassen oder löschen.
 */
export const MIN_VERSION: [number, number, number] = [0, 3, 0];

type Nav = { platform?: string; userAgent?: string; maxTouchPoints?: number; userAgentData?: { platform?: string } };

/** Das System des Besuchers, oder null auf dem Handy und bei Unbekanntem (dann gibt es keine Desktop-Datei zu raten) */
export function detectOs(nav: Nav): Os | null {
  const ua = nav.userAgent ?? "";
  const platform = nav.userAgentData?.platform || nav.platform || "";
  if (/android|iphone|ipad|ipod|mobile/i.test(ua)) return null;
  // iPadOS meldet sich als Mac, hat aber einen Touchscreen
  if (/mac/i.test(platform) && (nav.maxTouchPoints ?? 0) > 1) return null;
  if (/win/i.test(platform) || /windows/i.test(ua)) return "windows";
  if (/mac/i.test(platform) || /macintosh|mac os x/i.test(ua)) return "mac";
  if (/linux|x11/i.test(platform) || /linux|x11/i.test(ua)) return /cros/i.test(ua) ? null : "linux";
  return null;
}

/** Versionsnummer aus dem Namen einer Version («desktop-v0.2.7» → [0, 2, 7]) */
export function versionOf(tag: string): [number, number, number] | null {
  const m = /(\d+)\.(\d+)\.(\d+)/.exec(tag);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** Ist die Version neu genug, um sie auszuliefern? */
export function isCurrent(tag: string, min: [number, number, number] = MIN_VERSION): boolean {
  const v = versionOf(tag);
  if (!v) return false;
  for (let i = 0; i < 3; i++) if (v[i] !== min[i]) return v[i] > min[i];
  return true;
}

const SIG = /\.sig$/i;

/** Die passende Datei für ein System. Linux: AppImage läuft überall, sonst .deb, sonst .rpm. */
export function pickAsset(assets: Asset[], os: Os): Asset | null {
  const files = assets.filter((a) => !SIG.test(a.name));
  const first = (...tests: RegExp[]) => { for (const t of tests) { const a = files.find((f) => t.test(f.name)); if (a) return a; } return null; };
  if (os === "windows") return first(/setup\.exe$/i, /\.exe$/i, /\.msi$/i);
  if (os === "mac") return first(/\.dmg$/i);
  return first(/\.AppImage$/i, /\.deb$/i, /\.rpm$/i);
}

/** Für welche Systeme gibt es in dieser Version eine Datei? */
export const availableOs = (assets: Asset[]): Os[] => OSES.filter((os) => pickAsset(assets, os));

export type Outcome =
  | { kind: "file"; url: string; name: string }
  /** Es gibt keine aktuelle Version: der Besucher bekommt den Hinweis auf die Terminal-Version */
  | { kind: "soon" }
  /** Die aktuelle Version hat für dieses System keine Datei */
  | { kind: "none"; os: Os };

/** Was passiert beim Klick auf «Herunterladen» für `os`, mit der neuesten Version von GitHub? */
export function decide(release: Release | null, os: Os): Outcome {
  if (!release || !isCurrent(release.tag_name)) return { kind: "soon" };
  const a = pickAsset(release.assets, os);
  return a ? { kind: "file", url: a.browser_download_url, name: a.name } : { kind: "none", os };
}
