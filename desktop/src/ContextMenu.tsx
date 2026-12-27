// Rechtsklick-Menü: schwebt an der Mausposition, schliesst mit Esc, Klick daneben oder nach einer Auswahl.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, type LucideIcon } from "lucide-react";

/** `checked`: Häkchen-Eintrag (ein/aus), `heading`: Überschrift einer Gruppe */
export type MenuItem = "sep" | { heading: string } | { label: string; icon?: LucideIcon; onClick: () => void; disabled?: boolean; danger?: boolean; checked?: boolean };

export function ContextMenu({ x, y, items, onClose }: { x: number; y: number; items: MenuItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });

  // Im Fenster halten, auch am rechten oder unteren Rand
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // offsetWidth statt getBoundingClientRect: beim Aufgehen ist das Menü noch verkleinert und ragte sonst über den Rand
    setPos({ x: Math.min(x, innerWidth - el.offsetWidth - 8), y: Math.min(y, innerHeight - el.offsetHeight - 8) });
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
      {items.map((it, i) => it === "sep" ? <div key={i} className="ctx-sep" role="separator" />
        : "heading" in it ? <div key={i} className="ctx-heading">{it.heading}</div> : (
        <button key={`${i}:${it.label}`} role={it.checked === undefined ? "menuitem" : "menuitemcheckbox"} aria-checked={it.checked} disabled={it.disabled}
          className={it.danger ? "danger" : ""} onClick={() => { onClose(); it.onClick(); }}>
          {it.checked !== undefined ? <Check size={15} aria-hidden="true" className={`ctx-check${it.checked ? "" : " off"}`} /> : it.icon ? <it.icon size={15} aria-hidden="true" /> : <span className="ctx-blank" aria-hidden="true" />}
          {it.label}
        </button>
      ))}
    </div>
  );
}
