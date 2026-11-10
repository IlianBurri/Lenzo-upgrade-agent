// Hintergrund des Hero: weiche Lichtwolken. Sie folgen der Maus, und beim Tippen leuchten sie kurz auf.
// Außerhalb des Bildschirms ruht die Animation. Bei «Bewegung reduzieren» steht ein einziges Bild.
import { useEffect, useRef } from "react";

interface Cloud { x: number; y: number; r: number; phase: number }

const COUNT = 5;

export function Clouds({ energy }: { energy: { current: number } }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const pointer = { x: 0.5, y: 0.4 };
    let visible = true, frame = 0, last = performance.now(), t = 0, w = 0, h = 0;

    const clouds: Cloud[] = Array.from({ length: COUNT }, (_, i) => ({
      x: 0.15 + ((i * 0.37) % 0.7), y: 0.2 + ((i * 0.53) % 0.6), r: 0.22 + (i % 3) * 0.06, phase: i * 1.7,
    }));

    const size = () => {
      const r = el.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = r.width; h = r.height;
      el.width = Math.round(w * dpr); el.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const draw = () => {
      // Dunkel oder hell: die Farbe der Wolken folgt dem Theme
      const dark = getComputedStyle(document.documentElement).colorScheme.includes("dark");
      const core = dark ? "rgba(120, 140, 190, 0.34)" : "rgba(255, 246, 226, 0.95)";
      const warm = dark ? "rgba(70, 90, 140, 0.18)" : "rgba(242, 214, 160, 0.42)";
      // Der Rand läuft in die Seitenfarbe aus, dann entstehen keine grauen Ränder
      const fade = dark ? "rgba(10, 11, 15, 0)" : "rgba(247, 246, 243, 0)";
      ctx.clearRect(0, 0, w, h);
      const boost = 1 + Math.min(1, energy.current) * 0.35;
      for (const c of clouds) {
        // Jede Wolke wandert leicht und zieht ein wenig zur Maus
        const drift = reduced ? 0 : t;
        const x = (c.x + Math.sin(drift * 0.00008 + c.phase) * 0.06 + (pointer.x - 0.5) * 0.08) * w;
        const y = (c.y + Math.cos(drift * 0.00007 + c.phase) * 0.05 + (pointer.y - 0.5) * 0.08) * h;
        const r = c.r * Math.min(w, h) * boost;
        const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
        grad.addColorStop(0, core);
        grad.addColorStop(0.55, warm);
        grad.addColorStop(1, fade);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const tick = (now: number) => {
      frame = 0;
      t += now - last;
      last = now;
      energy.current = Math.max(0, energy.current - 0.02);
      draw();
      if (visible && !document.hidden) frame = requestAnimationFrame(tick);
    };

    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      pointer.x = Math.min(1, Math.max(0, (e.clientX - r.left) / Math.max(1, r.width)));
      pointer.y = Math.min(1, Math.max(0, (e.clientY - r.top) / Math.max(1, r.height)));
    };

    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible && !frame && !reduced) { last = performance.now(); frame = requestAnimationFrame(tick); }
    });
    const onVisibility = () => { if (!document.hidden && visible && !frame && !reduced) { last = performance.now(); frame = requestAnimationFrame(tick); } };

    size();
    draw();
    if (!reduced) {
      io.observe(el);
      window.addEventListener("pointermove", onMove, { passive: true });
      document.addEventListener("visibilitychange", onVisibility);
    }
    const resize = new ResizeObserver(() => { size(); draw(); });
    resize.observe(el);

    return () => {
      cancelAnimationFrame(frame);
      io.disconnect();
      resize.disconnect();
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [energy]);

  return <canvas ref={canvas} className="lp-clouds" aria-hidden="true" />;
}
