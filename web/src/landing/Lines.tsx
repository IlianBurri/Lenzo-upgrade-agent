// Hintergrund des Hero: langsam fließende Linien. Sie bewegen sich von selbst und reagieren nicht auf den Nutzer.
// Außerhalb des Bildschirms ruht die Animation. Bei «Bewegung reduzieren» steht ein einziges Bild.
import { useEffect, useRef } from "react";

const LINES = 14;

export function Lines() {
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

    // Zwei Ebenen: die vordere zieht schneller und ist kräftiger, die hintere langsamer und blasser.
    // So entsteht Tiefe, ohne Verlauf und ohne Fläche.
    const LAYERS = [
      { lines: 14, alpha: 0.18, speed: 1, amp: 1 },
      { lines: 7, alpha: 0.09, speed: 0.45, amp: 1.6 },
    ];
    const draw = () => {
      const dark = getComputedStyle(document.documentElement).colorScheme.includes("dark");
      const rgb = dark ? "127, 196, 200" : "47, 111, 115";
      ctx.clearRect(0, 0, w, h);
      ctx.lineWidth = 1;
      for (const layer of LAYERS) {
        ctx.strokeStyle = `rgba(${rgb}, ${layer.alpha})`;
        for (let i = 0; i < layer.lines; i++) {
          // Jede Linie hat eigene Höhe, Stärke und Tempo, so wirkt die Bewegung ruhig und nicht gleichförmig
          const base = (i / (layer.lines - 1)) * h * 1.2 - h * 0.1;
          const amp = h * (0.05 + (i % 4) * 0.02) * layer.amp;
          const speed = (0.00005 + (i % 3) * 0.00002) * layer.speed;
          const phase = i * 0.7 + layer.lines;
          ctx.beginPath();
          for (let x = -12; x <= w + 12; x += 12) {
            const y = base
              + Math.sin(x / (w * 0.35) + t * speed + phase) * amp
              + Math.sin(x / (w * 0.13) - t * speed * 1.7) * amp * 0.25;
            if (x <= -12) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          ctx.stroke();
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

  return <canvas ref={canvas} className="lp-lines" aria-hidden="true" />;
}
