// Fotos vom Handy kleiner machen, damit sie auch unterwegs durchgehen. Neu gezeichnet, darum ohne Ort und Kamera-Angaben.
export async function shrink(file: File, max: number): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    let out = "";
    for (const [side, q] of [[1400, 0.8], [1100, 0.75], [850, 0.7], [650, 0.62], [480, 0.55], [340, 0.5]]) {
      const c = document.createElement("canvas"), k = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
      c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
      const g = c.getContext("2d")!;
      // JPEG kennt nichts Durchsichtiges: sonst würde es schwarz
      g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      out = c.toDataURL("image/jpeg", q);
      if (out.length <= max) return out;
    }
    throw new Error("zu gross");
  } finally { URL.revokeObjectURL(url); }
}
