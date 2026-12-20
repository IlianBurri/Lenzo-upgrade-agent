// Modellauswahl: der Knopf ist eine Pille mit Anbieter-Kürzel und Modellname. Beim Öffnen wächst aus der Pille ein
// Panel, in dem das gewählte Modell genau auf dem Knopf liegt; beim Schliessen faltet es sich auf das gewählte Modell
// zurück. Suche, Tastatur (Pfeile, Pos1/Ende, Enter, Esc), gleitende Markierung, unten Beschreibung mit Tempo und Tiefe.
// Animationen mit der Web Animations API und Feder-Kurven (CSS linear()), ohne Zusatz-Bibliothek; «Bewegung reduziert»
// schaltet sie ab. Kürzel statt Firmenlogos, damit keine fremden Marken verwendet werden.
// Nach «model-picker» aus Rare UI (https://rareui.com). Copyright (c) 2026 Swami Malode. MIT + Commons Clause + Attribution
// (Lizenz: https://github.com/swamimalode07/rare-ui).
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronsUpDown, Search } from "lucide-react";

import { defaultModel, isApi, type AgentKind as Agent } from "./agentProfiles";
import { ProviderMark } from "./providerLogos";
import { EffortSlider } from "./EffortSlider";
import { t } from "./i18n";

interface Option { value: string; label: string; note: string; speed?: number; depth?: number }

const OPTIONS: Record<Agent, Option[]> = {
  claude: [
    { value: "sonnet", label: "Sonnet", note: t("Ausgewogen, für den Alltag"), speed: 4, depth: 4 },
    { value: "opus", label: "Opus", note: t("Am gründlichsten, teurer"), speed: 2, depth: 5 },
    { value: "haiku", label: "Haiku", note: t("Schnell und günstig"), speed: 5, depth: 2 },
  ],
  codex: [],
  anthropic: [
    { value: "claude-opus-5-5", label: "Opus 5.5", note: t("Am gründlichsten, teurer"), speed: 2, depth: 5 },
    { value: "claude-sonnet-5-5", label: "Sonnet 5.5", note: t("Ausgewogen, für den Alltag"), speed: 4, depth: 4 },
    { value: "claude-haiku-5-5", label: "Haiku 5.5", note: t("Schnell und günstig"), speed: 5, depth: 2 },
  ],
  // Bei diesen Anbietern tippst du den Modellnamen in die Suche (z. B. «anthropic/claude-sonnet-5.5» bei OpenRouter, «qwen3» bei Ollama)
  openai: [], openrouter: [], gemini: [], ollama: [],
};
const PROVIDER: Record<Agent, string> = {
  claude: "Claude Code", codex: "Codex", anthropic: "Anthropic (API)", openai: "OpenAI (API)",
  openrouter: "OpenRouter (API)", gemini: "Gemini (API)", ollama: "Ollama (lokal)",
};
const CUSTOM_HINT: Partial<Record<Agent, string>> = {
  openrouter: "z. B. anthropic/claude-sonnet-5.5", ollama: "z. B. qwen3", gemini: "z. B. gemini-2.5-pro", openai: "z. B. gpt-5",
};

/** Eintrag in der Liste: `id` ist der Modellwert ("" = Standard des Anbieters) */
export interface PickerEntry { id: string; label: string; note: string; group: string; speed?: number; depth?: number; custom?: boolean }

