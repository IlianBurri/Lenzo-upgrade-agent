// Live-Leiste der Browser-Steuerung (browsectl.rs): was der Agent im Browser gerade tut, und «Übernehmen».
// Übernommen heisst: Agenten warten, du klickst selbst (z. B. Anmeldung), mit «Zurückgeben» machen sie weiter.
import { useEffect, useState } from "react";
import { invoke } from "./invoke";
import { listen } from "@tauri-apps/api/event";
import { AppWindow, Hand, MousePointerClick, Play } from "lucide-react";
import { t, locale } from "./i18n";

interface Step { action: string; detail: string; at: number }

export function BrowserLive({ compact = false }: { compact?: boolean }) {
  const [steps, setSteps] = useState<Step[]>([]);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    void invoke<boolean>("browser_paused").then(setPaused, () => {});
    const un = listen<{ action: string; detail: string; paused: boolean }>("browser-agent", ({ payload: p }) => {
      setPaused(p.paused);
      setSteps((s) => [{ action: p.action, detail: p.detail, at: Date.now() }, ...s].slice(0, 8));
    });
    return () => { un.then((f) => f()); };
  }, []);

  if (!steps.length && !paused) return null;
  const toggle = () => invoke("browser_pause", { paused: !paused }).then(() => setPaused(!paused), () => {});
  const shown = compact ? steps.slice(0, 3) : steps;

  return (
    <div className={`browser-live ${paused ? "paused" : ""}`} role="status">
      <div className="browser-live-head">
        <MousePointerClick size={15} aria-hidden="true" />
        <b>{paused ? t("Du steuerst den Browser") : t("Agent steuert den Browser")}</b>
        <span className="spacer" />
        <button className="icon-btn" title={t("Browserfenster zeigen")} aria-label={t("Browserfenster zeigen")} onClick={() => void invoke("browser_go", { action: "show" }).catch(() => {})}><AppWindow size={14} /></button>
        <button className={paused ? "primary-btn with-icon" : "with-icon"} onClick={() => void toggle()}
          title={paused ? t("Der Agent macht da weiter, wo du aufgehört hast") : t("Der Agent wartet, du klickst selbst")}>
          {paused ? <><Play size={14} aria-hidden="true" />{t("Zurückgeben")}</> : <><Hand size={14} aria-hidden="true" />{t("Übernehmen")}</>}
        </button>
      </div>
      {paused && <p className="muted browser-live-note">{t("Der Agent wartet. Melde dich an oder klick, was nötig ist, dann gib zurück.")}</p>}
      <ol className="browser-live-steps">
        {shown.map((s, i) => (
          <li key={s.at + i} className={i === 0 ? "now" : ""}>
            <span className="browser-live-action">{t(s.action)}</span>
            {s.detail && <span className="browser-live-detail">{t(s.detail)}</span>}
            <span className="muted">{new Date(s.at).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
