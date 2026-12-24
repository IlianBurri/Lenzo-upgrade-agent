// Reiter «Businessplan»: zehn Karten auf einen Blick, der Finanzplan ist die zehnte (Regeln, Datei und Rechnung in businessplan.ts).
// Ausgefüllt wird er im Gespräch mit dem Agenten (ProjectView startet es) oder direkt mit einem Klick auf die Karte.
import { useEffect, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { FileDown, MessagesSquare, SquareKanban } from "lucide-react";
import { invoke } from "./invoke";
import { Markdown } from "./Markdown";
import {
  POINTS, TOTAL, amount, breakEven, done, stateOf, untested, year,
  type AskFor, type Finance, type Plan, type Point, type PointId, type State,
} from "./businessplan";
import type { Files } from "./board";
import { locale, t } from "./i18n";

export const pointLabel = (id: AskFor): string => ({
  problem: t("Problem"), loesung: t("Lösung"), kunden: t("Kunden"), preis: t("Preis"), konkurrenz: t("Konkurrenz"), marketing: t("Marketing"),
  team: t("Team und Rollen"), zeitplan: t("Zeitplan"), rechtsform: t("Rechtsform"), finanzplan: t("Finanzplan"), "": "",
})[id];
const hint = (id: PointId): string => ({
  problem: t("Welches Problem löst ihr, und für wen ist es schlimm?"), loesung: t("Was bietet ihr an, in einem Satz?"), kunden: t("Wer genau, und wer zuerst?"),
  preis: t("Was kostet es, und wer bezahlt?"), konkurrenz: t("Wie lösen es die Leute heute ohne euch?"), marketing: t("Wie erfahren die ersten Kunden von euch?"),
  team: t("Wer von euch macht was?"), zeitplan: t("Was ist bis wann fertig?"), rechtsform: t("Zum Beispiel einfache Gesellschaft oder GmbH"),
})[id];
const stateLabel = (s: State): string => ({ offen: t("offen"), belegt: t("belegt"), annahme: t("Annahme"), board: t("Annahme, auf dem Board"), bestaetigt: t("getestet und bestätigt"), widerlegt: t("getestet, nicht bestätigt") })[s];
const money = (n: number) => n.toLocaleString(locale(), Number.isInteger(n) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 });

interface Props {
  root: string;
  /** Name des Projekts für den Titel */
  name: string;
  plan: Plan;
  /** Der Punkt, nach dem der Agent gerade fragt */
  asks: AskFor;
  /** Das Gespräch läuft */
  talking: boolean;
  /** Es läuft, aber sein Chat ist gerade nicht zu sehen */
  hidden: boolean;
  onShow: () => void;
  /** Mit wem es geführt wird */
  partner: string;
  /** Wird hochgezählt, wenn sich das Board ändert */
  boardVersion: number;
  onTalk: () => void;
  onChange: (change: (p: Plan) => Plan) => Promise<void>;
  onToBoard: () => Promise<void>;
  onOpenBoard: () => void;
  onError: (msg: string) => void;
}

