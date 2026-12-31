// Knopf unter dem Eingabefeld: «Wer macht weiter?». Wechselt den Agenten mitten im Gespräch, Verlauf und Dateien kommen mit.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, CircleCheck, Copy, Plus, RefreshCw } from "lucide-react";
import type { AgentKind } from "./agentProfiles";
import { choices, labelOf, LOCAL, refreshCodex, SETUP, type Installed } from "./agentSwitch";
import { ProviderMark } from "./providerLogos";
import { t } from "./i18n";

export function AgentPicker({ agent, found, busy, onPick, onCheck }: { agent: AgentKind; found: Installed[]; busy: boolean; onPick: (a: AgentKind) => void; onCheck: () => void }) {
  const [at, setAt] = useState<{ x: number; bottom: number } | null>(null), [more, setMore] = useState(false), [copied, setCopied] = useState(""), [, redraw] = useState(0);
  const button = useRef<HTMLButtonElement>(null), panel = useRef<HTMLDivElement>(null);
  const close = () => { setAt(null); setMore(false); button.current?.focus(); };
  useEffect(() => {
    if (!at) return;
    if (found.some((f) => f.name === "codex" && f.installed)) void refreshCodex().then(() => redraw((n) => n + 1));
    panel.current?.querySelector<HTMLButtonElement>("[aria-checked=true]")?.focus();
    const down = (e: MouseEvent) => { if (!panel.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) { setAt(null); setMore(false); } };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { close(); return; }
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      const all = [...(panel.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])], i = all.indexOf(document.activeElement as HTMLButtonElement);
      all[(i + (e.key === "ArrowDown" ? 1 : -1) + all.length) % all.length]?.focus();
    };
    addEventListener("mousedown", down); addEventListener("keydown", key);
    return () => { removeEventListener("mousedown", down); removeEventListener("keydown", key); };
  }, [at]);
  const missing = LOCAL.filter((a) => a !== agent && !found.some((f) => f.name === a && f.installed));
  const copy = (text: string) => void navigator.clipboard.writeText(text).then(() => { setCopied(text); setTimeout(() => setCopied(""), 1500); }, () => {});
  return <>
    <button ref={button} type="button" className="agent-pick" aria-haspopup="dialog" aria-expanded={!!at} disabled={busy} title={busy ? t("Wechseln geht, sobald der Agent fertig ist") : t("Wer macht weiter?")}
      onClick={(e) => { if (at) { close(); return; } const r = e.currentTarget.getBoundingClientRect(); setAt({ x: Math.max(8, Math.min(r.left, innerWidth - 348)), bottom: innerHeight - r.top + 6 }); }}>
      <ProviderMark agent={agent} size={18} /><span>{labelOf(agent)}</span><ChevronDown size={13} aria-hidden="true" />
    </button>
    {at && createPortal(<div ref={panel} className="agent-pop" role="dialog" aria-label={t("Wer macht weiter?")} style={{ left: at.x, bottom: at.bottom, maxHeight: innerHeight - at.bottom - 12 }}>
      <p>{t("Wer macht weiter?")}</p>
      <div role="radiogroup" aria-label={t("Wer macht weiter?")}>{choices(agent, found).map((c) => (
        <button key={c.id} type="button" role="radio" aria-checked={c.id === agent} onClick={() => { close(); if (c.id !== agent) onPick(c.id); }}><ProviderMark agent={c.id} size={32} /><span><b>{c.label}</b><small>{c.note}</small></span>{c.id === agent && <CircleCheck size={18} aria-hidden="true" className="on" />}</button>
      ))}</div>
      {missing.length > 0 && <button type="button" aria-expanded={more} onClick={() => setMore(!more)}><span className="provider-mark plus"><Plus size={16} aria-hidden="true" /></span><span><b>{t("Weiterer Agent")}</b><small>{t("Lenzo hilft beim Einrichten")}</small></span></button>}
      {more && <div className="agent-setup">
        <p>{t("Öffne das Terminal, füge die zwei Zeilen nacheinander ein und melde dich an. Danach steht der Agent hier.")}</p>
        {missing.map((a) => <div key={a}><b>{labelOf(a)}</b>{[SETUP[a]!.install, SETUP[a]!.login].map((c) => <button key={c} type="button" className="agent-cmd" title={t("Kopieren")} onClick={() => copy(c)}><code>{c}</code>{copied === c ? <CircleCheck size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}</button>)}</div>)}
        <button type="button" className="agent-again" onClick={onCheck}><RefreshCw size={14} aria-hidden="true" />{t("Erneut prüfen")}</button>
      </div>}
    </div>, document.body)}
  </>;
}
