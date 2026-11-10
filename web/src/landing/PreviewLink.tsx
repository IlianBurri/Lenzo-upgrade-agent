// Link mit Vorschau: Beim Überfahren mit der Maus schwebt ein Bild der Seite neben dem Zeiger.
// Eigene Umsetzung. Das Bild kommt aus dem eigenen Projekt, es werden keine fremden Dienste abgefragt.
import { useState, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

export function PreviewLink({ href, image, children }: { href: string; image: string; children: ReactNode }) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  // Nur mit der Maus: auf dem Handy ist der Link einfach ein Link
  const track = (e: RPointerEvent) => { if (e.pointerType === "mouse") setPos({ x: e.clientX, y: e.clientY }); };

  return (
    <>
      <a href={href} target="_blank" rel="noreferrer" className="lz-plink" onPointerEnter={track} onPointerMove={track} onPointerLeave={() => setPos(null)}>
        {children}
      </a>
      {pos && createPortal(
        <span className="lz-plink__card" aria-hidden="true" style={{ left: pos.x, top: pos.y }}>
          <img src={image} alt="" width={320} height={200} loading="lazy" decoding="async" />
        </span>,
        document.body,
      )}
    </>
  );
}
