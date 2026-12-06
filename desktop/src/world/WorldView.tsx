// Ansicht «Welt» in der Übersicht: jedes offene Projekt ist eine Insel, jeder Agent eine Figur mit Beruf. Die Szene zeichnet
// scene.ts; hier sitzen Schilder, Namen und Sprechblasen als normales HTML, damit sie lesbar und mit der Tastatur bedienbar sind.
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUp, CircleHelp, ExternalLink, Map as MapIcon, MessageSquare, ShieldAlert } from "lucide-react";
import { STATUS_LABEL } from "../Chat";
import { LOOKS, loadLook, saveLook } from "./looks";
import { placeOf, type WorldAsk, type WorldProject } from "./model";
import { WorldScene, personKey, townKey, type Talk } from "./scene";

const isStill = () => document.documentElement.dataset.motion === "reduziert" || matchMedia("(prefers-reduced-motion: reduce)").matches;
const BUSY = ["denkt", "schreibt", "arbeitet"];

export default function WorldView({ projects, night, visible, onOpen, onOpenAgent, onAnswer, onCards }: {
  projects: WorldProject[];
  night: boolean;
  visible: boolean;
  onOpen: (project: string) => void;
  onOpenAgent: (project: string, agentId: string) => void;
  /** Frage beantworten (ID aus dem Posteingang) */
  onAnswer: (askId: string, text: string) => void;
  /** Zurück zu den Karten, wenn 3D nicht geht */
  onCards: () => void;
}) {
  const [look, setLook] = useState(() => loadLook());
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<WorldScene | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [near, setNear] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [talks, setTalks] = useState<Talk[]>([]);
  const openAgent = useRef(onOpenAgent);
  openAgent.current = onOpenAgent;

  useEffect(() => {
    const el = box.current, cv = canvas.current;
    if (!el || !cv) return;
    let s: WorldScene;
    try { s = new WorldScene(cv, look, night, isStill(), { onNear: setNear, onHover: setHover, onTalk: setTalks, onLost: () => setFailed(true), onPerson: (t, p) => openAgent.current(t, p) }); }
    catch (e) { console.warn("Welt:", e); setFailed(true); return; }
    scene.current = s;
    setReady(true);
    const ro = new ResizeObserver(() => s.resize(el.clientWidth, el.clientHeight));
    ro.observe(el);
    return () => { ro.disconnect(); s.dispose(); scene.current = null; setReady(false); };
  }, []);
  useEffect(() => { scene.current?.setProjects(projects); }, [projects, ready]);
  useEffect(() => { scene.current?.setLook(look, night); }, [look, night, ready]);
  useEffect(() => {
    const update = () => scene.current?.setRunning(visible && !document.hidden, isStill());
    update();
    document.addEventListener("visibilitychange", update);
    const mq = matchMedia("(prefers-reduced-motion: reduce)"), mo = new MutationObserver(update);
    mq.addEventListener("change", update); mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
    return () => { document.removeEventListener("visibilitychange", update); mq.removeEventListener("change", update); mo.disconnect(); };
  }, [visible, ready]);

  // Feste ref-Funktionen pro Schild, sonst meldet React sie bei jedem Zeichnen ab und wieder an
  const refs = useMemo(() => new Map<string, (el: HTMLElement | null) => void>(), [ready]);
  const at = (key: string) => { let f = refs.get(key); if (!f) { f = (el) => scene.current?.register(key, el); refs.set(key, f); } return f; };

  if (failed) return (
    <div className="world-fail">
      <p><b>Die 3D-Welt lässt sich hier nicht zeigen.</b> Die Grafik dieses Geräts unterstützt sie nicht oder hat den Dienst eingestellt.</p>
      <button className="primary-btn" onClick={onCards}>Karten zeigen</button>
    </div>
  );
  const town = projects.find((p) => p.id === near);
  return (
    <div className="world" ref={box}>
      <canvas ref={canvas} aria-label="3D-Karte der Projekte. Alle Orte und Agenten gibt es auch als Knöpfe." role="img" />
      <div className="world-labels">
        {ready && projects.filter((p) => p.id !== near).map((p) => {
          const busy = p.people.filter((x) => BUSY.includes(x.status)).length;
          return (
            <div key={p.id} className="world-pin" ref={at(townKey(p.id))}>
              <button className={`world-town${hover === townKey(p.id) ? " hover" : ""}${p.asks.length ? " asks" : ""}`} onClick={() => scene.current?.fly(p.id)} title="Hinfliegen">
                <b>{p.name}</b>
                <span>{p.asks.length ? `${p.asks.length} ${p.asks.length === 1 ? "Frage" : "Fragen"} an dich` : busy ? `${busy} ${busy === 1 ? "arbeitet" : "arbeiten"}` : "Ruhig"}</span>
              </button>
            </div>
          );
        })}
        {ready && town?.people.map((p) => {
          const key = personKey(town.id, p.id), ask = town.asks.find((a) => a.agentId === p.id), talk = talks.find((t) => t.key === key);
          const to = talk && town.people.find((x) => x.id === talk.to);
          return (
            <div key={p.id} className={`world-pin${ask ? " top" : ""}`} ref={at(key)}>
              {talk && to ? <div className="world-talk">{talk.kind === "auftrag" ? <>{to.name}, ich habe einen Auftrag für dich.</> : <>{to.name}, hier ist mein Ergebnis.</>}</div>
                : ask && <AskBubble key={ask.id} ask={ask} onAnswer={(text) => onAnswer(ask.id, text)} onChat={() => onOpenAgent(town.id, p.id)} />}
              <button className={`world-name st-${p.status}${hover === key ? " hover" : ""}`} onClick={() => onOpenAgent(town.id, p.id)} title={`${p.name}${p.title ? `, ${p.title}` : ""}: Chat öffnen`}>
                <i aria-hidden="true" />{p.name}<span>{look.places[placeOf(p)]} · {p.open ? STATUS_LABEL[p.status] : "Im Team"}</span>
              </button>
            </div>
          );
        })}
      </div>
      <div className="world-bar">
        {town && projects.length > 1 && <button onClick={() => scene.current?.fly(null)}><MapIcon size={14} aria-hidden="true" />Ganze Karte</button>}
        {town && <button onClick={() => onOpen(town.id)}><ExternalLink size={14} aria-hidden="true" />{town.name} öffnen</button>}
      </div>
      <div className="world-looks" role="group" aria-label="Aussehen der Welt">
        {LOOKS.map((l) => <button key={l.id} className={l === look ? "on" : ""} aria-pressed={l === look} onClick={() => { setLook(l); saveLook(l); }}>{l.label}</button>)}
      </div>
      <p className="world-hint">Ziehen dreht, Mausrad zoomt. Klick auf {town ? "eine Figur öffnet ihren Chat" : "eine Insel fliegt hin"}.</p>
    </div>
  );
}

function AskBubble({ ask, onAnswer, onChat }: { ask: WorldAsk; onAnswer: (text: string) => void; onChat: () => void }) {
  const [text, setText] = useState("");
  const Icon = ask.kind === "frage" ? CircleHelp : ShieldAlert;
  return (
    <form className="world-ask" onSubmit={(e) => { e.preventDefault(); if (text.trim()) onAnswer(text.trim()); }}>
      <p><Icon size={14} aria-hidden="true" /><span>{ask.text}</span></p>
      {ask.kind === "frage" ? (
        <div>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Deine Antwort" aria-label="Deine Antwort" />
          <button type="submit" className="send" disabled={!text.trim()} title="Antworten" aria-label="Antworten"><ArrowUp size={14} aria-hidden="true" /></button>
          <button type="button" onClick={onChat} title="Im Chat öffnen" aria-label="Im Chat öffnen"><MessageSquare size={14} aria-hidden="true" /></button>
        </div>
      ) : <div><button type="button" className="wide" onClick={onChat}><MessageSquare size={14} aria-hidden="true" />Im Chat entscheiden</button></div>}
    </form>
  );
}
