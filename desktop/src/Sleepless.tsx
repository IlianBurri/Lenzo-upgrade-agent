// Sleepless-Schalter (power.rs): Laptop zuklappen, Agenten arbeiten weiter, solange Lenzo läuft (Windows und Linux).
import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { t } from "./i18n";

const KEY = "lenzo.sleepless";
export const loadSleepless = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } };

/** Beim Start: gemerkte Wahl anwenden. Aus heisst auch: was nach einem Absturz noch verstellt ist, zurückstellen. */
export const applySleepless = () => invoke("awake_set", { on: loadSleepless() }).catch(() => {});

export function SleeplessSetting() {
  const [on, setOn] = useState(loadSleepless);
  const [error, setError] = useState("");
  const toggle = async () => {
    setError("");
    try {
      await invoke("awake_set", { on: !on });
      localStorage.setItem(KEY, on ? "0" : "1");
      setOn(!on);
    } catch (e) { setError(String(e)); }
  };
  return (
    <div className="settings-card">
      <div>
        <b>{t("Weiterarbeiten bei zugeklapptem Laptop")}</b>
        <p className="muted">{t("Solange Lenzo läuft, schläft der Laptop weder beim Zuklappen noch im Leerlauf. So arbeiten Agenten weiter, auch in der Tasche. Achtung: Der Laptop kann dabei warm werden und braucht mehr Akku. Beim Ausschalten oder Beenden von Lenzo gelten wieder deine Einstellungen. Unter Windows und Linux (mit systemd).")}</p>
        {error && <p className="error">{error}</p>}
      </div>
      <label className="switch" title={on ? t("Ausschalten") : t("Einschalten")}>
        <input type="checkbox" checked={on} onChange={() => void toggle()} aria-label={t("Weiterarbeiten bei zugeklapptem Laptop")} /><span />
      </label>
    </div>
  );
}
