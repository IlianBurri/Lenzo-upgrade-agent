// Einstellungen → Handy: eigene Slack-App eintragen und mit deinem Konto koppeln (wie DiscordSettings).
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Check, Copy, LoaderCircle, MessageCircle, Send, Unplug } from "lucide-react";
import { ask } from "./Ask";
import { t } from "./i18n";

interface Status { bot: string | null; team: string | null; paired: boolean }

export function SlackSettings() {
  const [st, setSt] = useState<Status | null>(null);
  const [botToken, setBotToken] = useState("");
  const [appToken, setAppToken] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  const load = () => invoke<Status>("sl_status").then(setSt, (e) => { setSt({ bot: null, team: null, paired: false }); setError(String(e)); });
  useEffect(() => {
    void load();
    const un = listen<{ kind: string }>("slack", ({ payload }) => {
      if (payload.kind === "paired") { setCode(""); setNote("Gekoppelt mit deinem Slack-Konto."); void load(); }
    });
    return () => { void un.then((f) => f()); };
  }, []);

  const save = async () => {
    setBusy(true); setError("");
    try { const name = await invoke<string>("sl_set_tokens", { botToken, appToken }); setBotToken(""); setAppToken(""); setNote(`App ${name} gefunden.`); await load(); }
    catch (e) { setError(String(e)); }
    setBusy(false);
  };
  const copyManifest = async () => {
    try { await navigator.clipboard.writeText(await invoke<string>("sl_manifest")); setNote("Vorlage kopiert."); } catch (e) { setError(String(e)); }
  };
  const pair = async () => {
    setError("");
    try { setCode(await invoke<string>("sl_pair_start")); } catch (e) { setError(String(e)); }
  };
  const open = (url: string) => void invoke("browser_open", { url });

  if (!st) return <p className="muted"><LoaderCircle size={14} className="spin" /> {t("Prüfe…")}</p>;
  return (
    <div className="settings-stack">
      <h3 className="settings-sub">Slack</h3>
      <p className="muted">{t("Dasselbe über eine eigene Slack-App: Freigaben mit Knöpfen, Ergebnisse und Aufträge per Direktnachricht. Auch das läuft über deinen Rechner, ohne öffentliche Adresse.")}</p>

      {!st.bot && (
        <>
          <ol className="tg-steps">
            <li><button className="link-btn" onClick={() => void copyManifest()}><Copy size={12} aria-hidden="true" /> {t("Vorlage kopieren")}</button>{t(", dann auf")} <button className="link-btn" onClick={() => open("https://api.slack.com/apps?new_app=1")}>api.slack.com/apps</button> {t("«From a manifest» wählen, deinen Workspace auswählen und die Vorlage einfügen.")}</li>
            <li>{t("«Install to Workspace». Dann unter «OAuth & Permissions» den Bot-Schlüssel (xoxb-…) kopieren.")}</li>
            <li>{t("Unter «Basic Information» → «App-Level Tokens» einen Schlüssel mit {scope} erzeugen (xapp-…).", { scope: "connections:write" })}</li>
            <li>{t("Beide Schlüssel hier einfügen.")}</li>
          </ol>
          <div className="mem-add">
            <input type="password" autoComplete="off" value={botToken} onChange={(e) => setBotToken(e.target.value)} placeholder={t("Bot-Schlüssel (xoxb-…)")} aria-label={t("Slack Bot-Schlüssel")} />
          </div>
          <div className="mem-add">
            <input type="password" autoComplete="off" value={appToken} onChange={(e) => setAppToken(e.target.value)} placeholder={t("App-Schlüssel (xapp-…)")} aria-label={t("Slack App-Schlüssel")} />
            <button className="primary-btn" disabled={busy || !botToken.trim() || !appToken.trim()} onClick={() => void save()}>{busy ? t("Prüfe…") : t("Speichern")}</button>
          </div>
        </>
      )}

      {st.bot && !st.paired && (
        <div className="settings-card">
          <MessageCircle size={20} aria-hidden="true" />
          <div>
            <b>{t("App {name} ist bereit. Jetzt mit deinem Konto koppeln.", { name: `${st.bot}${st.team ? ` (${st.team})` : ""}` })}</b>
            <p className="muted">{t("In Slack links unter «Apps» auf {name} klicken, dort kannst du ihr schreiben.", { name: st.bot ?? "" })}</p>
            {code && (
              <>
                <p className="muted">{t("Schick der App jetzt:")} <code>start {code}</code>. {t("Der Code gilt 10 Minuten.")}</p>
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
          <div><b>{t("Verbunden mit {name}", { name: st.bot ?? "" })}</b><p className="muted">{t("Freigaben und Ergebnisse kommen auch per Slack. Schreib der App einen Auftrag, dein Buddy übernimmt ihn.")}</p></div>
          <button className="with-icon" onClick={() => void invoke("sl_send", { text: t("Testnachricht von Lenzo. Alles verbunden."), buttons: [] }).then(() => setNote(t("Testnachricht geschickt.")), (e) => setError(String(e)))}><Send size={14} aria-hidden="true" />Test</button>
        </div>
      )}

      {st.bot && (
        <div className="settings-row-end">
          <button className="danger with-icon" onClick={async () => { if (await ask(t("Slack-App trennen? Lenzo vergisst Schlüssel und Kopplung."), { danger: true, ok: t("Trennen") })) void invoke("sl_clear").then(() => { setCode(""); setNote(""); void load(); }); }}><Unplug size={14} aria-hidden="true" />{t("App trennen")}</button>
        </div>
      )}
      {note && <p className="ok-msg">{note}</p>}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
