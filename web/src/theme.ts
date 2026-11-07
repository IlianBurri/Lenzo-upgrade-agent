// Hell oder dunkel, gemeinsam für Startseite, Anmeldung und Dashboard. Die Wahl liegt im
// Browser, index.html setzt data-theme schon vor dem ersten Bild, damit nichts aufblitzt.
import { useEffect, useState } from "react";

export type ThemeChoice = "system" | "light" | "dark";
const KEY = "relvo:theme";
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

/** Für Seiten ohne Server-Einstellungen (Startseite, Anmeldung): gespeicherte Wahl, sonst System */
export function useLocalTheme() {
  const [choice, setChoice] = useState<ThemeChoice>(storedTheme);
  const [resolved, setResolved] = useState(() => resolveTheme(choice));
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
  const toggle = () => {
    const next = resolved === "dark" ? "light" : "dark";
    rememberTheme(next);
    setChoice(next);
  };
  return { resolved, toggle };
}
