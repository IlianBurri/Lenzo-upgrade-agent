// Die eine Handy-Zentrale (phoneHub.ts), damit die Einstellungen sehen, was sie gerade tut
import { useSyncExternalStore } from "react";
import type { Hub } from "./phoneHub";

let hub: Hub | null = null;
const listeners = new Set<() => void>();
export const hubNow = () => hub;
export const setHub = (h: Hub | null) => { hub = h; for (const l of listeners) l(); };
/** Zeichnet neu, sobald sich an den Handys oder am Code etwas ändert */
export function useHub(): Hub | null {
  useSyncExternalStore((fn) => { let off = hub?.subscribe(fn); const swap = () => { off?.(); off = hub?.subscribe(fn); fn(); }; listeners.add(swap); return () => { off?.(); listeners.delete(swap); }; }, () => (hub ? hub.version() : -1));
  return hub;
}
