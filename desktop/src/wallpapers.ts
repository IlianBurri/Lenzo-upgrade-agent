// Hintergrundbilder hinter dem Glas, wie der Schreibtisch bei macOS. Stillstehend, ruhig, als SVG erzeugt
// (weiche Farbfelder durch Unschärfe), dazu ein eigenes Bild, das nur auf diesem Rechner gespeichert wird.

export type Wallpaper = "keiner" | "bucht" | "abend" | "sand" | "wald" | "gletscher" | "lagune" | "morgen" | "lavendel" | "nebel"
  | "koralle" | "polar" | "kirsche" | "wueste" | "tiefsee" | "graphit" | "aurora" | "eigenes";

type Blob = [cx: number, cy: number, r: number, color: string];
const PRESETS: Record<Exclude<Wallpaper, "keiner" | "eigenes">, { label: string; base: string; blobs: Blob[] }> = {
  bucht: { label: "Bucht", base: "#cfe3f2", blobs: [[180, 160, 380, "#5aa9e6"], [1250, 220, 420, "#7fd1c7"], [700, 820, 460, "#3d7fd1"], [1500, 900, 300, "#b9e0ff"]] },
  abend: { label: "Abend", base: "#2a2340", blobs: [[250, 200, 420, "#7a5cd6"], [1300, 180, 380, "#e07a9a"], [800, 900, 480, "#3b2f7a"], [1550, 820, 320, "#f2a26b"]] },
  sand: { label: "Sand", base: "#f3e7d6", blobs: [[220, 820, 460, "#e9b98a"], [1300, 260, 420, "#f5d3a6"], [800, 200, 340, "#d99a6c"], [1550, 900, 300, "#fff1dc"]] },
  wald: { label: "Wald", base: "#1d2a24", blobs: [[260, 240, 420, "#3f7d5c"], [1300, 820, 460, "#6fa37d"], [820, 520, 320, "#2c5a44"], [1560, 200, 300, "#9cc9a0"]] },
  gletscher: { label: "Gletscher", base: "#e8f1f7", blobs: [[300, 300, 420, "#bcd9ee"], [1400, 200, 380, "#dbeefa"], [900, 900, 460, "#9cc3e0"], [1600, 850, 300, "#f4f9fc"]] },
  lagune: { label: "Lagune", base: "#0f3b47", blobs: [[250, 820, 460, "#1d8a8a"], [1300, 220, 420, "#2bb3a3"], [850, 400, 340, "#14606e"], [1550, 900, 320, "#7fd8c4"]] },
  morgen: { label: "Morgen", base: "#fbe9e1", blobs: [[200, 200, 400, "#f7c6b0"], [1350, 300, 420, "#fde2c4"], [800, 900, 460, "#e9b3c4"], [1600, 800, 300, "#fff4e8"]] },
  lavendel: { label: "Lavendel", base: "#ece6f6", blobs: [[280, 260, 420, "#c9b8ea"], [1350, 820, 440, "#b4c3f0"], [850, 500, 320, "#ddd0f3"], [1580, 180, 300, "#f3eefb"]] },
  nebel: { label: "Nebel", base: "#e4e6e9", blobs: [[250, 300, 440, "#c9cdd3"], [1350, 250, 400, "#d8dbe0"], [850, 900, 460, "#b9bec6"], [1600, 850, 300, "#f2f3f5"]] },
  koralle: { label: "Koralle", base: "#fde4dc", blobs: [[250, 800, 440, "#f59e86"], [1300, 220, 420, "#f8c3a8"], [800, 300, 320, "#ef8b8b"], [1560, 880, 300, "#ffe9d6"]] },
  polar: { label: "Polar", base: "#0d1b2a", blobs: [[300, 250, 420, "#1f4e6b"], [1350, 800, 460, "#2d6f73"], [850, 600, 320, "#18324a"], [1550, 200, 320, "#4c8f9e"]] },
  kirsche: { label: "Kirsche", base: "#2b1220", blobs: [[250, 250, 420, "#8c2f4f"], [1300, 820, 440, "#c2506a"], [850, 500, 320, "#5a1f37"], [1560, 200, 300, "#e48a9a"]] },
  wueste: { label: "Wüste", base: "#e9c9a3", blobs: [[250, 850, 460, "#d39563"], [1300, 250, 420, "#f0d2a8"], [850, 450, 340, "#c27a4e"], [1580, 880, 300, "#f7e2c4"]] },
  tiefsee: { label: "Tiefsee", base: "#081a33", blobs: [[250, 300, 420, "#123a6b"], [1300, 820, 460, "#1c5a9a"], [850, 600, 340, "#0d2a52"], [1560, 200, 300, "#3a7cc2"]] },
  graphit: { label: "Graphit", base: "#1c1d20", blobs: [[250, 300, 420, "#3a3d44"], [1350, 800, 460, "#4a4e57"], [850, 550, 320, "#2a2c31"], [1580, 200, 300, "#62666f"]] },
  aurora: { label: "Aurora", base: "#0b1622", blobs: [[250, 250, 420, "#1f6f5c"], [1300, 300, 420, "#4a3f8f"], [850, 850, 440, "#14524a"], [1560, 850, 300, "#2f8f7a"]] },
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
