// Glas in der Seitenleiste (src-tauri/src/glass.rs). Malt das System das Glas, bekommt <html> data-glass="native":
// Fenster und Seitenleiste werden durchsichtig, der Rest der App bleibt eine flache Fläche.
// Das Glas folgt dem Hell/Dunkel des Fensters, darum stellt Lenzo das Fenster auf sein eigenes Aussehen ein,
// sonst läge z. B. helles Glas unter heller Schrift.
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";

let native = false;
let theme: "dark" | "light" | null = null;

function syncWindow() {
  if (!native || !theme) return;
  getCurrentWindow().setTheme(theme).catch(() => { /* ältere App ohne Recht: Glas folgt dann dem System */ });
}

export async function initGlass() {
  try {
    native = (await invoke<string>("glass_mode")) === "native";
  } catch {
    native = false; // Browser-Vorschau oder ältere App
  }
  if (native) document.documentElement.dataset.glass = "native";
  syncWindow();
}

/** Wird bei jedem Wechsel von Hell und Dunkel aufgerufen */
export function glassTheme(resolved: "dark" | "light") {
  theme = resolved;
  syncWindow();
}
