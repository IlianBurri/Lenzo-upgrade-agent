// Hintergrund für den Abschluss: ein Punktraster, dessen Punkte in langsamen Wellen größer und kleiner werden.
// Eigene Umsetzung in Canvas, angelehnt an die Idee eines Punktrasters mit Wellen. Einfarbig in Petrol.
// Außerhalb des Bildschirms ruht die Animation. Bei «Bewegung reduzieren» steht ein einziges Bild.
import { useEffect, useRef } from "react";

const CELL = 22;

export function DotWaves() {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, frame = 0, visible = true, t = 0, last = performance.now();

    const size = () => {
      const r = el.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = r.width; h = r.height;
      el.width = Math.round(w * dpr); el.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const draw = () => {
      const dark = getComputedStyle(document.documentElement).colorScheme.includes("dark");
      const rgb = dark ? "127, 196, 200" : "47, 111, 115";
      ctx.clearRect(0, 0, w, h);
      const cols = Math.ceil(w / CELL), rows = Math.ceil(h / CELL);
      const drift = t * 0.00005;
      for (let c = 0; c < cols; c++) {
        const x = c * CELL + CELL / 2;
        const u = c / Math.max(1, cols - 1);
        for (let r = 0; r < rows; r++) {
          const y = r * CELL + CELL / 2;
          const v = r / Math.max(1, rows - 1);
          // Zwei Wellen überlagern sich: die Punkte wachsen und schrumpfen langsam, ohne Sprünge
          const wave = (Math.sin(u * 6 + v * 3 + drift) + Math.sin(u * 2.5 - v * 5 - drift * 1.3)) * 0.25 + 0.5;
          const size = CELL * 0.12 + CELL * 0.22 * wave * wave;
          ctx.fillStyle = `rgba(${rgb}, ${(0.12 + wave * 0.25).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(x, y, size / 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    const tick = (now: number) => {
      frame = 0;
      t += now - last;
      last = now;
      draw();
      if (visible && !document.hidden) frame = requestAnimationFrame(tick);
    };
    const start = () => { if (!frame && visible && !document.hidden) { last = performance.now(); frame = requestAnimationFrame(tick); } };

    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) start(); else { cancelAnimationFrame(frame); frame = 0; } });
    const resize = new ResizeObserver(() => { size(); draw(); });

    size();
    draw();
    if (!reduced) {
      io.observe(el);
      document.addEventListener("visibilitychange", start);
      frame = requestAnimationFrame(tick);
    }
    resize.observe(el);

    return () => {
      cancelAnimationFrame(frame);
      io.disconnect();
      resize.disconnect();
      document.removeEventListener("visibilitychange", start);
    };
  }, []);

  return <canvas ref={canvas} className="lz-dots" aria-hidden="true" />;
}
