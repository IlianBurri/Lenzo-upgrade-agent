// Kontakte im «Wissen»: oben «Als Nächstes» (fällige Schritte), darunter alle Kontakte als Liste mit Status-Filter.
// Ein Klick öffnet die Seite des Kontakts mit seinen Eigenschaften und dem Verlauf.
import { useMemo, useState } from "react";
import { CalendarClock, Plus, Search, X } from "lucide-react";
import { STAGES, followUp, initials, type Contact, type Stage } from "./contacts";
import { t, locale } from "./i18n";

const DAY = new Intl.DateTimeFormat(locale(), { day: "numeric", month: "short" });
const fmt = (d: string) => (d ? DAY.format(new Date(`${d}T12:00:00`)) : "");
export const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const FOLLOW_LABEL = { ueberfaellig: "überfällig", heute: "heute", bald: "bald", spaeter: "", "": "" } as const;

export function ContactsView({ contacts, onOpen, onCreate }: {
  contacts: Contact[]; onOpen: (path: string) => void; onCreate: (name: string, company: string, email: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState<Stage | "">("");
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: "", company: "", email: "" });
  const today = localToday();

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return contacts.filter((c) => (!stage || c.stage === stage) && (!q || [c.name, c.company, c.role, c.email, ...c.projects].some((s) => s.toLowerCase().includes(q))));
  }, [contacts, stage, query]);
  const due = contacts.filter((c) => ["ueberfaellig", "heute", "bald"].includes(followUp(c, today))).sort((a, b) => a.next.localeCompare(b.next));
  const submit = () => {
    if (form.name.trim()) onCreate(form.name.trim(), form.company, form.email);
    setForm({ name: "", company: "", email: "" });
    setAdding(false);
  };

  return (
    <div className="contacts">
      <div className="tickets-head">
        <h2>Kontakte</h2>
        <label className="wissen-search tickets-search">
          <Search size={13} aria-hidden="true" />
          <input value={query} placeholder={t("Name, Firma, E-Mail")} aria-label={t("Kontakte suchen")} onChange={(e) => setQuery(e.target.value)} />
          {query && <button className="icon-btn" aria-label={t("Suche leeren")} onClick={() => setQuery("")}><X size={12} /></button>}
        </label>
        <span className="spacer" />
        <button className="primary-btn with-icon" onClick={() => setAdding(true)}><Plus size={14} aria-hidden="true" /> Kontakt</button>
      </div>

      {adding && (
        <form className="roadmap-new" onSubmit={(e) => { e.preventDefault(); submit(); }} onKeyDown={(e) => { if (e.key === "Escape") setAdding(false); }}>
          <input autoFocus value={form.name} placeholder={t("Name")} aria-label={t("Name")} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <input value={form.company} placeholder={t("Firma (optional)")} aria-label={t("Firma")} onChange={(e) => setForm({ ...form, company: e.target.value })} />
          <input type="email" value={form.email} placeholder={t("E-Mail (optional)")} aria-label={t("E-Mail")} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <button className="primary-btn" type="submit" disabled={!form.name.trim()}>{t("Anlegen")}</button>
          <button type="button" onClick={() => setAdding(false)}>Abbrechen</button>
        </form>
      )}

      {due.length > 0 && (
        <section className="due">
          <h4><CalendarClock size={14} aria-hidden="true" /> {t("Als Nächstes")}</h4>
          <ul>
            {due.map((c) => {
              const f = followUp(c, today);
              return (
                <li key={c.path}>
                  <button onClick={() => onOpen(c.path)}>
                    <span className={`due-date fu-${f}`}>{f === "heute" || f === "ueberfaellig" ? FOLLOW_LABEL[f] : fmt(c.next)}</span>
                    <b>{c.name}</b>
                    <span className="muted">{c.nextNote || "Nachfassen"}{c.company ? ` · ${c.company}` : ""}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <div className="segmented contact-stages" role="tablist" aria-label="Status">
        <button className={stage === "" ? "on" : ""} onClick={() => setStage("")}>{t("Alle")} <small>{contacts.length}</small></button>
        {STAGES.map((s) => {
          const n = contacts.filter((c) => c.stage === s.id).length;
          return n > 0 || stage === s.id ? <button key={s.id} className={stage === s.id ? "on" : ""} onClick={() => setStage(s.id)}>{s.label} <small>{n}</small></button> : null;
        })}
      </div>

      {contacts.length === 0 ? (
        <div className="empty muted">{t("Noch keine Kontakte. Leg mit «+ Kontakt» den ersten an. In Seiten und Tickets verlinkst du ihn mit [[Name]].")}</div>
      ) : (
        <ul className="contact-list">
          {shown.length === 0 && <li className="muted contact-none">{t("Niemand passt zum Filter.")}</li>}
          {shown.map((c) => {
            const f = followUp(c, today);
            return (
              <li key={c.path}>
                <button onClick={() => onOpen(c.path)}>
                  <span className="contact-avatar" aria-hidden="true">{initials(c.name)}</span>
                  <span className="contact-main"><b>{c.name}</b><small className="muted">{[c.role, c.company].filter(Boolean).join(" · ") || c.email || " "}</small></span>
                  <span className={`state stage-${c.stage}`}>{STAGES.find((s) => s.id === c.stage)?.label}</span>
                  <span className="contact-when muted">
                    {c.next ? <span className={`fu-${f}`}>Nächster: {fmt(c.next)}</span> : null}
                    {c.last ? <small>Zuletzt {fmt(c.last)}</small> : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