/** Was die Liste zeigt: Standard, Vorschläge, ein eigener Wert und bei der Suche «… verwenden» */
export function pickerEntries(agent: Agent, value: string, query: string): PickerEntry[] {
  const fallback = defaultModel(agent);
  const needsModel = isApi(agent) && !fallback;
  const group = PROVIDER[agent];
  const list: PickerEntry[] = [];
  if (!needsModel) list.push({ id: "", label: "Standard", note: fallback || "Das Modell, das das CLI von sich aus nimmt", group });
  for (const o of OPTIONS[agent]) list.push({ id: o.value, label: o.label, note: o.note, group, speed: o.speed, depth: o.depth });
  if (value && !list.some((e) => e.id === value)) list.push({ id: value, label: value, note: t("Eigener Modellname"), group: t("Eigenes Modell"), custom: true });
  const q = query.trim().toLowerCase();
  const hits = q ? list.filter((e) => `${e.label} ${e.id} ${e.note}`.toLowerCase().includes(q)) : list;
  const typed = query.trim();
  if (typed && !list.some((e) => e.id.toLowerCase() === typed.toLowerCase() || e.label.toLowerCase() === typed.toLowerCase())) {
    hits.push({ id: typed, label: t("«{name}» verwenden", { name: typed }), note: t("Eigener Modellname"), group: t("Eigenes Modell"), custom: true });
  }
  return hits;
}

type Phase = "closed" | "open" | "closing";
const PANEL_W = 300;
const LIST_MAX = 320;
const EDGE = 8;
const METER = 5;
// Federn als CSS linear() (Öffnen mit leichtem Nachschwingen, Schliessen fast ohne); Rückfall auf eine Kurve
const supportsLinear = typeof CSS !== "undefined" && CSS.supports?.("animation-timing-function", "linear(0, 1)");
const SPRING_OPEN = supportsLinear
  ? "linear(0, 0.009, 0.035 2.1%, 0.141 4.4%, 0.723 12.9%, 0.938 16.7%, 1.017 19.4%, 1.067, 1.099 24.3%, 1.108 26%, 1.103, 1.085 30.6%, 1.006 38.7%, 0.991 42.3%, 0.986 45.3%, 0.991 51.6%, 1.001 61.4%, 1)"
  : "cubic-bezier(.2, 1.2, .3, 1)";
const SPRING_CLOSE = supportsLinear
  ? "linear(0, 0.012, 0.047 2.6%, 0.19 5.6%, 0.698 14.1%, 0.886 18.4%, 0.962 21.8%, 1.004 25.6%, 1.02 29.6%, 1.016 35%, 1 46.2%, 0.998 58.6%, 1)"
  : "cubic-bezier(.25, 1, .5, 1)";
const OPEN_MS = 420;
const CLOSE_MS = 340;

const reducedMotion = () => document.documentElement.dataset.motion === "reduziert" || matchMedia("(prefers-reduced-motion: reduce)").matches;

function Meter({ label, value }: { label: string; value: number }) {
  return (
    <span className="mp-meter">
      <span>{label}</span>
      <span className="mp-meter-bars" role="img" aria-label={t("{n} von {max}", { n: value, max: METER })}>
        {Array.from({ length: METER }, (_, i) => <i key={i} className={i < value ? "on" : ""} style={{ transitionDelay: `${i * 30}ms` }} />)}
      </span>
    </span>
  );
}

