// «Wissen» ist vorerst nur für dich: in Entwickler-Builds an, sonst nur, wenn es unter Einstellungen → Allgemein
// eingeschaltet ist. Die Inhalte bleiben immer auf diesem Rechner.
const KEY = "lenzo.wissen";
export function wissenOn(): boolean {
  try {
    const v = localStorage.getItem(KEY);
    return v === null ? import.meta.env.DEV : v === "1";
  } catch { return false; }
}
export const setWissenOn = (on: boolean) => { try { localStorage.setItem(KEY, on ? "1" : "0"); } catch { /* egal */ } };
