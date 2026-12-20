// Einstellungen → Handy: eigenen Discord-Bot eintragen und mit deinem Konto koppeln (wie TelegramSettings).
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Check, ExternalLink, LoaderCircle, MessageCircle, Send, Unplug } from "lucide-react";
import { ask } from "./Ask";
import { t } from "./i18n";

interface Status { bot: string | null; paired: boolean; invite: string | null }

export function DiscordSettings() {
  const [st, setSt] = useState<Status | null>(null);
  const [token, setToken] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  const load = () => invoke<Status>("dc_status").then(setSt, (e) => { setSt({ bot: null, paired: false, invite: null }); setError(String(e)); });
  useEffect(() => {
    void load();
    const un = listen<{ kind: string; name?: string }>("discord", ({ payload }) => {
      if (payload.kind === "paired") { setCode(""); setNote(t("Gekoppelt mit {name}.", { name: payload.name ?? t("deinem Konto") })); void load(); }
    });
    return () => { void un.then((f) => f()); };
  }, []);

  const saveToken = async () => {
    setBusy(true); setError("");
    try { const name = await invoke<string>("dc_set_token", { token }); setToken(""); setNote(`Bot ${name} gefunden.`); await load(); }
    catch (e) { setError(String(e)); }
    setBusy(false);
  };
  const pair = async () => {
    setError("");
    try { setCode(await invoke<string>("dc_pair_start")); } catch (e) { setError(String(e)); }
  };
  const open = (url: string) => void invoke("browser_open", { url });

  if (!st) return <p className="muted"><LoaderCircle size={14} className="spin" /> {t("Prüfe…")}</p>;
  return (
    <div className="settings-stack">
      <h3 className="settings-sub">Discord</h3>
      <p className="muted">{t("Dasselbe über einen eigenen Discord-Bot: Freigaben mit Knöpfen, Ergebnisse und Aufträge per Direktnachricht. Auch das läuft über deinen Rechner.")}</p>

      {!st.bot && (
        <>
          <ol className="tg-steps">
            <li>{t("Im")} <button className="link-btn" onClick={() => open("https://discord.com/developers/applications")}>Discord Developer Portal</button> {t("«New Application» anlegen, zum Beispiel «Mein Lenzo».")}</li>
            <li>{t("Links auf «Bot», dann «Reset Token» und den Schlüssel kopieren.")}</li>
            <li>{t("Den Schlüssel hier einfügen.")}</li>
          </ol>
          <div className="mem-add">
            <input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} placeholder={t("Bot-Schlüssel aus dem Developer Portal")} />
            <button className="primary-btn" disabled={busy || !token.trim()} onClick={() => void saveToken()}>{busy ? t("Prüfe…") : t("Speichern")}</button>
          </div>
        </>
      )}

      {st.bot && !st.paired && (
        <div className="settings-card">
          <MessageCircle size={20} aria-hidden="true" />
          <div>
            <b>{t("Bot {name} ist bereit. Jetzt mit deinem Konto koppeln.", { name: st.bot ?? "" })}</b>
            <p className="muted">{t("Damit du ihm schreiben kannst, lade ihn zuerst auf einen eigenen Server ein. Er braucht dort keine Rechte.")}</p>
            {st.invite && <div className="gh-device-actions"><button className="with-icon" onClick={() => open(st.invite!)}><ExternalLink size={14} />{t("Bot einladen")}</button></div>}
            {code && (
              <>
                <p className="muted">{t("Schick dem Bot jetzt als Direktnachricht:")} <code>start {code}</code>. {t("Der Code gilt 10 Minuten.")}</p>
                <span className="muted small"><LoaderCircle size={13} className="spin" /> {t("Warte auf dich…")}</span>
              </>
            )}
          </div>
          {!code && <button className="primary-btn" onClick={() => void pair()}>Koppeln</button>}
        </div>
      )}

      {st.bot && st.paired && (
        <div className="settings-card">
          <Check size={20} aria-hidden="true" className="ok-icon" />
          <div><b>{t("Verbunden mit {name}", { name: st.bot ?? "" })}</b><p className="muted">{t("Freigaben und Ergebnisse kommen auch per Discord. Schreib dem Bot einen Auftrag, dein Buddy übernimmt ihn.")}</p></div>
          <button className="with-icon" onClick={() => void invoke("dc_send", { text: t("Testnachricht von Lenzo. Alles verbunden."), buttons: [] }).then(() => setNote(t("Testnachricht geschickt.")), (e) => setError(String(e)))}><Send size={14} aria-hidden="true" />Test</button>
        </div>
      )}

      {st.bot && (
        <div className="settings-row-end">
          <button className="danger with-icon" onClick={async () => { if (await ask(t("Discord-Bot trennen? Lenzo vergisst Schlüssel und Kopplung."), { danger: true, ok: t("Trennen") })) void invoke("dc_clear").then(() => { setCode(""); setNote(""); void load(); }); }}><Unplug size={14} aria-hidden="true" />{t("Bot trennen")}</button>
        </div>
      )}
      {note && <p className="ok-msg">{note}</p>}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
