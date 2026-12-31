// Der eine Wächter über Pull Requests (prWatch.ts), für das Handy und den Git-Reiter
import { useSyncExternalStore } from "react";
import type { Watch } from "./prWatch";

let watch: Watch | null = null;
const listeners = new Set<() => void>();
export const watchNow = () => watch;
export const setWatch = (w: Watch | null) => { watch = w; for (const l of listeners) l(); };
export function useWatch(): Watch | null {
  useSyncExternalStore((fn) => { let off = watch?.subscribe(fn); const swap = () => { off?.(); off = watch?.subscribe(fn); fn(); }; listeners.add(swap); return () => { off?.(); listeners.delete(swap); }; }, () => (watch ? watch.version() : -1));
  return watch;
}
