// Hell oder dunkel, gemeinsam für Startseite, Anmeldung und Dashboard. Die Wahl liegt im
// Browser, index.html setzt data-theme schon vor dem ersten Bild, damit nichts aufblitzt.
import { useEffect, useState } from "react";

export type ThemeChoice = "system" | "light" | "dark";
const KEY = "lenzo:theme";
const dark = () => window.matchMedia("(prefers-color-scheme: dark)");

export function storedTheme(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch { return "system"; }
}

export function rememberTheme(choice: ThemeChoice) {
  try { choice === "system" ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, choice); } catch { /* privater Modus */ }
}

export const resolveTheme = (choice: ThemeChoice): "light" | "dark" =>
  choice === "system" ? (dark().matches ? "dark" : "light") : choice;

/** Wechselt das Theme als Blende ab dem Klick. commit läuft danach und speichert die Wahl. */
export function revealTheme(next: "light" | "dark", commit: () => void, from?: { clientX: number; clientY: number }) {
  const root = document.documentElement;
  const apply = () => { root.dataset.theme = next; commit(); };
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return apply();
  if (!document.startViewTransition) {
    apply();
    root.animate({ opacity: [0.6, 1] }, { duration: 220 });
    return;
  }
  const x = from?.clientX ?? innerWidth / 2, y = from?.clientY ?? 0;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  root.dataset.vt = "theme";
  const transition = document.startViewTransition(apply);
  const styles = getComputedStyle(root);
  void transition.ready.then(() => root.animate(
    { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
    { duration: parseInt(styles.getPropertyValue("--dur-3")), easing: styles.getPropertyValue("--ease-out"), pseudoElement: "::view-transition-new(root)" },
  ));
  void transition.finished.finally(() => { delete root.dataset.vt; });
}

/** Für Seiten ohne Server-Einstellungen (Startseite, Anmeldung): gespeicherte Wahl, sonst System */
export function useLocalTheme() {
  const [choice, setChoice] = useState<ThemeChoice>("system");
  useEffect(() => setChoice(storedTheme()), []);
  const [resolved, setResolved] = useState<"light" | "dark">("dark"); // Vorgerendert: Der Effekt unten setzt den echten Wert
  useEffect(() => {
    const apply = () => {
      const r = resolveTheme(choice);
      document.documentElement.dataset.theme = r;
      setResolved(r);
    };
    apply();
    const mq = dark();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [choice]);
  const toggle = (from?: { clientX: number; clientY: number }) => {
    const next = resolved === "dark" ? "light" : "dark";
    revealTheme(next, () => { rememberTheme(next); setChoice(next); }, from);
  };
  return { resolved, toggle };
}