export function BusinessPlan({ root, name, plan, asks, talking, hidden, onShow, partner, boardVersion, onTalk, onChange, onToBoard, onOpenBoard, onError }: Props) {
  const [files, setFiles] = useState<Files>({});
  const [edit, setEdit] = useState<PointId | "finanzplan" | null>(null);
  const [printing, setPrinting] = useState(false);
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let gone = false;
    void invoke<Files>("board_read", { dir: root }).then((f) => { if (!gone) setFiles(f); }, () => {});
    return () => { gone = true; };
  }, [root, boardVersion]);

  const n = done(plan), open = untested(plan, files);
  const states = Object.fromEntries(POINTS.map((p) => [p.id, stateOf(plan, p.id, files)])) as Record<PointId, State>;
  const waiting = POINTS.filter((p) => states[p.id] === "board").length;
  const act = async (f: () => Promise<void>) => { setBusy(true); try { await f(); } catch (e) { onError(String(e)); } finally { setBusy(false); } };
  const toBoard = () => void act(onToBoard);
  const pdf = () => void act(async () => {
    setSaved("");
    // Das Dokument steht nur während des Speicherns auf der Seite. Der Druck braucht es fertig gezeichnet.
    flushSync(() => setPrinting(true));
    try {
      const path = await invoke<string | null>("pdf_save", { title: t("Businessplan speichern"), name: `Businessplan ${name.replace(/[\\/:*?"<>|]+/g, " ").trim()}.pdf` });
      if (path) setSaved(path);
    } finally { setPrinting(false); }
  });

  return (
    <div className="bp">
      <div className="bp-top">
        <h2>{t("Businessplan")}</h2>
        <span className="muted">{t("{n} von {total} Punkten", { n, total: TOTAL })}</span>
        <span className="spacer" />
        {n === TOTAL && !talking && <button type="button" className="with-icon" onClick={onTalk}><MessagesSquare size={14} aria-hidden="true" />{t("Weiterreden")}</button>}
        <button type="button" className="with-icon" disabled={busy || n === 0} title={t("Als PDF speichern")} onClick={pdf}><FileDown size={14} aria-hidden="true" />{t("Als PDF")}</button>
      </div>
      {saved && <p className="muted bp-saved" role="status">{t("Gespeichert: {path}", { path: saved })}</p>}

      {talking && hidden && (
        <div className="bp-next">
          <div><b>{t("Das Gespräch mit {name} läuft", { name: partner })}</b></div>
          <button type="button" className="primary-btn with-icon" onClick={onShow}><MessagesSquare size={15} aria-hidden="true" />{t("Zum Gespräch")}</button>
        </div>
      )}
      {n < TOTAL && !talking ? (
        <div className="bp-next">
          <div>
            <b>{n === TOTAL - 1 ? t("Noch 1 Punkt offen") : n ? t("Noch {n} Punkte offen", { n: TOTAL - n }) : t("Erzähl {name} von eurer Idee", { name: partner })}</b>
            <p className="muted">{n ? t("{name} fragt nach dem, was noch fehlt.", { name: partner }) : t("{name} stellt dir Fragen und füllt die Karten aus. Du kannst auch direkt auf eine Karte klicken.", { name: partner })}</p>
          </div>
          <div className="bp-acts">
            {open.length > 0 && <button type="button" disabled={busy} onClick={toBoard}>{open.length === 1 ? t("1 Annahme aufs Board") : t("{n} Annahmen aufs Board", { n: open.length })}</button>}
            <button type="button" className="primary-btn with-icon" onClick={onTalk}><MessagesSquare size={15} aria-hidden="true" />{n ? t("Weiterreden") : t("Gespräch beginnen")}</button>
          </div>
        </div>
      ) : open.length > 0 && n === TOTAL ? (
        <div className="bp-next">
          <div>
            <b>{open.length === 1 ? t("1 Annahme ist noch nicht getestet") : t("{n} Annahmen sind noch nicht getestet", { n: open.length })}</b>
            <p className="muted">{t("Lenzo legt sie als Karten aufs Board, mit Vorschlag zum Testen.")}</p>
          </div>
          <button type="button" className="primary-btn with-icon" disabled={busy} onClick={toBoard}><SquareKanban size={15} aria-hidden="true" />{t("Aufs Board legen")}</button>
        </div>
      ) : waiting > 0 && (
        <div className="bp-next">
          <div>
            <b>{waiting === 1 ? t("1 Annahme wartet auf ihren Test") : t("{n} Annahmen warten auf ihren Test", { n: waiting })}</b>
            <p className="muted">{t("Entscheidet ihr auf dem Board «Weitermachen», wird sie hier grün.")}</p>
          </div>
          <button type="button" className="with-icon" onClick={onOpenBoard}><SquareKanban size={15} aria-hidden="true" />{t("Zum Board")}</button>
        </div>
      )}

      <div className="bp-key" aria-hidden="true">
        <span><i className="st-belegt" />{t("belegt")}</span><span><i className="st-annahme" />{t("Annahme")}</span><span><i className="st-offen" />{t("offen")}</span>
      </div>

      <div className="bp-grid">
        {POINTS.map(({ id }) => {
          const s = states[id], now = talking && asks === id;
          return (
            <button key={id} type="button" className={`bp-card st-${s}${now ? " now" : ""}`} title={stateLabel(s)} aria-label={`${pointLabel(id)}, ${stateLabel(s)}. ${plan.points[id].text}`} onClick={() => setEdit(id)}>
              <span className="bp-head"><b>{pointLabel(id)}</b><i aria-hidden="true" /></span>
              <span className="bp-text">{plan.points[id].text || (now ? t("{name} fragt gerade danach.", { name: partner }) : t("Offen"))}</span>
              {(s === "board" || s === "widerlegt" || s === "bestaetigt") && <small>{s === "board" ? t("auf dem Board") : s === "bestaetigt" ? t("bestätigt") : t("nicht bestätigt")}</small>}
             
            </button>
          );
        })}
        <FinanceCard f={plan.finance} now={talking && asks === "finanzplan"} partner={partner} onClick={() => setEdit("finanzplan")} />
      </div>

      {(plan.intro || plan.extra) && <Markdown className="md bp-extra" text={[plan.intro, plan.extra].filter(Boolean).join("\n\n")} />}
      {edit === "finanzplan" && <FinanceEdit f={plan.finance} onClose={() => setEdit(null)} onSave={(finance) => { setEdit(null); void act(() => onChange((p) => ({ ...p, finance }))); }} />}
      {edit && edit !== "finanzplan" && <PointEdit id={edit} point={plan.points[edit]} onClose={() => setEdit(null)} onSave={(point) => { setEdit(null); void act(() => onChange((p) => ({ ...p, points: { ...p.points, [edit]: point } }))); }} />}
      {printing && createPortal(<PrintDoc name={name} plan={plan} states={states} />, document.body)}
    </div>
  );
}

