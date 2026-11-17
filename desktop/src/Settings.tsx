// Einstellungen: Lenzo-Konto und Anbieter. Öffnet sich über das Konto unten links.
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Providers } from "./Providers";

export function Settings({ onAccountChange }: { onAccountChange: () => void }) {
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
