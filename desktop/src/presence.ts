// Sitzt du gerade am Laptop? Dann braucht das Handy nicht zu klingeln. Ein offenes Fenster allein genügt nicht:
// liegt der Laptop offen auf dem Tisch und du schreibst vom Bett aus, soll das Ergebnis aufs Handy.
const AWAY = 3 * 60_000;
let input = 0, phone = 0;
export const sawInput = (at = Date.now()) => { input = at; };
export const sawPhone = (at = Date.now()) => { phone = at; };
export const atLaptop = (now = Date.now()) => input > phone && now - input < AWAY;
/** Merkt sich Tasten, Klicks und Mausbewegungen */
export function watchInput(): () => void {
  const on = () => sawInput();
  const kinds = ["pointerdown", "pointermove", "keydown", "wheel"];
  for (const k of kinds) addEventListener(k, on, { capture: true, passive: true });
  return () => { for (const k of kinds) removeEventListener(k, on, { capture: true }); };
}
