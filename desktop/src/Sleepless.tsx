// Sleepless-Schalter (power.rs): Laptop zuklappen, Agenten arbeiten weiter, solange Lenzo läuft (Windows und Linux).
// Dazu auf Wunsch der Hotspot (net.rs): Ist das Internet weg, verbindet Lenzo das Handy und geht später ins WLAN zurück.
import { useEffect, useState } from "react";
import { invoke } from "./invoke";
import { listen } from "@tauri-apps/api/event";
import { t } from "./i18n";
import { notify } from "./notify";
import { announceNote } from "./remote";

const KEY = "lenzo.sleepless";
const HOTSPOT = "lenzo.hotspot";
const loadSleepless = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } };
const loadHotspot = () => { try { return localStorage.getItem(HOTSPOT) ?? ""; } catch { return ""; } };

/** Hotspot-Wächter nur, solange Sleepless an ist */
const applyHotspot = (on: boolean, hotspot: string) => invoke("net_watch_set", { hotspot: on && hotspot ? hotspot : null }).catch(() => {});

/** Beim Start: gemerkte Wahl anwenden. Aus heisst auch: was nach einem Absturz noch verstellt ist, zurückstellen. */
export const applySleepless = () => {
  void applyHotspot(loadSleepless(), loadHotspot());
  return invoke("awake_set", { on: loadSleepless() }).catch(() => {});
};

/** Meldet jeden Wechsel als Mitteilung des Systems, auch bei zugeklapptem Laptop sieht man es danach */
export const watchNetSwitch = () => listen<{ to: string; hotspot: boolean; ok: boolean; bluetooth?: boolean }>("net-switch", (e) => {
  const { to, hotspot, ok, bluetooth } = e.payload;
  // Unterwegs steht es auch auf dem Handy, sobald die Verbindung steht
  if (ok) announceNote(hotspot ? t("Das WLAN war weg. Lenzo arbeitet jetzt über «{name}» weiter.", { name: to }) : t("Lenzo arbeitet wieder über «{name}». Der Hotspot ist frei.", { name: to }));
  if (hotspot) void notify(ok ? t("Mit Hotspot verbunden") : t("Hotspot nicht erreichbar"), ok && bluetooth ? t("Das WLAN war weg. Lenzo arbeitet jetzt über Bluetooth mit «{name}» weiter, etwas langsamer.", { name: to }) : ok ? t("Das WLAN war weg. Lenzo arbeitet jetzt über «{name}» weiter.", { name: to }) : t("Lenzo konnte «{name}» nicht verbinden. Ist der Hotspot am Handy an?", { name: to }));
  else void notify(t("Zurück im WLAN"), t("Lenzo arbeitet wieder über «{name}». Der Hotspot ist frei.", { name: to }));
});

export function SleeplessSetting() {
  const [on, setOn] = useState(loadSleepless);
  const [hotspot, setHotspot] = useState(loadHotspot);
  const [networks, setNetworks] = useState<string[] | null>(null);
  const [error, setError] = useState("");
  // Kann Lenzo das gewählte Handy auch über Bluetooth erreichen? null = auf diesem System nicht vorgesehen
  const [bluetooth, setBluetooth] = useState<boolean | null>(null);
  useEffect(() => {
    let gone = false;
    setBluetooth(null);
    if (hotspot) invoke<boolean | null>("hotspot_bluetooth", { hotspot }).then((b) => { if (!gone) setBluetooth(b); }, () => {});
    return () => { gone = true; };
  }, [hotspot]);
  useEffect(() => { invoke<string[]>("wifi_saved").then(setNetworks, () => setNetworks([])); }, []);
  const toggle = async () => {
    setError("");
    try {
      await invoke("awake_set", { on: !on });
      localStorage.setItem(KEY, on ? "0" : "1");
      setOn(!on);
      await applyHotspot(!on, hotspot);
    } catch (e) { setError(String(e)); }
  };
  const pick = async (name: string) => {
    setError("");
    setHotspot(name);
    localStorage.setItem(HOTSPOT, name);
    try { await invoke("net_watch_set", { hotspot: on && name ? name : null }); } catch (e) { setError(String(e)); }
  };
  // Der gewählte Hotspot bleibt in der Liste, auch wenn das System ihn gerade nicht meldet
  const options = networks && hotspot && !networks.includes(hotspot) ? [hotspot, ...networks] : networks ?? [];
  return (
    <div className="settings-card sleepless-card">
      <div>
        <b>{t("Weiterarbeiten bei zugeklapptem Laptop")}</b>
        <p className="muted">{t("Solange Lenzo läuft, schläft der Laptop weder beim Zuklappen noch im Leerlauf. So arbeiten Agenten weiter, auch in der Tasche. Achtung: Der Laptop kann dabei warm werden und braucht mehr Akku. Beim Ausschalten oder Beenden von Lenzo gelten wieder deine Einstellungen. Unter Windows und Linux (mit systemd).")}</p>
        {error && <p className="error">{error}</p>}
      </div>
      <label className="switch" title={on ? t("Ausschalten") : t("Einschalten")}>
        <input type="checkbox" checked={on} onChange={() => void toggle()} aria-label={t("Weiterarbeiten bei zugeklapptem Laptop")} /><span />
      </label>
      {networks && networks.length + (hotspot ? 1 : 0) > 0 && (
        <div className={`sleepless-hotspot${on ? "" : " off"}`}>
          <label htmlFor="sleepless-hotspot">{t("Ist das WLAN weg, Hotspot verbinden")}</label>
          <select id="sleepless-hotspot" value={hotspot} onChange={(e) => void pick(e.target.value)}>
            <option value="">{t("Nicht wechseln")}</option>
            {options.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
          <p className="muted">{hotspot
            ? t("Nach 30 Sekunden ohne Internet verbindet Lenzo «{name}». Ist ein bekanntes WLAN wieder da, geht es zurück und spart so Handy-Daten.", { name: hotspot })
            : t("Wähle dein Handy aus deinen gespeicherten WLANs. Verbinde es dafür einmal von Hand.")}{!on && ` ${t("Gilt, sobald Sleepless an ist.")}`}</p>
          {hotspot && bluetooth !== null && <p className="muted">{bluetooth
            ? t("Ist es im WLAN nicht zu finden, nimmt Lenzo Bluetooth. Das ist langsamer, geht aber auch mit gesperrtem Handy. Am Handy müssen Hotspot und Bluetooth erlaubt sein.")
            : t("Kopple das Handy auch über Bluetooth, dann erreicht Lenzo es sogar gesperrt.")}</p>}
        </div>
      )}
    </div>
  );
}
