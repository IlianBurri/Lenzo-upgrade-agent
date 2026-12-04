// Posteingang: offene Fragen und Freigaben aller Projekte an einem Ort. Absender ist immer «Projekt · Manager»,
// darunter der Agent, der fragt. Fragen beantwortest du direkt hier, Freigaben erlaubst oder lehnst du ab.
import { useState } from "react";
import { CircleHelp, ExternalLink, Inbox, ShieldAlert } from "lucide-react";
import type { InboxItem } from "./inbox";
import { senderLine } from "./question";

const ago = (at: number, now: number) => {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 60) return "gerade eben";
  const m = Math.round(s / 60);
  if (m < 60) return `vor ${m} min`;
  const h = Math.round(m / 60);
  return h < 24 ? `vor ${h} h` : `vor ${Math.round(h / 24)} T`;
};

export function InboxView({ items, managerName, onAnswer, onDecide, onOpen }: {
  items: InboxItem[];
  /** Name des Managers eines Projekts (per Ordner) */
  managerName: (root: string) => string | null;
  onAnswer: (item: InboxItem, text: string) => void;
  onDecide: (item: InboxItem, allow: boolean) => void;
  onOpen: (item: InboxItem) => void;
}) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const now = Date.now();
  const send = (it: InboxItem) => {
    const text = (drafts[it.id] ?? "").trim();
    if (!text) return;
    onAnswer(it, text);
    setDrafts(({ [it.id]: _, ...rest }) => rest);
  };

  return (
    <div className="inbox">
      <header className="inbox-head">
        <h2>Posteingang</h2>
        <span className="muted">{items.length === 0 ? "Nichts offen" : `${items.length} offen`}</span>
      </header>
      {items.length === 0 ? (
        <div className="inbox-empty">
          <Inbox size={28} strokeWidth={1.5} aria-hidden="true" />
          <p>Keine offenen Fragen oder Freigaben.</p>
          <p className="muted small">Wenn ein Agent in einem deiner Projekte etwas von dir braucht, steht es hier und du bekommst eine Benachrichtigung.</p>
        </div>
      ) : (
        <ul className="inbox-list">
          {items.map((it) => (
            <li key={it.id} className={`inbox-item ${it.kind}${it.critical ? " critical" : ""}`}>
              <span className="inbox-icon" aria-hidden="true">{it.kind === "frage" ? <CircleHelp size={16} /> : <ShieldAlert size={16} />}</span>
              <div className="inbox-body">
                <div className="inbox-meta">
                  <b>{senderLine(it.project, managerName(it.root))}</b>
                  <span className="muted">{it.kind === "frage" ? "Frage" : "Freigabe"} von {it.agent}</span>
                  <span className="muted inbox-time">{ago(it.at, now)}</span>
                </div>
                <p className="inbox-text">{it.text}</p>
                {it.detail && <pre className="inbox-detail">{it.detail.slice(0, 600)}</pre>}
                <div className="inbox-actions">
                  {it.kind === "frage" ? (
                    <form className="inbox-reply" onSubmit={(e) => { e.preventDefault(); send(it); }}>
                      <input value={drafts[it.id] ?? ""} placeholder={`Antwort an ${it.agent}`} aria-label={`Antwort an ${it.agent}`}
                        onChange={(e) => setDrafts((d) => ({ ...d, [it.id]: e.target.value }))} />
                      <button type="submit" className="primary-btn" disabled={!(drafts[it.id] ?? "").trim()}>Antworten</button>
                    </form>
                  ) : (
                    <>
                      <button className="primary-btn" onClick={() => onDecide(it, true)}>Erlauben</button>
                      <button onClick={() => onDecide(it, false)}>Ablehnen</button>
                    </>
                  )}
                  <button className="inbox-open" onClick={() => onOpen(it)} title="Im Chat öffnen"><ExternalLink size={14} aria-hidden="true" /> Im Chat</button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