const covered = (f: Finance) => {
  const even = breakEven(f);
  return f.monat === null || f.proKunde === null ? "–" : even === null ? t("nie") : even === 1 ? t("1 Kunde") : t("{n} Kunden", { n: even });
};
const Numbers = ({ f }: { f: Finance }) => {
  return (
    <span className="bp-nums">
      {([[t("Startkosten"), f.start], [t("Kosten pro Monat"), f.monat], [t("Einnahmen pro Kunde im Monat"), f.proKunde]] as const).map(([label, v]) => <span key={label}><small>{label}</small><b>{v === null ? "–" : t("{n} Fr.", { n: money(v) })}</b></span>)}
      <span><small>{t("Kosten gedeckt ab")}</small><b>{covered(f)}</b></span>
    </span>
  );
};

function YearTable({ f }: { f: Finance }) {
  const y = year(f);
  if (!y) return null;
  const row = (label: string, key: "einnahmen" | "kosten" | "ergebnis") => <tr className={key}><th scope="row">{label}</th>{y.quarters.map((q, i) => <td key={i}>{money(q[key])}</td>)}<td>{money(y.total[key])}</td></tr>;
  return (
    <table className="bp-year">
      <thead><tr><th scope="col">{t("In Franken")}</th>{["1–3", "4–6", "7–9", "10–12"].map((m) => <th key={m} scope="col">{t("Monat {m}", { m })}</th>)}<th scope="col">{t("Jahr")}</th></tr></thead>
      <tbody>
        <tr><th scope="row">{t("Kunden")}</th>{y.quarters.map((q, i) => <td key={i}>{money(q.kunden)}</td>)}<td /></tr>
        {row(t("Einnahmen"), "einnahmen")}{row(t("Kosten"), "kosten")}{row(t("Ergebnis"), "ergebnis")}
      </tbody>
    </table>
  );
}

function FinanceCard({ f, now, partner, onClick }: { f: Finance; now: boolean; partner: string; onClick: () => void }) {
  const started = f.start !== null || f.monat !== null || f.proKunde !== null || f.kunden.some((k) => k !== null), full = !!year(f);
  return (
    <div className={`bp-card bp-wide ${full ? "" : "st-offen"}${now ? " now" : ""}`}>
      <button type="button" className="bp-head" onClick={onClick}><b>{full ? t("Finanzplan, erstes Jahr") : t("Finanzplan")}</b>{full ? <small>{t("Zahlen ändern")}</small> : <i aria-hidden="true" />}</button>
      {started ? <Numbers f={f} /> : <span className="bp-text">{now ? t("{name} fragt gerade danach.", { name: partner }) : t("Lenzo rechnet ihn aus, sobald Preis, Kosten und Kunden bekannt sind.")}</span>}
      {full ? <div className="bp-scroll"><YearTable f={f} /></div> : started && <small className="muted">{t("Für das erste Jahr fehlen noch Zahlen.")}</small>}
    </div>
  );
}

/** Dialog wie auf dem Board: Esc verwirft, ein Klick daneben speichert */
function Dialog({ title, onClose, onDone, children }: { title: string; onClose: () => void; onDone: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    addEventListener("keydown", onKey, true);
    return () => removeEventListener("keydown", onKey, true);
  }, []);
  return createPortal(
    <div className="ask-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onDone(); }}>
      <form className="ask board-detail" role="dialog" aria-modal="true" aria-label={title} onSubmit={(e) => { e.preventDefault(); onDone(); }}>
        <b>{title}</b>
        {children}
        <div className="ask-actions"><button type="button" onClick={onClose}>{t("Abbrechen")}</button><button type="submit" className="primary-btn">{t("Fertig")}</button></div>
      </form>
    </div>, document.body);
}

