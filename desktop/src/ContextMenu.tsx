// Rechtsklick-Menü: schwebt an der Mausposition, schliesst mit Esc, Klick daneben oder nach einer Auswahl.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";

export type MenuItem = "sep" | { label: string; icon: LucideIcon; onClick: () => void; disabled?: boolean; danger?: boolean };

export function ContextMenu({ x, y, items, onClose }: { x: number; y: number; items: MenuItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });

  // Im Fenster halten, auch am rechten oder unteren Rand
  useLayoutEffect(() => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    setPos({ x: Math.min(x, innerWidth - r.width - 8), y: Math.min(y, innerHeight - r.height - 8) });
    ref.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
  }, [x, y]);

  useEffect(() => {
    const down = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      const all = [...(ref.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [])];
      const i = all.indexOf(document.activeElement as HTMLButtonElement);
      all[(i + (e.key === "ArrowDown" ? 1 : -1) + all.length) % all.length]?.focus();
    };
    addEventListener("mousedown", down);
    addEventListener("keydown", key);
    addEventListener("blur", onClose);
    return () => { removeEventListener("mousedown", down); removeEventListener("keydown", key); removeEventListener("blur", onClose); };
  }, [onClose]);

  return (
    <div ref={ref} className="ctx-menu" role="menu" style={{ left: pos.x, top: pos.y }}>
      {items.map((it, i) => it === "sep" ? <div key={i} className="ctx-sep" role="separator" /> : (
        <button key={it.label} role="menuitem" disabled={it.disabled} className={it.danger ? "danger" : ""} onClick={() => { onClose(); it.onClick(); }}>
          <it.icon size={15} aria-hidden="true" />{it.label}
        </button>
      ))}
    </div>
  );
}
