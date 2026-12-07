// Abschnitt mit der 3D-Welt: zuerst ein Bild, die echte Szene lädt, kurz bevor sie zu sehen ist. Kann der Browser kein 3D
// (oder spart der Nutzer Daten), bleibt das Bild.
import { Suspense, lazy, useEffect, useRef, useState } from "react";
import type { Copy } from "./copy";
import { Shot } from "./mock";

const WorldStage = lazy(() => import("./WorldStage"));

export function World({ c, dark }: { c: Copy; dark: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [load, setLoad] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); import("./WorldStage").then(() => setLoad(true), () => { /* Bild bleibt */ }); } }, { rootMargin: "300px" });
    if (box.current) io.observe(box.current);
    return () => io.disconnect();
  }, []);
  return (
    <figure className="lz-world" data-reveal>
      <div className={`lz-frame lz-world__frame${ready ? " is-ready" : ""}`} ref={box}>
        <Shot className="lz-world__poster lz-if-dark" src="/site/world-dark.webp" alt={ready ? "" : c.world.alt} width={1136} height={640} />
        <Shot className="lz-world__poster lz-if-light" src="/site/world-light.webp" alt={ready ? "" : c.world.alt} width={1136} height={640} />
        {load && <Suspense fallback={null}><WorldStage c={c} night={dark} onReady={() => setReady(true)} onFail={() => { setReady(false); setLoad(false); }} /></Suspense>}
      </div>
      <figcaption>{c.world.caption}</figcaption>
    </figure>
  );
}
