/** Bewegung reduzieren: in Lenzo eingestellt oder vom Betriebssystem gewünscht */
export const reducedMotion = () => document.documentElement.dataset.motion === "reduziert" || matchMedia("(prefers-reduced-motion: reduce)").matches;
