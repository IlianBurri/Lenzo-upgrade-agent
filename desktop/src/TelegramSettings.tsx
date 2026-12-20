// Einstellungen → Handy: eigenen Telegram-Bot eintragen, mit deinem Chat koppeln, festlegen, was aufs Handy kommt.
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Check, ExternalLink, LoaderCircle, Send, Smartphone, Unplug } from "lucide-react";
import { loadPolicy, savePolicy, type ResultPolicy } from "./useTelegram";
import { ask } from "./Ask";
import { t } from "./i18n";

interface Status { bot: string | null; paired: boolean }
const POLICIES: [ResultPolicy, string][] = [["hintergrund", t("Wenn Lenzo im Hintergrund ist")], ["immer", t("Immer")], ["nie", t("Nie")]];

export function TelegramSettings() {
  const [st, setSt] = useState<Status | null>(null);
  const [token, setToken] = useState("");
  const [code, setCode] = useState("");
  const [policy, setPolicy] = useState<ResultPolicy>(loadPolicy);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  const load = () => invoke<Status>("tg_status").then(setSt, (e) => { setSt({ bot: null, paired: false }); setError(String(e)); });
  useEffect(() => {
    void load();
    const un = listen<{ kind: string; name?: string }>("telegram", ({ payload }) => {
      if (payload.kind === "paired") { setCode(""); setNote(t("Gekoppelt mit {name}.", { name: payload.name ?? t("deinem Chat") })); void load(); }
    });
    return () => { void un.then((f) => f()); };
  }, []);

  const saveToken = async () => {
    setBusy(true); setError("");
    try { const name = await invoke<string>("tg_set_token", { token }); setToken(""); setNote(`Bot @${name} gefunden.`); await load(); }
    catch (e) { setError(String(e)); }
    setBusy(false);
  };
  const pair = async () => {
    setError("");
    try { setCode(await invoke<string>("tg_pair_start")); } catch (e) { setError(String(e)); }
  };

  if (!st) return <p className="muted"><LoaderCircle size={14} className="spin" /> {t("Prüfe…")}</p>;
  return (
    <div className="settings-stack">
      <p className="muted">{t("Mit deinem eigenen Telegram-Bot bekommst du Freigaben mit Knöpfen und Ergebnisse aufs Handy und gibst unterwegs Aufträge. Es läuft über deinen Rechner, ohne Server: Lenzo muss dafür offen sein.")}</p>

      {!st.bot && (
        <>
          <ol className="tg-steps">
            <li>{t("In Telegram {bot} öffnen und {cmd} schicken.", { bot: "@BotFather", cmd: "/newbot" })}</li>
            <li>{t("Einen Namen wählen, zum Beispiel «Mein Lenzo».")}</li>
            <li>{t("Den Schlüssel, den BotFather schickt (123456789:AA…), hier einfügen.")}</li>
          </ol>
          <div className="mem-add">
            <input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} placeholder={t("Bot-Schlüssel von BotFather")} />
            <button className="primary-btn" disabled={busy || !token.trim()} onClick={() => void saveToken()}>{busy ? t("Prüfe…") : t("Speichern")}</button>
          </div>
        </>
      )}

      {st.bot && !st.paired && (
        <div className="settings-card">
          <Smartphone size={20} aria-hidden="true" />
          <div>
            <b>{t("Bot {name} ist bereit. Jetzt mit deinem Chat koppeln.", { name: `@${st.bot}` })}</b>
            {code ? (
              <p className="muted">{t("Öffne den Link auf dem Handy und tippe «Start», oder schick dem Bot")} <code>/start {code}</code>. {t("Der Code gilt 10 Minuten.")}</p>
            ) : <p className="muted">{t("Danach nimmt der Bot nur noch Nachrichten aus deinem Chat an.")}</p>}
            {code && (
              <div className="gh-device-actions">
                <button className="with-icon" onClick={() => void invoke("browser_open", { url: `https://t.me/${st.bot}?start=${code}` })}><ExternalLink size={14} />t.me/{st.bot}?start={code}</button>
                <span className="muted small"><LoaderCircle size={13} className="spin" /> {t("Warte auf dich…")}</span>
              </div>
            )}
          </div>
          {!code && <button className="primary-btn" onClick={() => void pair()}>Koppeln</button>}
        </div>
      )}

      {st.bot && st.paired && (
        <>
          <div className="settings-card">
            <Check size={20} aria-hidden="true" className="ok-icon" />
            <div><b>{t("Verbunden mit {name}", { name: `@${st.bot}` })}</b><p className="muted">{t("Freigaben kommen immer aufs Handy. Schreib dem Bot einen Auftrag, dein Buddy übernimmt ihn im offenen Projekt. /status zeigt, wer arbeitet.")}</p></div>
            <button className="with-icon" onClick={() => void invoke("tg_send", { text: t("Testnachricht von Lenzo. Alles verbunden."), buttons: [] }).then(() => setNote(t("Testnachricht geschickt.")), (e) => setError(String(e)))}><Send size={14} aria-hidden="true" />Test</button>
          </div>
          <div className="look-row">
            <span className="muted">{t("Ergebnisse schicken")}</span>
            <div className="segmented" role="radiogroup" aria-label={t("Ergebnisse schicken")}>
              {POLICIES.map(([p, label]) => <button key={p} role="radio" aria-checked={policy === p} className={policy === p ? "on" : ""} onClick={() => { setPolicy(p); savePolicy(p); }}>{label}</button>)}
            </div>
          </div>
        </>
      )}

      {st.bot && (
        <div className="settings-row-end">
          <button className="danger with-icon" onClick={async () => { if (await ask(t("Bot trennen? Lenzo vergisst Schlüssel und Kopplung."), { danger: true, ok: t("Trennen") })) void invoke("tg_clear").then(() => { setCode(""); setNote(""); void load(); }); }}><Unplug size={14} aria-hidden="true" />{t("Bot trennen")}</button>
        </div>
      )}
      {note && <p className="ok-msg">{note}</p>}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