export function ModelPicker({ agent, value, onChange, effort, onEffort }: { agent: Agent; value: string; onChange: (v: string) => void; /** Denkstärke (EffortSlider), nur Claude Code und Codex */ effort?: string; onEffort?: (v: string) => void }) {
  const uid = useId();
  const listId = `${uid}-list`;
  const [phase, setPhase] = useState<Phase>("closed");
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [foldTo, setFoldTo] = useState<string | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const triggerIconRef = useRef<HTMLSpanElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const highlightRef = useRef<HTMLDivElement>(null);
  const placeRef = useRef({ x: 0, y: 0 });
  const running = useRef<Animation[]>([]);

  const entries = useMemo(() => pickerEntries(agent, value, query), [agent, value, query]);
  const current = entries[active];
  const fallback = defaultModel(agent);
  const needsModel = isApi(agent) && !fallback;
  const selectedLabel = OPTIONS[agent].find((o) => o.value === value)?.label ?? (value || (needsModel ? t("Modell wählen") : t("Standard")));
  const open = phase === "open";

  const show = () => {
    if (phase !== "closed") return;
    setQuery("");
    const all = pickerEntries(agent, value, "");
    setActive(Math.max(0, all.findIndex((e) => e.id === value)));
    setPhase("open");
  };
  const close = (to: string | null, refocus: boolean) => {
    if (phase !== "open") return;
    setFoldTo(to);
    setPhase(reducedMotion() ? "closed" : "closing");
    if (refocus) triggerRef.current?.focus({ preventScroll: true });
  };
  const choose = (e: PickerEntry) => {
    if (e.id !== value) onChange(e.id);
    close(e.id, true);
  };

  // Öffnen und Schliessen: Panel an fester Stelle, ein pillenförmiges Fenster (clip-path) wächst daraus bzw. faltet sich zurück
  useLayoutEffect(() => {
    const trigger = triggerRef.current, pillIcon = triggerIconRef.current, surface = surfaceRef.current;
    const content = contentRef.current, list = listRef.current;
    if (phase === "closed" || !trigger || !pillIcon || !surface || !content || !list) return;
    const t = trigger.getBoundingClientRect();
    const height = content.offsetHeight;
    const radius = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--radius-lg")) || 10;
    // Position des Panels, bei der die Zeile mit Symbol und Mitte genau auf der Pille liegt
    const alignTo = (row: Element | null) => {
      const icon = row?.querySelector(".mp-icon");
      if (!row || !icon) return null;
      const box = content.getBoundingClientRect(), r = row.getBoundingClientRect(), ic = icon.getBoundingClientRect();
      return { x: pillIcon.getBoundingClientRect().left - (ic.left - box.left), y: t.top + t.height / 2 - (r.top + r.height / 2 - box.top) };
    };
    const pillWindow = (at: { x: number; y: number }) => {
      const top = t.top - at.y, left = t.left - at.x;
      return `inset(${top}px ${PANEL_W - left - t.width}px ${height - top - t.height}px ${left}px round ${t.height / 2}px)`;
    };
    const full = `inset(0px 0px 0px 0px round ${radius}px)`;
    for (const a of running.current) a.cancel();
    running.current = [];
    const reduced = reducedMotion();

    if (phase === "open") {
      // Erst an die Pille legen (noch ohne Verschiebung messen), dann in den Bildschirm klemmen
      content.style.left = "0px"; content.style.top = "0px";
      const row = list.querySelector('[aria-selected="true"]');
      if (row && list.scrollHeight > list.clientHeight) list.scrollTop = (row as HTMLElement).offsetTop - list.clientHeight / 2;
      const aligned = alignTo(row) ?? { x: t.left, y: t.bottom + 6 };
      const place = {
        x: Math.max(EDGE, Math.min(aligned.x, innerWidth - EDGE - PANEL_W)),
        y: Math.max(EDGE, Math.min(aligned.y, innerHeight - EDGE - height)),
      };
      placeRef.current = place;
      content.style.left = `${place.x}px`; content.style.top = `${place.y}px`;
      const panel = { left: `${place.x}px`, top: `${place.y}px`, width: `${PANEL_W}px`, height: `${height}px`, borderRadius: `${radius}px` };
      inputRef.current?.focus({ preventScroll: true });
      if (reduced) {
        content.style.clipPath = full;
        Object.assign(surface.style, panel, { opacity: "1" });
        return;
      }
      content.style.clipPath = full;
      Object.assign(surface.style, panel, { opacity: "1" });
      const pill = { left: `${t.left}px`, top: `${t.top}px`, width: `${t.width}px`, height: `${t.height}px`, borderRadius: `${t.height / 2}px` };
      running.current = [
        content.animate([{ clipPath: pillWindow(place) }, { clipPath: full }], { duration: OPEN_MS, easing: SPRING_OPEN }),
        surface.animate([pill, panel], { duration: OPEN_MS, easing: SPRING_OPEN }),
        surface.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120 }),
      ];
      return;
    }

    // Schliessen: die gewählte Zeile fährt zurück auf die Pille, der Rest wird weggeschnitten
    const from = placeRef.current;
    const row = foldTo !== null ? list.querySelector(`[data-id="${CSS.escape(foldTo)}"]`) : null;
    const rr = row?.getBoundingClientRect(), lr = list.getBoundingClientRect();
    const visible = rr && rr.top >= lr.top - 1 && rr.bottom <= lr.bottom + 1;
    const to = (visible ? alignTo(row) : null) ?? from;
    const end = { left: `${t.left}px`, top: `${t.top}px`, width: `${t.width}px`, height: `${t.height}px`, borderRadius: `${t.height / 2}px` };
    const anims = [
      content.animate([{ left: `${from.x}px`, top: `${from.y}px`, clipPath: `inset(0px 0px 0px 0px round ${radius}px)` }, { left: `${to.x}px`, top: `${to.y}px`, clipPath: pillWindow(to) }], { duration: CLOSE_MS, easing: SPRING_CLOSE, fill: "forwards" }),
      content.animate([{ opacity: 1 }, { opacity: visible ? 1 : 0 }], { duration: 120, fill: "forwards" }),
      surface.animate([{ left: `${from.x}px`, top: `${from.y}px`, width: `${PANEL_W}px`, height: `${height}px`, borderRadius: `${radius}px` }, end], { duration: CLOSE_MS, easing: SPRING_CLOSE, fill: "forwards" }),
      surface.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, delay: 100, fill: "forwards" }),
    ];
    running.current = anims;
    Promise.all(anims.map((a) => a.finished)).then(() => { if (running.current === anims) setPhase("closed"); }, () => {});
  }, [phase, foldTo]);

  useEffect(() => () => { for (const a of running.current) a.cancel(); }, []);

  // Die Suche ändert die Höhe: die Fläche dahinter wächst mit
  useEffect(() => {
    const content = contentRef.current, surface = surfaceRef.current;
    if (!open || !content || !surface) return;
    const ro = new ResizeObserver(() => { surface.style.height = `${content.offsetHeight}px`; });
    ro.observe(content);
    return () => ro.disconnect();
  }, [open]);

  // Klick daneben oder Fenstergrösse ändert sich: schliessen
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!contentRef.current?.contains(t) && !triggerRef.current?.contains(t)) close(value, false);
    };
    const resize = () => close(value, false);
    document.addEventListener("pointerdown", outside);
    addEventListener("resize", resize);
    return () => { document.removeEventListener("pointerdown", outside); removeEventListener("resize", resize); };
  });

  // Markierung gleitet zur aktiven Zeile und bleibt im sichtbaren Bereich
  useLayoutEffect(() => {
    const hl = highlightRef.current, list = listRef.current;
    const row = list?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    if (!hl) return;
    if (!row || phase === "closing") { hl.style.opacity = "0"; return; }
    hl.style.transform = `translateY(${row.offsetTop}px)`;
    hl.style.height = `${row.offsetHeight}px`;
    hl.style.opacity = "1";
    if (list && open) {
      if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop - 6;
      else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight + 6;
    }
  }, [active, entries, phase, open]);

  const onPanelKey = (e: React.KeyboardEvent) => {
    // Der Regler für die Denkstärke behält seine Pfeiltasten
    if ((e.target as HTMLElement).tagName === "INPUT" && (e.target as HTMLInputElement).type === "range") { if (e.key === "Escape") { e.preventDefault(); close(value, true); } return; }
    const n = entries.length;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (n) setActive((a) => (a + (e.key === "ArrowDown" ? 1 : -1) + n) % n); }
    else if (e.key === "Home" || e.key === "End") { e.preventDefault(); setActive(e.key === "Home" ? 0 : Math.max(0, n - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); if (current) choose(current); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(value, true); }
    else if (e.key === "Tab") close(value, false);
  };

  // Gruppen in der Reihenfolge der Liste
  const groups: { name: string; items: { e: PickerEntry; i: number }[] }[] = [];
  entries.forEach((e, i) => {
    const last = groups[groups.length - 1];
    if (last?.name === e.group) last.items.push({ e, i }); else groups.push({ name: e.group, items: [{ e, i }] });
  });
  const detail = current && !current.custom ? current : null;

  return (
    <div className="model-picker">
      <button ref={triggerRef} type="button" className={`mp-trigger${phase !== "closed" ? " hidden" : ""}`}
        aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listId : undefined} aria-label={`Modell: ${selectedLabel}`}
        title={`${PROVIDER[agent]}: ${selectedLabel}`}
        onClick={() => (open ? close(value, true) : show())}
        onKeyDown={(e) => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); show(); } }}>
        <span ref={triggerIconRef} className="mp-icon"><ProviderMark agent={agent} size={18} /></span>
        <span key={selectedLabel} className="mp-name">{selectedLabel}</span>
        <ChevronsUpDown size={13} className="mp-chevron" aria-hidden="true" />
      </button>

      {phase !== "closed" && createPortal(
        <>
          <div ref={surfaceRef} className="mp-surface" aria-hidden="true" />
          <div ref={contentRef} className={`mp-panel${phase === "closing" ? " closing" : ""}`} style={{ width: PANEL_W }} onKeyDown={onPanelKey}>
            <div className="mp-search">
              <Search size={13} aria-hidden="true" />
              <input ref={inputRef} value={query} placeholder={CUSTOM_HINT[agent] ?? t("Modell suchen oder Namen eintippen")}
                role="combobox" aria-expanded={open} aria-controls={listId} aria-label={t("Modell suchen")}
                aria-activedescendant={current ? `${uid}-o${active}` : undefined}
                onChange={(e) => { setQuery(e.target.value); setActive(0); }} />
            </div>
            <div ref={listRef} id={listId} role="listbox" aria-label="Modelle" className="mp-list" style={{ maxHeight: LIST_MAX }}>
              <div ref={highlightRef} className="mp-highlight" aria-hidden="true" />
              {groups.map((g) => (
                <div key={g.name} role="group" aria-label={g.name}>
                  <div className="mp-group">{g.name}</div>
                  {g.items.map(({ e, i }) => {
                    const selected = e.id === value && !e.custom || (e.custom && e.id === value && e.label === value);
                    return (
                      <div key={`${e.id}-${i}`} id={`${uid}-o${i}`} role="option" aria-selected={selected} data-id={e.id} data-index={i}
                        className={`mp-row${i === active || e.id === foldTo ? " on" : ""}`}
                        onPointerMove={() => setActive(i)} onMouseDown={(ev) => ev.preventDefault()} onClick={() => choose(e)}>
                        <span className="mp-icon"><ProviderMark agent={agent} size={18} /></span>
                        <span className="mp-row-name">{e.label}</span>
                        {selected && <Check size={14} className="mp-check" aria-hidden="true" />}
                      </div>
                    );
                  })}
                </div>
              ))}
              {entries.length === 0 && <div className="mp-empty">{t("Kein Modell passt")}</div>}
            </div>
            {onEffort && (agent === "claude" || agent === "codex") && (
              <div className="mp-effort"><EffortSlider value={effort ?? ""} onChange={onEffort} codex={agent === "codex"} /></div>
            )}
            {current && (
              <div className="mp-detail">
                <span key={current.id} className="mp-detail-text">{current.note}</span>
                {detail && (detail.speed !== undefined || detail.depth !== undefined) && (
                  <span className="mp-meters">
                    {detail.speed !== undefined && <Meter label="Tempo" value={detail.speed} />}
                    {detail.depth !== undefined && <Meter label="Tiefe" value={detail.depth} />}
                  </span>
                )}
              </div>
            )}
          </div>
        </>, document.body)}
    </div>
  );
}
