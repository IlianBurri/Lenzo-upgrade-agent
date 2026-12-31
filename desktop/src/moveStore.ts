// Die eine Verbindung zu deinen anderen Computern (handover.ts), für das Fenster im Chat und die Einstellungen
import { useSyncExternalStore } from "react";
import type { Handover } from "./handover";

let now: Handover | null = null;
const listeners = new Set<() => void>();
export const handoverNow = () => now;
export const setHandover = (h: Handover | null) => { now = h; for (const l of listeners) l(); };
export function useHandover(): Handover | null {
  useSyncExternalStore((fn) => { let off = now?.subscribe(fn); const swap = () => { off?.(); off = now?.subscribe(fn); fn(); }; listeners.add(swap); return () => { off?.(); listeners.delete(swap); }; }, () => (now ? now.version() : -1));
  return now;
}
