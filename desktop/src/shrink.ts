// Bild fürs Handy verkleinern: unterwegs zählt, dass es schnell da ist
const MAX = 150_000;
export async function smaller(png: string): Promise<string> {
  const img = new Image();
  img.src = `data:image/png;base64,${png}`;
  await img.decode();
  for (const [width, q] of [[900, 0.82], [700, 0.7], [480, 0.6]]) {
    const c = document.createElement("canvas"), k = Math.min(1, width / img.naturalWidth);
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    const out = c.toDataURL("image/jpeg", q);
    if (out.length < MAX || width === 480) return out;
  }
  return "";
}
