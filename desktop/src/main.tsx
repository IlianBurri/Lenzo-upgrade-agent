import { createRoot } from "react-dom/client";
import * as monaco from "monaco-editor";
import editorWorker from "monaco-editor/esm/vs/editor/editor.worker?worker";
import { loader } from "@monaco-editor/react";
import { App } from "./App";
import { applyAppearance, loadAppearance } from "./appearance";
import "@fontsource-variable/geist";
import "./styles.css";

// Monaco lokal laden statt vom CDN. shortcut: nur der Basis-Worker, also keine TS/JSON-Intelligenz, bei Bedarf weitere Worker ergänzen.
self.MonacoEnvironment = { getWorker: () => new editorWorker() };
loader.config({ monaco });

// Aussehen vor dem ersten Bild setzen, damit nichts aufblitzt
applyAppearance(loadAppearance());

createRoot(document.getElementById("root")!).render(<App />);
