// Oberfläche der Lenzo-Ansicht (Phase 0): zeigt, dass React im Webview läuft und die Erweiterung den Rust-Helfer erreicht.
// Farben kommen aus dem Theme von VS Code (--vscode-*), damit jedes Theme passt.
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

declare function acquireVsCodeApi(): { postMessage(m: unknown): void };
const vscode = acquireVsCodeApi();

type Msg = { type: "info"; helper: string; version: string; app: string } | { type: "pong"; server: string; tools: string[] } | { type: "error"; text: string };

function App() {
  const [info, setInfo] = useState<{ helper: string; version: string; app: string } | null>(null);
  const [result, setResult] = useState<{ server: string; tools: string[] } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const on = (e: MessageEvent<Msg>) => {
      const m = e.data;
      if (m.type === "info") setInfo(m);
      if (m.type === "pong") { setResult(m); setError(""); setBusy(false); }
      if (m.type === "error") { setError(m.text); setResult(null); setBusy(false); }
    };
    addEventListener("message", on);
    vscode.postMessage({ type: "ready" });
    return () => removeEventListener("message", on);
  }, []);
  const wide = document.body.dataset.mode === "breit";
  return (
    <main style={{ padding: wide ? "24px 32px" : "12px", fontFamily: "var(--vscode-font-family)", fontSize: "var(--vscode-font-size)", color: "var(--vscode-foreground)" }}>
      <h2 style={{ margin: "0 0 4px", fontSize: wide ? 22 : 15 }}>Lenzo Agent</h2>
      <p style={{ margin: "0 0 12px", color: "var(--vscode-descriptionForeground)" }}>
        Phase 0: React läuft{info ? ` in ${info.app} ${info.version}` : ""}. {wide ? "Breite Agentenansicht im Editor." : "Ansicht in der Seitenleiste."}
      </p>
      <button disabled={busy} onClick={() => { setBusy(true); vscode.postMessage({ type: "ping" }); }}
        style={{ padding: "6px 12px", border: 0, borderRadius: 4, background: "var(--vscode-button-background)", color: "var(--vscode-button-foreground)", cursor: "pointer" }}>
        {busy ? "Frage den Helfer …" : "Rust-Helfer testen"}
      </button>
      {info && <p style={{ fontSize: 12, color: "var(--vscode-descriptionForeground)", wordBreak: "break-all" }}>Helfer: <code>{info.helper}</code></p>}
      {result && (
        <div style={{ marginTop: 8 }}>
          <b>{result.server}</b> antwortet mit {result.tools.length} Werkzeugen:
          <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>{result.tools.map((t) => <li key={t}><code>{t}</code></li>)}</ul>
        </div>
      )}
      {error && <p style={{ color: "var(--vscode-errorForeground)" }}>{error}</p>}
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