function PointEdit({ id, point, onClose, onSave }: { id: PointId; point: Point; onClose: () => void; onSave: (p: Point) => void }) {
  const [p, setP] = useState(point);
  const def = POINTS.find((x) => x.id === id)!;
  return (
    <Dialog title={pointLabel(id)} onClose={onClose} onDone={() => (JSON.stringify(p) === JSON.stringify(point) ? onClose() : onSave({ ...p, text: p.text.trim() }))}>
      <textarea autoFocus aria-label={pointLabel(id)} value={p.text} placeholder={hint(id)} maxLength={4000} onChange={(e) => setP({ ...p, text: e.target.value })} />
      <div className="bp-sure">
        <span className="muted">{t("Wie sicher seid ihr?")}</span>
        <div className="segmented" role="radiogroup" aria-label={t("Wie sicher seid ihr?")}>
          {([[false, t("Wir vermuten es")], [true, t("Wir haben gefragt")]] as const).map(([v, label]) => <button key={label} type="button" role="radio" aria-checked={p.sure === v} className={p.sure === v ? "on" : ""} onClick={() => setP({ ...p, sure: v })}>{label}</button>)}
        </div>
      </div>
      {!p.sure && <>
        <label className="part">{t("So prüfen wir")}<textarea rows={2} value={p.test} placeholder={def.test} maxLength={500} onChange={(e) => setP({ ...p, test: e.target.value })} /></label>
        <label className="part">{t("Bestätigt, wenn")}<textarea rows={2} value={p.kriterium} placeholder={def.kriterium} maxLength={500} onChange={(e) => setP({ ...p, kriterium: e.target.value })} /></label>
      </>}
    </Dialog>
  );
}

function FinanceEdit({ f, onClose, onSave }: { f: Finance; onClose: () => void; onSave: (f: Finance) => void }) {
  const str = (n: number | null) => (n === null ? "" : String(n));
  const [v, setV] = useState([f.start, f.monat, f.proKunde, ...f.kunden].map(str));
  const [tried, setTried] = useState(false);
  const nums = v.map((s, i) => { const n = s.trim() ? amount(s) : null; return n !== null && i > 2 && !Number.isInteger(n) ? null : n; });
  const bad = v.map((s, i) => !!s.trim() && nums[i] === null);
  const next: Finance = { start: nums[0], monat: nums[1], proKunde: nums[2], kunden: nums.slice(3) };
  const field = (i: number, label: string) => <label key={i}>{label}<input inputMode="decimal" autoFocus={i === 0} value={v[i]} aria-invalid={bad[i]} onChange={(e) => setV(v.map((x, j) => (j === i ? e.target.value : x)))} /></label>;
  return (
    <Dialog title={t("Finanzplan, erstes Jahr")} onClose={onClose} onDone={() => (bad.some(Boolean) ? setTried(true) : onSave(next))}>
      <div className="row">{field(0, t("Startkosten"))}{field(1, t("Kosten pro Monat"))}{field(2, t("Einnahmen pro Kunde im Monat"))}</div>
      <span className="muted">{t("So viele Kunden bezahlen im")}</span>
      <div className="row bp-four">{["1–3", "4–6", "7–9", "10–12"].map((m, i) => field(3 + i, t("Monat {m}", { m })))}</div>
      {bad.some(Boolean) && <small className={tried ? "error-text" : "muted"} role="alert">{t("Bitte nur Zahlen ab 0 eingeben, zum Beispiel 19.50. Kunden sind ganze Zahlen.")}</small>}
      <span className="bp-covered"><span className="muted">{t("Kosten gedeckt ab")}</span><b>{covered(next)}</b></span>
    </Dialog>
  );
}

/** Das Dokument fürs PDF: immer hell, nur beim Speichern auf der Seite */
function PrintDoc({ name, plan, states }: { name: string; plan: Plan; states: Record<PointId, State> }) {
  return (
    <article className="print-doc">
      <h1>{t("Businessplan")}</h1>
      <p className="print-sub">{name} · {new Date().toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric" })}</p>
      {POINTS.map(({ id, test, kriterium }, i) => {
        const p = plan.points[id], s = states[id];
        return (
          <section key={id}>
            <h2>{i + 1}. {pointLabel(id)}{s !== "offen" && <small>{stateLabel(s)}</small>}</h2>
            <p>{p.text || t("Noch offen.")}</p>
            {(s === "annahme" || s === "board") && <p className="print-test">{t("So prüfen wir")}: {p.test || test}<br />{t("Bestätigt, wenn")}: {p.kriterium || kriterium}</p>}
          </section>
        );
      })}
      <section>
        <h2>{TOTAL}. {t("Finanzplan, erstes Jahr")}</h2>
        <Numbers f={plan.finance} />
        <YearTable f={plan.finance} />
        {!year(plan.finance) && <p>{t("Für das erste Jahr fehlen noch Zahlen.")}</p>}
      </section>
      {(plan.intro || plan.extra) && <Markdown className="md" text={[plan.intro, plan.extra].filter(Boolean).join("\n\n")} />}
    </article>
  );
}
