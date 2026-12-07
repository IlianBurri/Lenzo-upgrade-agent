// Die echte 3D-Welt aus Lenzo Desktop (desktop/src/world) mit Beispiel-Agenten. Ein kleiner Ablauf zeigt, was in der App aus den
// Chats kommt: Aufträge werden überbracht, es wird gearbeitet, Ergebnisse kommen zurück, jemand fragt nach.
// Diese Datei lädt World.tsx erst, wenn der Abschnitt ins Bild kommt.
import { useEffect, useMemo, useRef, useState } from "react";
import { LOOKS } from "../../../desktop/src/world/looks";
import type { Errand, Visit, WorldPerson, WorldProject } from "../../../desktop/src/world/model";
import { WorldScene, personKey, townKey, type Talk } from "../../../desktop/src/world/scene";
import type { Copy } from "./copy";

const person = (id: string, name: string, color: string, title: string, o: Partial<WorldPerson> = {}): WorldPerson => ({ id, name, color, title, manager: false, open: true, status: "bereit", ...o });
const SHOP = [person("noah", "Noah", "#e0a65a", "Manager", { manager: true }), person("mila", "Mila", "#7cc9cc", "Backend"), person("tom", "Tom", "#a99af0", "Tests"), person("finn", "Finn", "#e58ac0", "Frontend", { status: "arbeitet" }), person("rita", "Rita", "#8fd08a", "Research", { status: "arbeitet" })];
const OTHERS = [
  { id: "app", root: "/demo/app", name: "app", people: [person("noah", "Noah", "#e0a65a", "Manager", { manager: true }), person("kim", "Kim", "#e57a6a", "Backend", { status: "arbeitet" }), person("lou", "Lou", "#c9b06a", "Design", { status: "arbeitet" })] },
  { id: "docs", root: "/demo/docs", name: "docs", people: [person("noah", "Noah", "#e0a65a", "Manager", { manager: true }), person("ida", "Ida", "#7fb1f0", "Docs", { status: "schreibt" })] },
];
/** Ablauf in Sekunden: Besuch und wer danach arbeitet. Nach dem letzten Schritt beginnt er von vorne. */
const STEPS: { at: number; visit?: Errand; status?: Record<string, WorldPerson["status"]>; ask?: boolean }[] = [
  { at: 1, status: { noah: "denkt" } },
  { at: 4, status: { noah: "bereit", mila: "arbeitet" }, visit: { who: "noah", to: "mila", kind: "auftrag" } },
  { at: 17, status: { mila: "bereit", noah: "denkt" }, visit: { who: "mila", to: "noah", kind: "ergebnis" } },
  { at: 26, status: { noah: "bereit", tom: "arbeitet" }, visit: { who: "noah", to: "tom", kind: "auftrag" } },
  { at: 37, status: { tom: "bereit" }, ask: true },
];
const LOOP = 52;
let visitId = 1;

