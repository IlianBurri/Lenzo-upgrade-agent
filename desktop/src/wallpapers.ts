// Hintergrundbilder hinter dem Glas, wie der Schreibtisch bei macOS. Stillstehend, ruhig, als SVG erzeugt
// (weiche Farbfelder durch Unschärfe), dazu ein eigenes Bild, das nur auf diesem Rechner gespeichert wird.

export type Wallpaper = "keiner" | "bucht" | "abend" | "sand" | "wald" | "eigenes";

type Blob = [cx: number, cy: number, r: number, color: string];
const PRESETS: Record<Exclude<Wallpaper, "keiner" | "eigenes">, { label: string; base: string; blobs: Blob[] }> = {
  bucht: { label: "Bucht", base: "#cfe3f2", blobs: [[180, 160, 380, "#5aa9e6"], [1250, 220, 420, "#7fd1c7"], [700, 820, 460, "#3d7fd1"], [1500, 900, 300, "#b9e0ff"]] },
  abend: { label: "Abend", base: "#2a2340", blobs: [[250, 200, 420, "#7a5cd6"], [1300, 180, 380, "#e07a9a"], [800, 900, 480, "#3b2f7a"], [1550, 820, 320, "#f2a26b"]] },
  sand: { label: "Sand", base: "#f3e7d6", blobs: [[220, 820, 460, "#e9b98a"], [1300, 260, 420, "#f5d3a6"], [800, 200, 340, "#d99a6c"], [1550, 900, 300, "#fff1dc"]] },
  wald: { label: "Wald", base: "#1d2a24", blobs: [[260, 240, 420, "#3f7d5c"], [1300, 820, 460, "#6fa37d"], [820, 520, 320, "#2c5a44"], [1560, 200, 300, "#9cc9a0"]] },
};

export const WALLPAPERS: [Wallpaper, string][] = [
  ["keiner", "Keiner"], ...Object.entries(PRESETS).map(([k, v]) => [k, v.label] as [Wallpaper, string]), ["eigenes", "Eigenes Bild"],
];

/** SVG eines mitgelieferten Bilds als data:-URL */
export function presetUrl(id: string): string | null {
  const p = PRESETS[id as keyof typeof PRESETS];
  if (!p) return null;
  const circles = p.blobs.map(([cx, cy, r, c]) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${c}"/>`).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1800 1100" preserveAspectRatio="xMidYMid slice"><filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="140"/></filter><rect width="1800" height="1100" fill="${p.base}"/><g filter="url(#b)">${circles}</g></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Vorschau-Farben für die Auswahl */
export const previewColors = (id: string): string[] => {
  const p = PRESETS[id as keyof typeof PRESETS];
  return p ? [p.base, ...p.blobs.map((b) => b[3])] : [];
};

const OWN_KEY = "lenzo.wallpaperImage";
export const loadOwnWallpaper = (): string | null => { try { return localStorage.getItem(OWN_KEY); } catch { return null; } };
export const saveOwnWallpaper = (url: string | null) => { if (url) localStorage.setItem(OWN_KEY, url); else localStorage.removeItem(OWN_KEY); };

/** Eigenes Bild verkleinern (höchstens 2400 px breit, JPEG), damit es klein im Speicher der App liegt */
export function shrinkWallpaper(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 2400 / img.width);
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = () => reject(new Error("Das Bild konnte nicht gelesen werden."));
    img.src = URL.createObjectURL(file);
  });
}

/** Adresse des Bilds für den gewählten Hintergrund (null = keiner) */
export function wallpaperUrl(w: Wallpaper): string | null {
  if (w === "keiner") return null;
  if (w === "eigenes") return loadOwnWallpaper();
  return presetUrl(w);
}
