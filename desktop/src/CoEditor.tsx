// Gemeinsam bearbeiten: Monaco-Editor an einem Yjs-Dokument (coDoc.ts), mit Cursorn und Namen der anderen.
// Der Gastgeber speichert automatisch in seine Datei; wer mitmacht, kann den Stand jederzeit in die eigene Datei übernehmen.
import { useEffect, useRef, useState } from "react";
import Editor from "@monaco-editor/react";
import type * as Monaco from "monaco-editor";
import { MonacoBinding } from "y-monaco";
import { Download, Users, X } from "lucide-react";
import type { CoDoc } from "./coDoc";
import { t } from "./i18n";

const LANG: Record<string, string> = { ts: "typescript", tsx: "typescript", js: "javascript", jsx: "javascript", json: "json", md: "markdown", css: "css", html: "html", rs: "rust", py: "python", yml: "yaml", yaml: "yaml", toml: "ini", sh: "shell" };
const language = (path: string) => LANG[path.split(".").pop()?.toLowerCase() ?? ""] ?? "plaintext";

export function CoEditor({ co, title, path, host, isHost, theme, saved, onSaveMine, onClose }: {
  co: CoDoc; title: string; path: string; host: string; isHost: boolean; theme: "light" | "dark"; saved?: string;
  onSaveMine: (text: string) => Promise<void>; onClose: () => void;
}) {
  const [peers, setPeers] = useState(co.peers());
  const [note, setNote] = useState("");
  const binding = useRef<MonacoBinding | null>(null);

  // Wer mitmacht: Namen oben, Farben für Cursor und Markierungen
  useEffect(() => {
    const update = () => setPeers(co.peers());
    co.awareness.on("change", update);
    return () => { co.awareness.off("change", update); binding.current?.destroy(); };
  }, [co]);
  const css = peers.map((p) => `.yRemoteSelection-${p.client}{background:${p.color}33}.yRemoteSelectionHead-${p.client}{position:absolute;border-left:2px solid ${p.color};height:100%;box-sizing:border-box}.yRemoteSelectionHead-${p.client}::after{content:"${p.name.replace(/["\\]/g, "")}";position:absolute;top:-1.25em;left:-2px;padding:0 4px;border-radius:3px;background:${p.color};color:#fff;font:600 10px/1.25em system-ui;white-space:nowrap}`).join("");

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);

  const mount = (editor: Monaco.editor.IStandaloneCodeEditor) => {
    const model = editor.getModel();
    if (model) binding.current = new MonacoBinding(co.text, model, new Set([editor]), co.awareness);
  };

  return (
    <div className="agent-layer open co-layer">
      <div className="agent-backdrop" onClick={onClose} />
      <section className="agent-window co-window" role="dialog" aria-modal="true" aria-label={`${title} gemeinsam bearbeiten`}>
        <style>{css}</style>
        <header className="live-head">
          <Users size={17} aria-hidden="true" />
          <span className="co-title"><b>{title}</b><small className="muted">{path} · {isHost ? `du bist Gastgeber${saved ? ` · ${saved}` : ""}` : `bei ${host}`}</small></span>
          <span className="spacer" />
          <span className="co-peers" aria-label={t("Wer mitmacht")}>
            {peers.length === 0 && <small className="muted">{t("Noch niemand dabei")}</small>}
            {peers.map((p) => <span key={p.client} className="co-peer" style={{ background: p.color }} title={p.name}>{p.name.slice(0, 1).toUpperCase()}</span>)}
          </span>
          {!isHost && (
            <button className="with-icon" title={t("Aktuellen Stand in deine eigene Datei schreiben")} onClick={() => void onSaveMine(co.text.toString()).then(() => setNote(t("In deine Datei übernommen.")), (e) => setNote(String(e)))}>
              <Download size={14} aria-hidden="true" />{t("In meine Datei")}
            </button>
          )}
          <button className="icon-btn" title={t("Schliessen (Esc)")} aria-label={t("Schliessen")} onClick={onClose}><X size={16} /></button>
        </header>
        {note && <p className="ok-msg co-note">{note}</p>}
        <div className="co-editor">
          <Editor theme={theme === "dark" ? "vs-dark" : "vs"} language={language(path)} defaultValue="" onMount={mount}
            options={{ minimap: { enabled: false }, wordWrap: "on", fontSize: 13.5, scrollBeyondLastLine: false, automaticLayout: true }} />
        </div>
      </section>
    </div>
  );
}