export default function WorldStage({ c, night, onReady, onFail }: { c: Copy; night: boolean; onReady: () => void; onFail: () => void }) {
  const t = c.world;
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<WorldScene | null>(null);
  const [look, setLook] = useState(LOOKS[0]);
  const [near, setNear] = useState<string | null>(null);
  const [talks, setTalks] = useState<Talk[]>([]);
  const [status, setStatus] = useState<Record<string, WorldPerson["status"]>>({});
  const [visits, setVisits] = useState<Visit[]>([]);
  const [ask, setAsk] = useState(false);
  const [round, setRound] = useState(0);
  const [running, setRunning] = useState(false);
  // Zählt die Szenen: React baut im Entwicklungsmodus zweimal auf, Schilder und Startposition gehören zur neuesten
  const [built, setBuilt] = useState(0);
  const still = useMemo(() => matchMedia("(prefers-reduced-motion: reduce)").matches, []);

  useEffect(() => {
    const el = box.current, cv = canvas.current;
    if (!el || !cv) return;
    let s: WorldScene;
    try { s = new WorldScene(cv, LOOKS[0], night, still, { onNear: setNear, onHover: () => {}, onTalk: setTalks, onLost: onFail, onPerson: () => {} }, true); }
    catch { onFail(); return; }
    scene.current = s;
    // Grösse zuerst: sonst richtet die Szene die Kamera später nochmals auf die ganze Karte
    s.resize(el.clientWidth, el.clientHeight);
    setBuilt((n) => n + 1);
    const size = new ResizeObserver(() => s.resize(el.clientWidth, el.clientHeight));
    size.observe(el);
    // Nur zeichnen, solange die Welt im Bild und der Tab vorne ist
    let seen = false;
    const run = () => { const on = seen && !document.hidden; s.setRunning(on, still); setRunning(on); };
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; run(); }, { rootMargin: "80px" });
    io.observe(el);
    document.addEventListener("visibilitychange", run);
    return () => { size.disconnect(); io.disconnect(); document.removeEventListener("visibilitychange", run); s.dispose(); scene.current = null; };
  }, []);

  const projects = useMemo<WorldProject[]>(() => [
    { id: "shop", root: "/demo/shop", name: "shop", people: SHOP.map((p) => ({ ...p, status: status[p.id] ?? p.status })), asks: ask ? [{ id: "a", agentId: "tom", kind: "frage", text: t.ask }] : [], visits },
    ...OTHERS.map((p) => ({ ...p, asks: [], visits: [] })),
  ], [status, visits, ask]);
  const placed = useRef<WorldScene | null>(null);
  useEffect(() => {
    const s = scene.current;
    if (!s) return;
    s.setProjects(projects);
    if (placed.current === s) return;
    placed.current = s;
    s.fly("shop", true);
    requestAnimationFrame(() => requestAnimationFrame(onReady));
  }, [projects, built]);
  useEffect(() => { scene.current?.setLook(look, night); }, [look, night, built]);

  // Der Ablauf steht still, wenn die Welt nicht zu sehen ist oder der Nutzer keine Bewegung will
  useEffect(() => {
    if (!running || still) return;
    const timers = STEPS.map((x) => setTimeout(() => {
      if (x.status) setStatus((old) => ({ ...old, ...x.status }));
      if (x.visit) setVisits([{ ...x.visit, id: visitId++, at: Date.now() }]);
      if (x.ask) setAsk(true);
    }, x.at * 1000));
    timers.push(setTimeout(() => { setAsk(false); setStatus({}); setRound((n) => n + 1); }, LOOP * 1000));
    return () => timers.forEach(clearTimeout);
  }, [running, round, still]);
  const answer = () => { setAsk(false); setStatus((old) => ({ ...old, tom: "arbeitet" })); };

  const refs = useMemo(() => new Map<string, (el: HTMLElement | null) => void>(), [built]);
  const at = (key: string) => { let f = refs.get(key); if (!f) { f = (el) => scene.current?.register(key, el); refs.set(key, f); } return f; };
  const town = projects.find((p) => p.id === near);
  const busy = (p: WorldPerson) => ["denkt", "schreibt", "arbeitet"].includes(p.status);
  return (
    <div className="lz-world__stage" ref={box}>
      <canvas ref={canvas} role="img" aria-label={t.alt} />
      <div className="lz-world__labels" key={built}>
        {projects.filter((p) => p.id !== near).map((p) => (
          <div key={p.id} className="lz-pin" ref={at(townKey(p.id))}>
            <button type="button" className="lz-town" onClick={() => scene.current?.fly(p.id)}><b>{p.name}</b><span>{t.working(p.people.filter(busy).length)}</span></button>
          </div>
        ))}
        {town?.people.map((p) => {
          const key = personKey(town.id, p.id), talk = talks.find((x) => x.key === key), to = talk && town.people.find((x) => x.id === talk.to);
          const asks = town.asks.some((a) => a.agentId === p.id);
          return (
            <div key={`${town.id}:${p.id}`} className={`lz-pin${asks ? " is-top" : ""}`} ref={at(key)}>
              {talk && to ? <p className="lz-bubble">{talk.kind === "auftrag" ? t.task(to.name) : t.result(to.name)}</p>
                : asks && <div className="lz-bubble lz-bubble--ask"><p>{t.ask}</p><div><button type="button" onClick={answer}>{t.yes}</button><button type="button" onClick={answer}>{t.no}</button></div></div>}
              <span className={`lz-person${busy(p) ? " is-busy" : ""}`}><i aria-hidden="true" />{p.name}</span>
            </div>
          );
        })}
      </div>
      <div className="lz-world__bar">
        <button type="button" onClick={() => scene.current?.fly(near ? null : "shop")}>{near ? t.map : t.back}</button>
        <div role="group" aria-label={t.looks}>
          {LOOKS.map((l) => <button key={l.id} type="button" aria-pressed={l === look} onClick={() => setLook(l)}>{t.look[l.id as keyof typeof t.look]}</button>)}
        </div>
      </div>
    </div>
  );
}
