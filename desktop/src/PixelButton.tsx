// Knopf aus kleinen Pixeln, nur für Stellen, an denen die KI etwas schreibt: Die Pixel leuchten um den Mauszeiger, beim
// Klick läuft eine Welle hinaus, und solange die KI arbeitet, funkeln sie. Farbe ist die eingestellte Akzentfarbe.
// Eigene Umsetzung. Gezeichnet wird nur, solange sich etwas bewegt; bei reduzierter Bewegung bleibt das ruhige Muster.
import { useEffect, useRef, type ButtonHTMLAttributes } from "react";

const CELL = 4;
const GLOW = 58;
const WAVE_SPEED = 0.32; // Pixel pro Millisekunde
const WAVE_WIDTH = 16;
const SPARKS = 0.0016; // Anteil der Pixel, die pro Millisekunde aufleuchten
const MAX_ALPHA = 0.32; // mehr würde die Schrift schlechter lesbar machen

const still = () => document.documentElement.dataset.motion === "reduziert" || matchMedia("(prefers-reduced-motion: reduce)").matches;

interface Field { draw: () => void; wake: () => void; pointer: { x: number; y: number } | null; waves: { x: number; y: number; at: number }[]; busy: boolean }

function pixelField(canvas: HTMLCanvasElement): Field & { stop: () => void } {
  const ctx = canvas.getContext("2d");
  let cols = 0, rows = 0, raf = 0, last = 0, ink = "#fff";
  let base = new Float32Array(0), level = new Float32Array(0);

  // Helle Akzentfarbe: dunkle Pixel, sonst helle. Der Browser rechnet die Farbe (auch color-mix) in RGB um.
  const readColor = () => {
    const probe = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    if (!probe) return;
    probe.fillStyle = getComputedStyle(canvas.parentElement!).getPropertyValue("--accent").trim();
    probe.fillRect(0, 0, 1, 1);
    const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
    ink = (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.72 ? "#000" : "#fff";
  };

  const paint = () => {
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = ink;
    for (let i = 0; i < base.length; i++) {
      ctx.globalAlpha = Math.min(MAX_ALPHA, base[i] + level[i] * MAX_ALPHA);
      ctx.fillRect((i % cols) * CELL, Math.floor(i / cols) * CELL, CELL - 1, CELL - 1);
    }
  };

  const frame = (now: number) => {
    const dt = Math.min(now - last, 50);
    last = now;
    const reach = Math.hypot(cols, rows) * CELL + WAVE_WIDTH;
    f.waves = f.waves.filter((w) => (now - w.at) * WAVE_SPEED < reach);
    const fade = Math.exp(-dt / 170);
    let lit = false;
    for (let i = 0; i < level.length; i++) {
      const x = (i % cols) * CELL + CELL / 2, y = Math.floor(i / cols) * CELL + CELL / 2;
      let v = level[i] * fade;
      if (f.pointer) {
        const d = Math.hypot(x - f.pointer.x, y - f.pointer.y);
        // Das Muster bleibt im Schein sichtbar, sonst wäre es nur ein weicher Fleck
        if (d < GLOW) v = Math.max(v, (1 - d / GLOW) * (0.35 + base[i] * 6));
      }
      for (const w of f.waves) {
        const off = Math.abs(Math.hypot(x - w.x, y - w.y) - (now - w.at) * WAVE_SPEED);
        if (off < WAVE_WIDTH) v = Math.max(v, 1 - off / WAVE_WIDTH);
      }
      if (f.busy && Math.random() < SPARKS * dt) v = 1;
      level[i] = v < 0.01 ? 0 : Math.min(v, 1);
      if (level[i]) lit = true;
    }
    paint();
    // Ruht der Zeiger, ändert sich nichts mehr: erst die nächste Bewegung weckt wieder
    raf = f.busy || f.waves.length || (lit && !f.pointer) ? requestAnimationFrame(frame) : 0;
  };

  const f: Field = {
    pointer: null, waves: [], busy: false,
    wake: () => { if (!raf && !still()) { last = performance.now(); raf = requestAnimationFrame(frame); } },
    draw: () => { readColor(); if (still()) level.fill(0); paint(); },
  };

  const resize = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight, dpr = devicePixelRatio || 1;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    cols = Math.ceil(w / CELL); rows = Math.ceil(h / CELL);
    base = Float32Array.from({ length: cols * rows }, () => Math.random() ** 2 * 0.13);
    level = new Float32Array(cols * rows);
    f.draw();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  // Andere Akzentfarbe, hell/dunkel oder Bewegung umgestellt
  const mo = new MutationObserver(() => { f.draw(); f.wake(); });
  mo.observe(document.documentElement, { attributes: true });
  return Object.assign(f, { stop: () => { cancelAnimationFrame(raf); ro.disconnect(); mo.disconnect(); } });
}

export function PixelButton({ busy = false, className = "", children, disabled, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & {
  /** Die KI arbeitet: Pixel funkeln, der Knopf ist gesperrt */
  busy?: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const field = useRef<ReturnType<typeof pixelField> | null>(null);
  useEffect(() => {
    const f = pixelField(canvas.current!);
    field.current = f;
    return () => { f.stop(); field.current = null; };
  }, []);
  useEffect(() => { const f = field.current; if (f) { f.busy = busy; if (busy) f.pointer = null; f.wake(); } }, [busy]);

  const at = (e: { clientX: number; clientY: number }) => {
    const b = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - b.left, y: e.clientY - b.top };
  };
  return (
    <button type="button" {...rest} disabled={disabled || busy} aria-busy={busy || undefined} className={`pixel-btn ${busy ? "busy" : ""} ${className}`}
      onPointerMove={(e) => { const f = field.current; if (f && !disabled && !busy) { f.pointer = at(e); f.wake(); } }}
      onPointerLeave={() => { const f = field.current; if (f) { f.pointer = null; f.wake(); } }}
      onClick={(e) => {
        const f = field.current;
        // Mit der Tastatur ausgelöst: die Welle beginnt in der Mitte
        if (f && !still()) { f.waves.push({ ...(e.detail ? at(e) : { x: canvas.current!.clientWidth / 2, y: canvas.current!.clientHeight / 2 }), at: performance.now() }); f.wake(); }
        rest.onClick?.(e);
      }}>
      <canvas ref={canvas} aria-hidden="true" />
      <span className="pixel-label">{children}</span>
    </button>
  );
}
