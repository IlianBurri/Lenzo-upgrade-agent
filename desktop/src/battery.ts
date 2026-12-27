// Akku-Warnung: einmal bei 20 % und einmal bei 10 %, solange der Laptop vom Akku lebt. Am Strom beginnt es von vorn.
export interface Battery { percent: number; discharging: boolean }
const STEPS = [10, 20];
/** `warned`: die tiefste Stufe, vor der schon gewarnt wurde (100 = noch gar nicht) */
export function batteryStep(warned: number, b: Battery | null): { warned: number; warn: boolean } {
  if (!b) return { warned, warn: false };
  if (!b.discharging) return { warned: 100, warn: false };
  const step = STEPS.find((s) => b.percent <= s);
  return step !== undefined && step < warned ? { warned: step, warn: true } : { warned, warn: false };
}
