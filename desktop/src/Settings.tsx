// Einstellungen: Lenzo-Konto und Anbieter. Öffnet sich über das Konto unten links.
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Providers } from "./Providers";
import { ACCENTS, FONT_SIZES, THEMES, type Accent, type Appearance, type FontSize } from "./appearance";

export function Settings({ onAccountChange, look, onLook }: { onAccountChange: () => void; look: Appearance; onLook: (a: Appearance) => void }) {
  const [connected, setConnected] = useState<boolean | null>(null);
  const [key, setKey] = useState("");
  const [error, setError] = useState("");

  const load = () => invoke<boolean>("lenzo_connected").then(setConnected, () => setConnected(false));
  useEffect(() => { void load(); }, []);

  const connect = async () => {
    setError("");
    try { await invoke("lenzo_connect", { key }); setKey(""); await load(); onAccountChange(); }
    catch (e) { setError(String(e)); }
  };
  const disconnect = async () => {
    setError("");
    try { await invoke("lenzo_disconnect"); await load(); onAccountChange(); }
    catch (e) { setError(String(e)); }
  };

  return (
    <div className="page">
      <h2>Einstellungen</h2>
      <section className="prov">
        <div className="prov-head"><b>Aussehen</b></div>
        <div className="look-row">
          <span className="muted">Farbschema</span>
          <div className="segmented" role="radiogroup" aria-label="Farbschema">
            {THEMES.map(([t, label]) => <button key={t} role="radio" aria-checked={look.theme === t} className={look.theme === t ? "on" : ""} onClick={() => onLook({ ...look, theme: t })}>{label}</button>)}
          </div>
        </div>
        <div className="look-row">
          <span className="muted">Akzent</span>
          <div className="swatches" role="radiogroup" aria-label="Akzentfarbe">
            {(Object.keys(ACCENTS) as Accent[]).map((a) => (
              <button key={a} role="radio" aria-checked={look.accent === a} title={ACCENTS[a].label} aria-label={ACCENTS[a].label}
                className={`swatch ${look.accent === a ? "on" : ""}`} style={{ background: ACCENTS[a].dark }} onClick={() => onLook({ ...look, accent: a })} />
            ))}
          </div>
        </div>
        <div className="look-row">
          <span className="muted">Schriftgrösse</span>
          <div className="segmented" role="radiogroup" aria-label="Schriftgrösse">
            {(Object.keys(FONT_SIZES) as FontSize[]).map((f) => <button key={f} role="radio" aria-checked={look.fontSize === f} className={look.fontSize === f ? "on" : ""} onClick={() => onLook({ ...look, fontSize: f })}>{FONT_SIZES[f].label}</button>)}
          </div>
        </div>
      </section>
      <section className="prov">
        <div className="prov-head"><b>Lenzo-Konto</b><span className={connected ? "agent-state ok" : "muted"}>{connected === null ? "" : connected ? "verbunden" : "nicht verbunden"}</span></div>
        <p className="muted">Mit dem Konto holt der Agent deinen Bauplan von lenzo.fun. Die Anmeldung über den Browser kommt noch, bis dahin verbindest du dich mit dem Schlüssel aus Lenzo → Bauplan.</p>
        {connected ? (
          <div className="prov-actions"><button className="danger" onClick={() => void disconnect()}>Abmelden</button></div>
        ) : (
          <form className="prov-form" onSubmit={(e) => { e.preventDefault(); void connect(); }}>
            <input type="password" autoComplete="off" placeholder="Schlüssel aus Lenzo" value={key} onChange={(e) => setKey(e.target.value)} />
            <button disabled={!key.trim()}>Verbinden</button>
          </form>
        )}
        {error && <p className="error">{error}</p>}
      </section>
      <Providers />
    </div>
  );
}
