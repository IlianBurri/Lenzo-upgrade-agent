// Kleiner QR-Code-Erzeuger (ISO 18004): Text als Bytes, Fehlerkorrektur M, Grösse 1 bis 10 (bis 213 Zeichen). Mehr braucht
// die Kopplung fürs Handy nicht, darum kein fremdes Paket.
/** Pro Grösse: Korrektur-Zeichen pro Block und Anzahl Blöcke (Stufe M) */
const ECC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26], BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];

/** Felder für Daten ohne Muster, in Bits */
function room(v: number): number {
  let n = (16 * v + 128) * v + 64;
  if (v >= 2) { const a = Math.floor(v / 7) + 2; n -= (25 * a - 10) * a - 55; if (v >= 7) n -= 36; }
  return n;
}
const mul = (x: number, y: number): number => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z; };
function divisor(deg: number): number[] {
  const r = Array(deg).fill(0); r[deg - 1] = 1;
  let root = 1;
  for (let i = 0; i < deg; i++) { for (let j = 0; j < deg; j++) { r[j] = mul(r[j], root); if (j + 1 < deg) r[j] ^= r[j + 1]; } root = mul(root, 2); }
  return r;
}
function rest(data: number[], div: number[]): number[] {
  const r = div.map(() => 0);
  for (const b of data) { const f = b ^ r.shift()!; r.push(0); div.forEach((c, i) => { r[i] ^= mul(c, f); }); }
  return r;
}

/** Quadrat aus dunklen (true) und hellen Feldern, ohne den hellen Rand */
export function qr(text: string): boolean[][] {
  const data = [...new TextEncoder().encode(text)];
  let v = 1;
  const cap = (x: number) => Math.floor(room(x) / 8) - ECC[x] * BLOCKS[x];
  while (v <= 10 && data.length * 8 + 4 + (v < 10 ? 8 : 16) > cap(v) * 8) v++;
  if (v > 10) throw new Error("Zu lang für einen QR-Code.");
  // ---- Daten mit Länge und Füllung ----
  const bits: number[] = [], add = (val: number, n: number) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  add(4, 4); add(data.length, v < 10 ? 8 : 16);
  for (const b of data) add(b, 8);
  const max = cap(v) * 8;
  add(0, Math.min(4, max - bits.length)); add(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < max; pad ^= 0xec ^ 0x11) add(pad, 8);
  const bytes: number[] = [];
  for (let i = 0; i < bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8).join(""), 2));
  // ---- In Blöcke teilen, Korrektur anhängen, verschränken ----
  const n = BLOCKS[v], ecc = ECC[v], raw = Math.floor(room(v) / 8), short = n - (raw % n), len = Math.floor(raw / n), div = divisor(ecc), blocks: number[][] = [];
  for (let i = 0, k = 0; i < n; i++) { const d = bytes.slice(k, k + len - ecc + (i < short ? 0 : 1)); k += d.length; const e = rest(d, div); if (i < short) d.push(-1); blocks.push([...d, ...e]); }
  const all: number[] = [];
  for (let i = 0; i < blocks[0].length; i++) for (const b of blocks) if (b[i] >= 0) all.push(b[i]);
  // ---- Muster ----
  const size = v * 4 + 17, grid = Array.from({ length: size }, () => Array<boolean>(size).fill(false)), fixed = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const set = (x: number, y: number, dark: boolean) => { if (x >= 0 && y >= 0 && x < size && y < size) { grid[y][x] = dark; fixed[y][x] = true; } };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const far = Math.max(Math.abs(dx), Math.abs(dy)); set(cx + dx, cy + dy, far !== 2 && far !== 4); }
  if (v > 1) {
    const cnt = Math.floor(v / 7) + 2, step = Math.ceil((size - 13) / (cnt * 2 - 2)) * 2, pos = [6];
    for (let p = size - 7; pos.length < cnt; p -= step) pos.splice(1, 0, p);
    pos.forEach((x, i) => pos.forEach((y, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === cnt - 1) || (i === cnt - 1 && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }));
  }
  const bit = (x: number, i: number) => ((x >>> i) & 1) === 1;
  const format = (mask: number) => {
    // Stufe M hat die Kennung 0
    let r = mask;
    for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const f = ((mask << 10) | r) ^ 0x5412;
    for (let i = 0; i <= 5; i++) set(8, i, bit(f, i));
    set(8, 7, bit(f, 6)); set(8, 8, bit(f, 7)); set(7, 8, bit(f, 8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(f, i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(f, i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(f, i));
    set(8, size - 8, true);
  };
  format(0);
  if (v >= 7) {
    let r = v;
    for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
    const f = (v << 12) | r;
    for (let i = 0; i < 18; i++) { const a = size - 11 + (i % 3), b = Math.floor(i / 3); set(a, b, bit(f, i)); set(b, a, bit(f, i)); }
  }
  // ---- Daten im Zickzack ----
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j, y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert;
      if (!fixed[y][x] && i < all.length * 8) { grid[y][x] = bit(all[i >>> 3], 7 - (i & 7)); i++; }
    }
  }
  // ---- Die Maske, die sich am besten lesen lässt ----
  const MASKS: ((x: number, y: number) => boolean)[] = [(x, y) => (x + y) % 2 === 0, (_, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0, (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0];
  const flip = (m: number) => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fixed[y][x] && MASKS[m](x, y)) grid[y][x] = !grid[y][x]; };
  let best = 0, least = Infinity;
  for (let m = 0; m < 8; m++) { flip(m); format(m); const p = penalty(grid); if (p < least) { least = p; best = m; } flip(m); }
  flip(best); format(best);
  return grid;
}

function penalty(g: boolean[][]): number {
  const size = g.length;
  let p = 0, dark = 0;
  for (const row of [...g, ...g.map((_, x) => g.map((r) => r[x]))]) {
    const s = row.map((c) => (c ? "1" : "0")).join("");
    for (const m of s.matchAll(/1{5,}|0{5,}/g)) p += m[0].length - 2;
    for (let i = 0; i + 11 <= size; i++) { const w = s.slice(i, i + 11); if (w === "10111010000" || w === "00001011101") p += 40; }
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (g[y][x]) dark++;
    if (x + 1 < size && y + 1 < size && g[y][x] === g[y][x + 1] && g[y][x] === g[y + 1][x] && g[y][x] === g[y + 1][x + 1]) p += 3;
  }
  return p + Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
}
/** Als ein Pfad für <path d>, mit dem vorgeschriebenen hellen Rand von 4 Feldern */
export const qrPath = (g: boolean[][]): string => g.flatMap((row, y) => row.flatMap((on, x) => (on ? [`M${x + 4} ${y + 4}h1v1h-1z`] : []))).join("");
