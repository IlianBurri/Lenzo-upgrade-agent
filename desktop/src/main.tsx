import { createRoot } from "react-dom/client";
import { startMonitoring } from "./monitor";
import * as monaco from "monaco-editor";
import editorWorker from "monaco-editor/esm/vs/editor/editor.worker?worker";
import { loader } from "@monaco-editor/react";
import { App } from "./App";
import { applyAppearance, loadAppearance } from "./appearance";
import { pullOnStart, startSync } from "./sync";
import "@fontsource-variable/geist";
import "./styles.css";

// Monaco lokal laden statt vom CDN. shortcut: nur der Basis-Worker, also keine TS/JSON-Intelligenz, bei Bedarf weitere Worker ergänzen.
self.MonacoEnvironment = { getWorker: () => new editorWorker() };
loader.config({ monaco });

// Aussehen vor dem ersten Bild setzen, damit nichts aufblitzt
applyAppearance(loadAppearance());

// Kennt die laufende App einen Befehl nicht, ist die Oberfläche neuer als die App (z. B. nach einem Update im
// Entwicklungsmodus). Dann zeigt die App oben einen Hinweis zum Neustart (Ereignis «lenzo-outdated»).
// Darf nie den Start verhindern: Ist das Objekt der App gesperrt, bleibt es beim zweiten Weg (nicht abgefangene Fehler).
const isMissingCommand = (e: unknown) => typeof e === "string" && /^Command \S+ not found$/.test(e);
const reportOutdated = (e: unknown) => { if (isMissingCommand(e)) dispatchEvent(new CustomEvent("lenzo-outdated", { detail: e })); };
addEventListener("unhandledrejection", (ev) => reportOutdated(ev.reason));
try {
  const internals = (window as unknown as { __TAURI_INTERNALS__?: { invoke: (...a: unknown[]) => Promise<unknown> } }).__TAURI_INTERNALS__;
  if (internals?.invoke) {
    const original = internals.invoke.bind(internals);
    const wrapped = async (...args: unknown[]) => {
      try { return await original(...args); } catch (e) { reportOutdated(e); throw e; }
    };
    internals.invoke = wrapped;
  }
} catch { /* gesperrt: dann eben nur über unhandledrejection */ }

// Geräte-Sync: zuerst einen neueren Stand von lenzo.fun holen (höchstens 3 Sekunden), dann zeichnen
void pullOnStart().finally(() => {
  applyAppearance(loadAppearance());
  startMonitoring();
  createRoot(document.getElementById("root")!).render(<App />);
  startSync();
});
