// «Braucht dich» auf der Seite Heute: offene Fragen und Freigaben aller Projekte. Absender ist immer «Projekt · Manager»,
// darunter der Agent, der fragt. Fragen beantwortest du direkt hier, Freigaben erlaubst oder lehnst du ab.
import { useState } from "react";
import { CircleHelp, ExternalLink, ShieldAlert } from "lucide-react";
import type { InboxItem } from "./inbox";
import { senderLine } from "./question";
import { t } from "./i18n";

const ago = (at: number, now: number) => {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 60) return t("gerade eben");
  const m = Math.round(s / 60);
  if (m < 60) return t("vor {n} min", { n: m });
  const h = Math.round(m / 60);
  return h < 24 ? t("vor {n} h", { n: h }) : t("vor {n} Tagen", { n: Math.round(h / 24) });
};

export function InboxList({ items, managerName, onAnswer, onDecide, onOpen }: {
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
    <ul className="inbox-list">
      {items.map((it) => (
        <li key={it.id} className={`inbox-item ${it.kind}${it.critical ? " critical" : ""}`}>
          <span className="inbox-icon" aria-hidden="true">{it.kind === "frage" ? <CircleHelp size={16} /> : <ShieldAlert size={16} />}</span>
          <div className="inbox-body">
            <div className="inbox-meta">
              <b>{senderLine(it.project, managerName(it.root))}</b>
              <span className="muted">{t(it.kind === "frage" ? "Frage von {name}" : "Freigabe von {name}", { name: it.agent })}</span>
              <span className="muted inbox-time">{ago(it.at, now)}</span>
            </div>
            <p className="inbox-text">{it.text}</p>
            {it.detail && <pre className="inbox-detail">{it.detail.slice(0, 600)}</pre>}
            <div className="inbox-actions">
              {it.kind === "frage" ? (
                <form className="inbox-reply" onSubmit={(e) => { e.preventDefault(); send(it); }}>
                  <input value={drafts[it.id] ?? ""} placeholder={t("Antwort an {name}", { name: it.agent })} aria-label={t("Antwort an {name}", { name: it.agent })}
                    onChange={(e) => setDrafts((d) => ({ ...d, [it.id]: e.target.value }))} />
                  <button type="submit" className="primary-btn" disabled={!(drafts[it.id] ?? "").trim()}>{t("Antworten")}</button>
                </form>
              ) : (
                <>
                  <button className="primary-btn" onClick={() => onDecide(it, true)}>{t("Erlauben")}</button>
                  <button onClick={() => onDecide(it, false)}>{t("Ablehnen")}</button>
                </>
              )}
              <button className="inbox-open" onClick={() => onOpen(it)} title={t("Im Chat öffnen")}><ExternalLink size={14} aria-hidden="true" /> {t("Im Chat")}</button>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
