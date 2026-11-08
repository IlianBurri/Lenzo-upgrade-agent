// Hintergrund der Startseite und der Anmeldung: ein Abhängigkeitsgraph. Pakete sind Punkte, die langsam
// driften und sich mit ihren Nachbarn verbinden. Ab und zu bekommt eines ein Upgrade: Es leuchtet auf,
// und Impulse laufen die Kanten entlang zu den abhängigen Paketen weiter. Die Maus zieht die Punkte
// leicht an, beim Scrollen verschiebt sich der Graph langsamer als die Seite.
import { useEffect, useRef } from "react";

interface Node { x: number; y: number; vx: number; vy: number; r: number; glow: number }
interface Pulse { from: number; to: number; t: number; depth: number }

/** Farben kommen aus landing.css (--graph-*), damit hell und dunkel dort gepflegt werden */
function readColors(el: Element) {
  const s = getComputedStyle(el);
  const v = (name: string) => s.getPropertyValue(name).trim();
  return { node: v("--graph-node"), line: v("--graph-line"), pulse: v("--graph-pulse"), lineAlpha: parseFloat(v("--graph-line-alpha")) || .3 };
}

export function GraphBackground() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let colors = readColors(canvas);
    let w = 0, h = 0, dpr = 1, link = 150;
    let nodes: Node[] = [];
    let pulses: Pulse[] = [];
    // Maus in Bildschirm-Koordinaten; in Graph-Koordinaten rechnet mousePos() um
    const mouse = { cx: -9999, cy: -9999, x: -9999, y: -9999, active: false };
    let scroll = 0, nextUpgrade = 1200, last = performance.now(), frame = 0, visible = true;

    const seed = () => {
      // Dichte nach Fläche: auf dem Handy weniger Punkte, auf grossen Bildschirmen nicht zu viele
      const count = Math.round(Math.min(110, Math.max(28, (w * h) / 15000)));
      link = w < 720 ? 110 : 150;
      nodes = Array.from({ length: count }, () => ({
        x: Math.random() * w, y: Math.random() * h,
        vx: (Math.random() - .5) * .18, vy: (Math.random() - .5) * .18,
        r: 1.8 + Math.random() * 2.2, glow: 0,
      }));
      pulses = [];
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      const first = !w;
      w = rect.width; h = rect.height;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (first || nodes.length === 0) seed();
      else for (const n of nodes) { n.x = Math.min(n.x, w); n.y = Math.min(n.y, h); }
      if (still) draw();
    };

    const neighbours = (i: number) => {
      const a = nodes[i], out: number[] = [];
      nodes.forEach((b, j) => { if (j !== i && (a.x - b.x) ** 2 + (a.y - b.y) ** 2 < link * link) out.push(j); });
      return out;
    };

    /** Ein Paket bekommt ein Upgrade, bevorzugt eines in der Nähe der Maus */
    const upgrade = () => {
      let i = Math.floor(Math.random() * nodes.length);
      if (mouse.active && Math.random() < .5) {
        let best = Infinity;
        nodes.forEach((n, j) => { const d = (n.x - mouse.x) ** 2 + (n.y - mouse.y) ** 2; if (d < best) { best = d; i = j; } });
      }
      nodes[i].glow = 1;
      for (const j of neighbours(i)) pulses.push({ from: i, to: j, t: 0, depth: 1 });
    };

    /** Graph-Koordinaten der Maus: der Graph ist um scroll*.35 nach unten verschoben (Parallaxe) */
    const mousePos = () => {
      const rect = canvas.getBoundingClientRect();
      mouse.x = mouse.cx - rect.left;
      mouse.y = mouse.cy - rect.top - scroll * .35;
      mouse.active = mouse.cx >= rect.left && mouse.cx <= rect.right && mouse.cy >= rect.top && mouse.cy <= rect.bottom;
    };

    const step = (dt: number) => {
      const my = mouse.y;
      for (const n of nodes) {
        n.x += n.vx * dt * .06; n.y += n.vy * dt * .06;
        if (n.x < -20) n.x = w + 20; else if (n.x > w + 20) n.x = -20;
        if (n.y < -20) n.y = h + 20; else if (n.y > h + 20) n.y = -20;
        if (mouse.active) {
          // Sanft zur Maus ziehen, aber nicht auf sie drauf
          const dx = mouse.x - n.x, dy = my - n.y, d = Math.hypot(dx, dy);
          if (d < 220 && d > 40) { n.x += dx / d * .25 * (1 - d / 220) * dt * .06; n.y += dy / d * .25 * (1 - d / 220) * dt * .06; }
        }
        n.glow = Math.max(0, n.glow - dt / 1600);
      }
      const done: Pulse[] = [];
      for (const p of pulses) {
        p.t += dt / 900;
        if (p.t >= 1) done.push(p);
      }
      for (const p of done) {
        nodes[p.to].glow = Math.max(nodes[p.to].glow, .75 / p.depth);
        // Weitergeben an die nächste Ebene, damit die Welle durch den Graph läuft, aber ausklingt
        if (p.depth < 3) for (const j of neighbours(p.to)) if (j !== p.from && Math.random() < .45) pulses.push({ from: p.to, to: j, t: 0, depth: p.depth + 1 });
      }
      pulses = pulses.filter((p) => p.t < 1).slice(-160);
      nextUpgrade -= dt;
      if (nextUpgrade <= 0) { upgrade(); nextUpgrade = 1500 + Math.random() * 1800; }
    };

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      // Parallaxe: der Graph wandert langsamer als die Seite
      const off = scroll * .35;
      ctx.save();
      ctx.translate(0, off);
      ctx.lineWidth = 1;
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j], d2 = (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
          if (d2 > link * link) continue;
          const lit = Math.max(a.glow, b.glow);
          ctx.globalAlpha = (1 - Math.sqrt(d2) / link) * colors.lineAlpha * (1 + lit * 1.5);
          ctx.strokeStyle = lit > .05 ? colors.pulse : colors.line;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
      }
      if (mouse.active) {
        // Die Maus ist selbst ein Knoten und verbindet sich mit den nahen Paketen
        const my = mouse.y;
        for (const n of nodes) {
          const d = Math.hypot(n.x - mouse.x, n.y - my);
          if (d > link * 1.2) continue;
          ctx.globalAlpha = (1 - d / (link * 1.2)) * colors.lineAlpha * 1.6;
          ctx.strokeStyle = colors.pulse;
          ctx.beginPath(); ctx.moveTo(mouse.x, my); ctx.lineTo(n.x, n.y); ctx.stroke();
        }
      }
      for (const p of pulses) {
        const a = nodes[p.from], b = nodes[p.to];
        const x = a.x + (b.x - a.x) * p.t, y = a.y + (b.y - a.y) * p.t;
        ctx.globalAlpha = (1 - (p.depth - 1) * .25) * Math.sin(p.t * Math.PI) * .9 + .1;
        ctx.fillStyle = colors.pulse;
        ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
      }
      for (const n of nodes) {
        if (n.glow > .02) {
          // Upgrade: ein Ring, der sich ausbreitet und verblasst
          ctx.globalAlpha = n.glow * .5;
          ctx.strokeStyle = colors.pulse;
          ctx.beginPath(); ctx.arc(n.x, n.y, n.r + (1 - n.glow) * 26, 0, Math.PI * 2); ctx.stroke();
        }
        ctx.globalAlpha = .75 + n.glow * .25;
        ctx.fillStyle = n.glow > .05 ? colors.pulse : colors.node;
        ctx.beginPath(); ctx.arc(n.x, n.y, n.r + n.glow * 1.6, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    };

    const loop = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      step(dt);
      draw();
      frame = requestAnimationFrame(loop);
    };
    const start = () => { if (!still && visible && !document.hidden && !frame) { last = performance.now(); frame = requestAnimationFrame(loop); } };
    const stop = () => { cancelAnimationFrame(frame); frame = 0; };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      mouse.cx = e.clientX; mouse.cy = e.clientY;
      mousePos();
    };
    const onLeave = () => { mouse.active = false; };
    const onScroll = () => { scroll = Math.max(0, window.scrollY); if (mouse.cx > -9999) mousePos(); if (still) draw(); };
    const onVisibility = () => (document.hidden ? stop() : start());

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; visible ? start() : stop(); });
    io.observe(canvas);
    // Farben neu lesen, wenn hell/dunkel wechselt
    const mo = new MutationObserver(() => { colors = readColors(canvas); if (still) draw(); });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    resize();
    onScroll();
    start();
    return () => {
      stop(); ro.disconnect(); io.disconnect(); mo.disconnect();
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return <canvas ref={ref} className="lp-graph" aria-hidden="true" />;
}
