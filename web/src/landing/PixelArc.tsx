// Ein Raster aus kleinen Quadraten, das sich als weicher Bogen über den Abschnitt legt. Eigene Umsetzung in Canvas,
// angelehnt an die Idee eines Pixel-Bogens. Der Bogen wandert langsam und reagiert nicht auf den Nutzer.
// Außerhalb des Bildschirms ruht die Animation. Bei «Bewegung reduzieren» steht ein einziges Bild.
import { useEffect, useRef } from "react";

const CELL = 14;      // Abstand der Quadrate in Pixeln
const DOT = 0.62;     // Anteil der Zelle, den das Quadrat füllt

export function PixelArc() {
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
      const size = CELL * DOT;
      const drift = t * 0.00004;
      for (let c = 0; c < cols; c++) {
        const u = c / Math.max(1, cols - 1) - 0.5;              // -0.5 links, +0.5 rechts
        // Bogen: in der Mitte oben, zu den Rändern hin nach unten
        const crest = 0.28 + u * u * 0.9;
        for (let r = 0; r < rows; r++) {
          const v = r / Math.max(1, rows - 1);
          const d = v - crest + Math.sin(u * 5 + drift) * 0.05 + Math.sin(u * 2.3 - drift * 1.6) * 0.04;
          // Band mit weichen Kanten: hell in der Mitte, zu beiden Seiten schnell abfallend
          const band = Math.max(0, 1 - Math.pow(Math.abs(d) / 0.12, 1.8));
          if (band <= 0.02) continue;
          ctx.fillStyle = `rgba(${rgb}, ${(band * 0.35).toFixed(3)})`;
          ctx.fillRect(c * CELL + (CELL - size) / 2, r * CELL + (CELL - size) / 2, size, size);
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

  return <canvas ref={canvas} className="lz-pixels" aria-hidden="true" />;
}
