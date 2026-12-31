// Hält den Laptop wach (power.rs), aus zwei Gründen: der Schalter «Sleepless», oder ein verbundenes Handy am Strom.
// Beide teilen sich eine Sperre. Hier steht, wann sie gilt, damit der eine Grund den anderen nicht ausschaltet.
import type { Battery } from "./battery";

const SLEEPLESS = "lenzo.sleepless", PHONE = "lenzo.handyAwake";
type Store = Pick<Storage, "getItem" | "setItem">;
const read = (s: Store, k: string) => { try { return s.getItem(k); } catch { return null; } };
export const loadSleepless = (s: Store = localStorage) => read(s, SLEEPLESS) === "1";
/** Fürs Handy wach bleiben: an, solange es niemand ausschaltet */
export const loadPhoneAwake = (s: Store = localStorage) => read(s, PHONE) !== "0";

export function createAwake(invoke: (cmd: string, args: { on: boolean }) => Promise<unknown>, store: Store) {
  let linked = false, battery: Battery | null | undefined, now: boolean | null = null, jobs: Promise<unknown> = Promise.resolve();
  // Ohne Akku ist es ein Computer am Strom. Noch nicht gelesen heisst: abwarten.
  const holds = () => loadPhoneAwake(store) && linked && battery !== undefined && !battery?.discharging;
  const want = () => loadSleepless(store) || holds();
  const apply = (): Promise<void> => {
    // Der Reihe nach, und erst beim Ausführen entscheiden: sonst gewinnt eine alte Antwort
    const job = jobs.then(async () => { const on = want(); if (on === now) return; await invoke("awake_set", { on }); now = on; });
    jobs = job.catch(() => {});
    return job;
  };
  const set = async (key: string, on: boolean) => {
    const old = read(store, key);
    store.setItem(key, on ? "1" : "0");
    try { await apply(); } catch (e) { store.setItem(key, old ?? (key === PHONE ? "1" : "0")); throw e; }
  };
  return {
    apply,
    phone(v: { linked?: boolean; battery?: Battery | null }) { if (v.linked !== undefined) linked = v.linked; if (v.battery !== undefined) battery = v.battery; void apply().catch(() => {}); },
    setSleepless: (on: boolean) => set(SLEEPLESS, on),
    setPhone: (on: boolean) => set(PHONE, on),
    /** Hält das Handy den Laptop gerade wach? */ holds,
  };
}
