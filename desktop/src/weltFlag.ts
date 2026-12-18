// «Welt» (deine Agenten in 3D) ist eine Spielerei: standardmässig aus, unter Einstellungen → Allgemein einschaltbar.
const KEY = "lenzo.welt";
export function weltOn(): boolean {
  try { return localStorage.getItem(KEY) === "1"; } catch { return false; }
}
export const setWeltOn = (on: boolean) => { try { localStorage.setItem(KEY, on ? "1" : "0"); } catch { /* egal */ } };
