// «Wo soll es weitergehen?»: ein Gespräch mit Verlauf und Änderungen auf einen verbundenen Computer schicken (handover.ts).
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CircleCheck, Laptop, LoaderCircle, Monitor, MonitorUp } from "lucide-react";
import { invoke } from "./invoke";
import { useHandover } from "./moveStore";
import { powerText, ShowCode } from "./ComputerConnect";
import type { Offer, Power } from "./handover";
import { t } from "./i18n";

export function MoveDialog({ title, offer, onMoved, onClose }: { title: string; offer: () => Promise<Offer>; onMoved: (name: string) => void; onClose: () => void }) {
  const h = useHandover(), list = h?.list() ?? [], job = h?.job() ?? null, c = h?.coupling();
  const [me, setMe] = useState<{ name: string; power: Power | null }>({ name: "", power: null }), [picked, setPicked] = useState(""), [error, setError] = useState(""), told = useRef(""), box = useRef<HTMLElement>(null);
  const working = !!job && !["fertig", "fehler"].includes(job.stage), done = job?.stage === "fertig";
  const close = () => { h?.cancelCode(); if (!working) h?.cancel(); onClose(); };
  useEffect(() => {
    // Ein Ergebnis vom letzten Mal gehört nicht hierher
    if (!working) h?.cancel();
    void Promise.all([invoke<string>("computer_name").catch(() => ""), invoke<Power | null>("battery_status").catch(() => null)]).then(([name, power]) => setMe({ name, power }));
    box.current?.focus();
  }, []);
  useEffect(() => { const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !working) close(); }; addEventListener("keydown", key); return () => removeEventListener("keydown", key); });
  const to = list.find((p) => p.room === picked && p.online) ?? list.find((p) => p.online), name = list.find((p) => p.room === (job?.room ?? to?.room))?.name ?? "";
  // Erst wenn der andere bestätigt hat, wird es hier zur Kopie zum Nachlesen
  useEffect(() => { if (done && job && told.current !== job.id) { told.current = job.id; onMoved(name); } }, [done, job, name]);
  const go = async () => { if (!h || !to) return; setError(""); try { await h.move(to.room, await offer()); } catch (e) { setError(String(e)); } };
  if (!h) return null;
  const stage = !job ? "" : job.stage === "fragt" ? t("{name} sucht das Projekt …", { name }) : job.stage === "packt" ? t("Packe die Änderungen ein …") : job.stage === "schickt" ? t("Unterwegs, {n} %", { n: Math.round(job.part * 100) }) : t("{name} packt aus …", { name });
  return createPortal(
    <div className="agent-layer open wizard-layer">
      <div className="agent-backdrop" onClick={() => !working && close()} />
      <section ref={box} tabIndex={-1} className="agent-window wizard move" role="dialog" aria-modal="true" aria-label={t("Wo soll es weitergehen?")}>
        <div className="wizard-body">
          {done ? <>
            <h3>{t("Weiter geht es auf {name}", { name })}</h3>
            <p className="muted">{t("«{title}» ist dort offen, in einem neuen Ordner neben dem Projekt:", { title })}</p><p><code>{job!.path.replace(/^\\\\\?\\/, "")}</code></p>
            {job!.left.length > 0 && <p className="muted">{t("Hier geblieben sind Dateien mit Zugangsdaten: {files}. Leg sie dort selbst an, falls es sie braucht.", { files: job!.left.join(", ") })}</p>}
            <div className="move-btns"><button className="primary-btn" autoFocus onClick={close}>{t("Fertig")}</button></div>
          </> : <>
            <h3>{t("Wo soll es weitergehen?")}</h3>
            <p className="muted">{t("«{title}» zieht mit Verlauf und allen Änderungen um.", { title })}</p>
            <div className="move-row"><Laptop size={20} aria-hidden="true" /><span><b>{me.name || t("Dieser Computer")}</b><small>{[t("arbeitet jetzt hier"), powerText(me.power)].filter(Boolean).join(", ")}</small></span><em>{t("Jetzt")}</em></div>
            <div role="radiogroup" aria-label={t("Wo soll es weitergehen?")}>{list.map((p) => (
              <button key={p.room} type="button" role="radio" aria-checked={p === to} disabled={!p.online || working} className="move-row" onClick={() => setPicked(p.room)}><Monitor size={20} aria-hidden="true" /><span><b>{p.name}</b><small>{p.online ? [t("verbunden"), powerText(p.power)].filter(Boolean).join(", ") : t("nicht erreichbar. Öffne Lenzo dort.")}</small></span>{p === to && <CircleCheck size={19} aria-hidden="true" className="on" />}</button>
            ))}</div>
            {c?.mode === "zeigt" ? <ShowCode onCancel={h.cancelCode} /> : <button type="button" className="move-row" disabled={working || !h.ready()} onClick={() => void h.show()}><MonitorUp size={20} aria-hidden="true" /><span><b>{t("Weiteren Computer verbinden")}</b><small>{h.ready() ? t("Lenzo dort öffnen und Code eingeben") : t("Zuerst unter Einstellungen → Handy die Adresse der Lenzo-Seite eintragen")}</small></span></button>}
            {working && <div className="move-state" role="status"><LoaderCircle size={15} className="spin" aria-hidden="true" />{stage}<i style={{ width: `${Math.round(job!.part * 100)}%` }} /></div>}
            {(error || job?.stage === "fehler") && <p className="error">{error || job!.error}</p>}
            <div className="move-btns"><button disabled={job?.stage === "baut"} onClick={() => { if (working) h.cancel(); else close(); }}>{t("Abbrechen")}</button><button className="primary-btn" disabled={!to || working} onClick={() => void go()}>{t("Dort weiterarbeiten")}</button></div>
            <p className="muted small">{t("Hier bleibt eine Kopie zum Nachlesen. Passwort- und .env-Dateien ziehen nicht mit.")}</p>
          </>}
        </div>
      </section>
    </div>, document.body);
}
