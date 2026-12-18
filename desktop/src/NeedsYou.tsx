// «Braucht dich» oben in der Seitenleiste: alle offenen Fragen und Freigaben aus allen Projekten. Ein Klick öffnet den Chat.
import type { InboxItem } from "./inbox";

const SHOWN = 4;

export function NeedsYou({ items, onOpen, onAll }: { items: InboxItem[]; onOpen: (it: InboxItem) => void; onAll: () => void }) {
  if (!items.length) return null;
  return (
    <nav className="side-section needs-you" aria-label="Braucht dich">
      <div className="side-title"><span>Braucht dich</span><span className="side-count" aria-label={`${items.length} offen`}>{items.length}</span></div>
      {items.slice(0, SHOWN).map((it) => (
        <button key={it.id} type="button" className={`need${it.critical ? " critical" : ""}`} title={it.detail ? `${it.text}\n${it.detail}` : it.text} onClick={() => onOpen(it)}>
          <span className="need-who"><i className="mk-dot" aria-hidden="true" /><b>{it.agent || "Allgemein"}</b><span>{it.project}</span><small>{it.kind === "freigabe" ? "Freigabe" : "Frage"}</small></span>
          <span className="need-text">{it.text}</span>
        </button>
      ))}
      {items.length > SHOWN && <button type="button" className="need-more" onClick={onAll}>{items.length - SHOWN} weitere im Dashboard</button>}
    </nav>
  );
}
