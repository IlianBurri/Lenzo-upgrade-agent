// Das Leitbild: Kistl arbeitet hinter einer gläsernen Linse. Ohne WebGL oder mit Reduced Motion bleibt die ruhige CSS-Linse stehen.
import { useEffect, useRef, useState } from "react";
import { Mascot } from "./art";

export function Lens({ energy, typing }: { energy: { current: number }; typing: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [live, setLive] = useState(false);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let stop: (() => void) | null = null, gone = false;
    // Erst nach dem ersten Bild: Die Shader blockieren sonst auf schwachen Handys die Eingabe
    const later = setTimeout(() => void import("./lens-gl").then(({ startLens }) => {
      if (!gone && canvas.current) stop = startLens(canvas.current, energy, () => setLive(true));
    }), 1500);
    return () => { gone = true; clearTimeout(later); stop?.(); };
  }, [energy]);

  return (
    <div className={`lz-lens ${live ? "is-live" : ""} ${typing ? "is-typing" : ""}`} aria-hidden="true">
      <div className="lz-lens__still" />
      <div className="lz-lens__kistl"><Mascot /></div>
      <canvas ref={canvas} className="lz-lens__gl" />
    </div>
  );
}

/** Die ruhige Linse ohne WebGL, für das Finale der Seite */
export function LensStill() {
  return (
    <div className="lz-lens lz-finale-lens" data-reveal aria-hidden="true">
      <div className="lz-lens__still" />
      <div className="lz-lens__kistl"><Mascot /></div>
    </div>
  );
}
