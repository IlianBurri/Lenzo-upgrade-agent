// Einstellungen → Handy, zuoberst: die eigene Seite fürs Handy. Code scannen, fertig. Kein Konto, keine App aus dem Store.
import { useEffect, useMemo, useState } from "react";
import { Check, Coffee, Copy, ExternalLink, LoaderCircle, Smartphone, Unplug } from "lucide-react";
import { invoke } from "./invoke";
import { useHub } from "./hubStore";
import { isLocal, readPage } from "./phoneHub";
import { qr, qrPath } from "./qr";
import { ask } from "./Ask";
import { loadPhoneAwake } from "./awake";
import { awake } from "./awakeNow";
import { locale, t } from "./i18n";

function QrCode({ text }: { text: string }) {
  const g = useMemo(() => qr(text), [text]), n = g.length + 8;
  return <svg className="pc-qr" viewBox={`0 0 ${n} ${n}`} role="img" aria-label={t("Code zum Scannen")} shapeRendering="crispEdges"><rect width={n} height={n} fill="#fff" /><path d={qrPath(g)} fill="#000" /></svg>;
}

export function PhoneConnect() {
  const hub = useHub();
  const [address, setAddress] = useState(() => hub?.page() ?? ""), [edit, setEdit] = useState(false), [wrong, setWrong] = useState(""), [copied, setCopied] = useState(false);
  const [, tick] = useState(0), [wake, setWake] = useState(loadPhoneAwake), [wakeError, setWakeError] = useState("");
  const p = hub?.pairing() ?? null, waits = p?.state === "wartet";
  useEffect(() => { if (!waits) return; const i = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(i); }, [waits]);
  // Noch kein Handy da: den Code gleich zeigen, mehr gibt es hier nicht zu tun
  const at = hub?.page() ?? "";
  useEffect(() => { if (at && hub && !hub.linked() && !hub.pairing()) void hub.pair(); }, [hub, at]);
  // Beim Verlassen gilt der Code nicht mehr
  useEffect(() => () => { if (hub?.pairing()) hub.cancel(); }, [hub]);
  if (!hub) return null;
  const page = hub.page(), local = isLocal(page), phones = hub.list(), left = p ? Math.max(0, Math.ceil((p.until - Date.now()) / 1000)) : 0;
  const saveAddress = () => {
    if (!address.trim()) { hub.setPage(""); setEdit(false); setWrong(""); return; }
    const v = readPage(address);
    if (!v) { setWrong(t("Die Adresse muss mit https:// beginnen.")); return; }
    hub.setPage(v); setAddress(v); setEdit(false); setWrong("");
  };
  const copy = () => { void navigator.clipboard.writeText(p!.code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }); };

  return (
    <section className="settings-stack pc">
      <h4>{t("Handy verbinden")}</h4>
      <p className="muted">{t("Schreib Lenzo vom Handy, gib Pläne frei, schau live zu und übernimm Fertiges. Ohne Konto und ohne App aus dem Store. Lenzo muss dafür auf diesem Rechner offen sein.")}</p>

      {(!page || edit) && (
        <>
          {!page && <p>{t("Zuerst braucht es die Adresse der Lenzo-Seite. Darüber finden sich Handy und Laptop.")}</p>}
          <form className="mem-add" onSubmit={(e) => { e.preventDefault(); saveAddress(); }}>
            <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder={page && !hub.own() ? t("https://… (leer: der Vermittler von Lenzo)") : "https://…"} aria-label={t("Adresse der Lenzo-Seite")} spellCheck={false} />
            <button className="primary-btn" type="submit">{t("Speichern")}</button>
            {page && <button type="button" onClick={() => { setEdit(false); setWrong(""); }}>{t("Abbrechen")}</button>}
          </form>
          {wrong && <p className="error">{wrong}</p>}
        </>
      )}

      {page && !edit && !p && <div className="gh-device-actions"><button className="primary-btn with-icon" onClick={() => void hub.pair()}><Smartphone size={14} aria-hidden="true" />{phones.length ? t("Weiteres Handy verbinden") : t("Code anzeigen")}</button></div>}

      {page && p && waits && (
        <div className="pc-code">
          {local ? <p className="muted">{t("Diese Adresse geht nur auf diesem Rechner. Ein Handy kommt so nicht hin, zum Ausprobieren im Browser reicht es.")}</p>
            : <><QrCode text={p.url} /><p>{t("Scanne den Code mit der Kamera. Er gilt einmal und fünf Minuten.")}</p></>}
          <p className="muted small">{t("Oder tipp ihn auf der Seite ein:")}</p>
          <button className="pc-typed" onClick={copy} title={t("Code kopieren")}><code>{p.code}</code>{copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}</button>
          {p.lost > 0 && Date.now() - p.lost > 6000 && <p className="error">{t("Der Vermittler antwortet nicht. Ist dieser Rechner im Internet?")}</p>}
          <div className="gh-device-actions">
            <span className="muted small"><LoaderCircle size={13} className="spin" aria-hidden="true" /> {t("Warte auf dein Handy, noch {time}", { time: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` })}</span>
            {local && <button className="with-icon" onClick={() => void invoke("browser_open", { url: p.url })}><ExternalLink size={14} aria-hidden="true" />{t("Im Browser öffnen")}</button>}
            <button onClick={hub.cancel}>{t("Abbrechen")}</button>
          </div>
        </div>
      )}
      {p?.state === "verbunden" && <p className="ok-msg">{t("{name} ist verbunden.", { name: p.name })}</p>}
      {p?.state === "vorbei" && <div className="gh-device-actions"><span className="muted">{t("Der Code gilt nicht mehr.")}</span><button className="primary-btn" onClick={() => void hub.pair()}>{t("Neuen Code anzeigen")}</button></div>}

      {phones.map((h) => (
        <div key={h.room} className="pc-row">
          <Smartphone size={16} aria-hidden="true" />
          <div><b>{h.name}</b><small className="muted">{t("seit {date}", { date: new Date(h.since).toLocaleDateString(locale()) })}</small></div>
          <span className={h.online ? "pc-on" : "muted"}>{h.online ? t("Verbunden") : h.open ? t("Seite gerade zu") : t("Kein Netz")}</span>
          <button className="with-icon" onClick={async () => { if (await ask(t("{name} trennen? Die Seite auf dem Handy zeigt dann nichts mehr an und kann nichts mehr auslösen.", { name: h.name }), { danger: true, ok: t("Trennen") })) void hub.unlink(h.room); }}><Unplug size={14} aria-hidden="true" />{t("Trennen")}</button>
        </div>
      ))}
      {phones.length > 0 && (
        <div className="pc-row">
          <Coffee size={16} aria-hidden="true" />
          <div><b>{t("Laptop bleibt wach")}</b><small className="muted">{t("Solange ein Handy verbunden ist und Strom da ist, auch zugeklappt. Auf Akku schläft er wie gewohnt.")}</small>{wakeError && <small className="error">{wakeError}</small>}</div>
          <label className="switch"><input type="checkbox" checked={wake} aria-label={t("Laptop bleibt wach")} onChange={() => { setWakeError(""); void awake.setPhone(!wake).then(() => setWake(!wake), (e) => setWakeError(String(e))); }} /><span /></label>
        </div>
      )}
      {hub.error() && <p className="error">{hub.error()}</p>}
      {page && <p className="muted small">{t("Verschlüsselt zwischen Handy und Laptop. Der Vermittler dazwischen kann nichts lesen.")} {!edit && <button className="link-btn" onClick={() => { hub.cancel(); setAddress(hub.own() ? page : ""); setEdit(true); }}>{hub.own() ? t("Adresse ändern") : t("Eigenen Vermittler nutzen")}</button>}</p>}
      <h4 className="pc-other">{t("Oder über einen Messenger")}</h4>
    </section>
  );
}
