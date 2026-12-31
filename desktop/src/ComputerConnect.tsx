// Andere Computer verbinden: auf dem einen den Code zeigen, auf dem anderen eintippen. In den Einstellungen und im Umzugsfenster.
import { useEffect, useState } from "react";
import { Check, Copy, LoaderCircle, Monitor, Unplug } from "lucide-react";
import { useHandover } from "./moveStore";
import type { Power } from "./handover";
import { ask } from "./Ask";
import { locale, t } from "./i18n";

export const powerText = (p: Power | null) => (!p ? "" : p.discharging ? t("Akku {n} %", { n: p.percent }) : t("am Strom"));

/** Der Code zum Eintippen, mit Uhr */
export function ShowCode({ onCancel }: { onCancel: () => void }) {
  const h = useHandover(), c = h?.coupling(), [copied, setCopied] = useState(false), [, tick] = useState(0);
  useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(i); }, []);
  if (!h || c?.mode !== "zeigt") return null;
  if (c.state === "verbunden") return <p className="ok-msg">{t("{name} ist verbunden.", { name: c.name })}</p>;
  if (c.state !== "wartet") return <div className="gh-device-actions"><span className="muted">{t("Der Code gilt nicht mehr.")}</span><button className="primary-btn" onClick={() => void h.show()}>{t("Neuen Code anzeigen")}</button></div>;
  const left = Math.max(0, Math.ceil((c.until - Date.now()) / 1000));
  return (
    <div className="pc-code">
      <p>{t("Öffne Lenzo auf dem anderen Computer: Einstellungen → Handy → Andere Computer. Tipp dort diesen Code ein.")}</p>
      <button className="pc-typed" title={t("Code kopieren")} onClick={() => void navigator.clipboard.writeText(c.code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }, () => {})}><code>{c.code}</code>{copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}</button>
      <div className="gh-device-actions"><span className="muted small"><LoaderCircle size={13} className="spin" aria-hidden="true" /> {t("Warte auf den Computer, noch {time}", { time: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` })}</span><button onClick={onCancel}>{t("Abbrechen")}</button></div>
    </div>
  );
}

export function ComputerConnect() {
  const h = useHandover(), [code, setCode] = useState(""), [typing, setTyping] = useState(false);
  useEffect(() => () => { h?.cancelCode(); }, [h]);
  if (!h) return null;
  const c = h.coupling(), list = h.list(), waits = c?.mode === "tippt" && c.state === "wartet";
  const enter = async () => { if (await h.enter(code) === "verbunden") { setCode(""); setTyping(false); } };
  return (
    <section className="settings-stack pc pc-more">
      <h4>{t("Andere Computer")}</h4>
      <p className="muted">{t("Fang am Laptop an und mach am PC weiter. Verlauf und Änderungen ziehen mit, verschlüsselt und ohne Konto. Los geht es im Chat mit dem Bildschirm-Knopf unter dem Textfeld.")}</p>
      {!h.ready() ? <p className="muted">{t("Zuerst braucht es oben die Adresse der Lenzo-Seite, auf beiden Computern dieselbe.")}</p> : <>
        {c?.mode === "zeigt" ? <ShowCode onCancel={h.cancelCode} /> : typing ? (
          <form className="mem-add" onSubmit={(e) => { e.preventDefault(); void enter(); }}>
            <input autoFocus value={code} onChange={(e) => setCode(e.target.value)} placeholder="ABCD-EFGH-JKLM" aria-label={t("Code vom anderen Computer")} spellCheck={false} autoComplete="off" />
            <button className="primary-btn" type="submit" disabled={waits || !code.trim()}>{waits ? t("Verbinde…") : t("Verbinden")}</button>
            <button type="button" onClick={() => { h.cancelCode(); setTyping(false); }}>{t("Abbrechen")}</button>
          </form>
        ) : <div className="gh-device-actions"><button className="primary-btn" onClick={() => { h.cancelCode(); setTyping(true); }}>{t("Code eingeben")}</button><button onClick={() => void h.show()}>{t("Code anzeigen")}</button></div>}
        {c?.mode === "tippt" && c.state === "falsch" && <p className="error">{t("Der Code hat 12 Zeichen. Schau nochmals nach.")}</p>}
        {c?.mode === "tippt" && c.state === "vorbei" && <p className="error">{t("Dieser Code gilt nicht oder nicht mehr. Zeig auf dem anderen Computer einen neuen an.")}</p>}
        {c?.mode === "tippt" && c.state === "netz" && <p className="error">{t("Der Vermittler antwortet nicht. Ist dieser Rechner im Internet?")}</p>}
        {c?.mode === "tippt" && c.state === "verbunden" && <p className="ok-msg">{t("{name} ist verbunden.", { name: c.name })}</p>}
      </>}
      {list.map((p) => (
        <div key={p.room} className="pc-row">
          <Monitor size={16} aria-hidden="true" />
          <div><b>{p.name}</b><small className="muted">{t("seit {date}", { date: new Date(p.since).toLocaleDateString(locale()) })}</small></div>
          <span className={p.online ? "pc-on" : "muted"}>{p.online ? t("Verbunden") : p.open ? t("Lenzo ist dort zu") : t("Kein Netz")}</span>
          <button className="with-icon" onClick={async () => { if (await ask(t("{name} trennen? Danach kann von dort nichts mehr hierher umziehen und umgekehrt.", { name: p.name }), { danger: true, ok: t("Trennen") })) void h.unlink(p.room); }}><Unplug size={14} aria-hidden="true" />{t("Trennen")}</button>
        </div>
      ))}
      {h.error() && <p className="error">{h.error()}</p>}
    </section>
  );
}
