// «So baust du mit Lenzo»: beim Scrollen läuft ein kurzer Film. Rechts steht ein nachgebautes Builder-Fenster
// still (sticky), links laufen vier Schritte. Pro Schritt fährt die Kamera an die richtige Stelle, der Prompt
// wird getippt, ein Mauszeiger bewegt sich und klickt. Die App ist fest 1000 × 620 px gross und wird skaliert,
// so stimmen Kamera und Zeiger auf jeder Bildschirmgrösse. Bei reduzierter Bewegung: Bilder ohne Film.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { t } from "../i18n";

const STEPS = [
  { title: "Beschreib, was du willst", text: "Ein Satz reicht, so wie du es einer Person sagen würdest." },
  { title: "Lenzo baut und prüft", text: "Du siehst jeden Schritt. Schreib ruhig weiter, neue Wünsche kommen danach dran." },
  { title: "Schau dir die Vorschau an", text: "Auf dem Computer, Tablet oder Handy. Gefällt dir etwas nicht, sag es im Chat." },
  { title: "Mit einem Klick online", text: "Veröffentlichen, fertig. Lenzo hält die Seite danach aktuell." },
];

const APP_W = 1000, APP_H = 620;
/** Wohin die Kamera pro Szene schaut (Ziel-Element) und wie nah */
const SHOTS: { target: string; zoom: number }[] = [
  { target: "input", zoom: 1.7 },
  { target: "chat", zoom: 1.45 },
  { target: "app", zoom: 1 },
  { target: "publish", zoom: 1.8 },
];
const PROGRESS = ["Bereitet alles vor", "Installiert die Bausteine der Website", "Schreibt Code (Runde 1)", "Prüft, ob die Website fehlerfrei baut"];

// Dauer jeder Szene in Millisekunden: so lange läuft der Fortschrittsbalken, dann kommt die nächste Szene
const DURATION = [7000, 7000, 8000, 6000];

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function useReduced() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => setReduced(matchMedia("(prefers-reduced-motion: reduce)").matches), []);
  return reduced;
}

/** Die Beispiel-Website: ein Café, wie eine echte, professionelle Seite gebaut (feste Breite, wird skaliert) */
function CafeSite({ phone }: { phone: boolean }) {
  return (
    <div className={`cafe ${phone ? "cafe--phone" : ""}`}>
      <header className="cafe__nav">
        <b className="cafe__logo">Café Sonne</b>
        {!phone && <nav><span>{t("Karte")}</span><span>{t("Über uns")}</span><span>{t("Öffnungszeiten")}</span></nav>}
        <span className="cafe__btn cafe__btn--small">{t("Tisch reservieren")}</span>
      </header>
      <section className="cafe__hero">
        <div className="cafe__copy">
          <em>{t("Seit 2009 in Luzern")}</em>
          <h3>{t("Guter Kaffee. Hausgemachter Kuchen. Ein Platz an der Sonne.")}</h3>
          <p>{t("Frisch gerösteter Kaffee aus der Region, jeden Morgen frisches Gebäck und eine Terrasse am See.")}</p>
          <div className="cafe__ctas"><span className="cafe__btn">{t("Karte ansehen")}</span><span className="cafe__btn cafe__btn--ghost">{t("So findest du uns")}</span></div>
        </div>
        <div className="cafe__art" aria-hidden="true">
          <svg viewBox="0 0 200 160"><ellipse cx="100" cy="138" rx="74" ry="10" fill="#c9773a" opacity=".25" />
            <path d="M48 62h96v38a36 36 0 0 1-36 36H84a36 36 0 0 1-36-36z" fill="#fffaf2" />
            <path d="M144 72h10a16 16 0 0 1 0 32h-12" fill="none" stroke="#fffaf2" strokeWidth="8" />
            <ellipse cx="96" cy="64" rx="48" ry="8" fill="#6b3d1f" />
            <path d="M80 44c-6-8 6-12 0-22M98 40c-6-8 6-12 0-22M116 44c-6-8 6-12 0-22" fill="none" stroke="#fffaf2" strokeWidth="4" strokeLinecap="round" opacity=".8" /></svg>
        </div>
      </section>
      <section className="cafe__cards">
        {[["Kaffee", "Espresso, Cappuccino und Filterkaffee aus eigener Röstung."], ["Kuchen", "Jeden Tag frisch: Rüebli, Schoggi und Saisonfrüchte."], ["Frühstück", "Ab 7 Uhr, bis 11 Uhr, am Wochenende den ganzen Tag."]]
          .map(([title, text]) => <div key={title} className="cafe__card"><b>{t(title)}</b><p>{t(text)}</p></div>)}
      </section>
      <section className="cafe__info">
        <div className="cafe__hours"><b>{t("Öffnungszeiten")}</b>
          <dl><dt>{t("Montag bis Freitag")}</dt><dd>7–18 Uhr</dd><dt>{t("Samstag")}</dt><dd>8–17 Uhr</dd><dt>{t("Sonntag")}</dt><dd>9–16 Uhr</dd></dl></div>
        <div className="cafe__map" aria-hidden="true"><span className="cafe__pin">●</span><em>Seestrasse 12, Luzern</em></div>
      </section>
      <footer className="cafe__foot">© Café Sonne · {t("Mit Liebe gemacht")}</footer>
    </div>
  );
}

export function Walkthrough() {
  const reduced = useReduced();
  const [scene, setScene] = useState(0);
  const [typed, setTyped] = useState(0);
  const [sent, setSent] = useState(false);
  const [done, setDone] = useState(0);
  const [phone, setPhone] = useState(false);
  const [published, setPublished] = useState(false);
  const [cursor, setCursor] = useState({ x: 520, y: 420, click: 0 });
  const [view, setView] = useState({ w: 600, h: 372 });
  const steps = useRef<(HTMLLIElement | null)[]>([]);
  const stage = useRef<HTMLDivElement>(null);
  const app = useRef<HTMLDivElement>(null);
  const prompt = t("Mach mir eine Website für mein Café mit Öffnungszeiten und Karte");
  const root = useRef<HTMLElement>(null);
  const [offscreen, setOffscreen] = useState(false);
  const [hovering, setHovering] = useState(false);
  const next = () => setScene((s) => (s + 1) % STEPS.length);

  // Der Film sichtbar machen: nur wenn er auf dem Bildschirm ist, läuft er weiter
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setOffscreen(!e.isIntersecting), { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Grösse des sichtbaren Ausschnitts, für die Kamera
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const measure = () => setView((v) => (v.w === el.clientWidth && v.h === el.clientHeight ? v : { w: el.clientWidth, h: el.clientHeight }));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    addEventListener("scroll", measure, { passive: true });
    return () => { ro.disconnect(); removeEventListener("scroll", measure); };
  }, []);

  /** Mitte eines Elements in App-Koordinaten (ohne Kamera) */
  const center = (name: string) => {
    const root = app.current, el = root?.querySelector<HTMLElement>(`[data-cam="${name}"]`);
    if (!root || !el) return { x: APP_W / 2, y: APP_H / 2, w: APP_W, h: APP_H };
    let x = 0, y = 0;
    for (let n: HTMLElement | null = el; n && n !== root; n = n.offsetParent as HTMLElement | null) { x += n.offsetLeft; y += n.offsetTop; }
    return { x: x + el.offsetWidth / 2, y: y + el.offsetHeight / 2, w: el.offsetWidth, h: el.offsetHeight };
  };

  // Ablauf pro Szene: tippen, Zeiger bewegen, klicken. Ein Szenenwechsel bricht den laufenden Ablauf ab.
  useEffect(() => {
    let alive = true;
    const move = async (name: string, ms = 900) => { const c = center(name); if (alive) setCursor((p) => ({ ...p, x: c.x, y: c.y })); await wait(ms); };
    const click = async () => { if (!alive) return; setCursor((p) => ({ ...p, click: p.click + 1 })); await wait(260); };
    const run = async () => {
      if (reduced) { setTyped(prompt.length); setSent(scene >= 1); setDone(scene >= 2 ? PROGRESS.length : scene === 1 ? 2 : 0); setPhone(false); setPublished(scene === 3); return; }
      if (scene === 0) {
        setSent(false); setDone(0); setPhone(false); setPublished(false); setTyped(0);
        await move("input", 700);
        for (let i = 1; alive && i <= prompt.length; i++) { setTyped(i); await wait(28 + Math.random() * 40); }
        await move("send", 700); await click();
        if (alive) setSent(true);
      } else if (scene === 1) {
        setTyped(prompt.length); setSent(true); setPhone(false); setPublished(false); setDone(0);
        await move("chat", 600);
        for (let i = 1; alive && i <= PROGRESS.length; i++) { await wait(700); setDone(i); }
      } else if (scene === 2) {
        setTyped(prompt.length); setSent(true); setDone(PROGRESS.length); setPublished(false); setPhone(false);
        await wait(900); await move("phone"); await click();
        if (alive) setPhone(true);
        await wait(1800); await move("desktop"); await click();
        if (alive) setPhone(false);
      } else {
        setTyped(prompt.length); setSent(true); setDone(PROGRESS.length); setPhone(false); setPublished(false);
        await move("publish", 1000); await click();
        if (alive) setPublished(true);
      }
    };
    void run();
    return () => { alive = false; };
  }, [scene, reduced]);

  // Kamera: Ziel in die Mitte, aber nie über den Rand der App hinaus (keine leeren Flächen)
  const base = view.w / APP_W;
  const shot = SHOTS[scene], c = center(shot.target);
  const s = base * (reduced ? 1 : shot.zoom);
  const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
  const tx = clamp(view.w / 2 - s * c.x, view.w - s * APP_W, 0);
  const ty = clamp(view.h / 2 - s * c.y, view.h - s * APP_H, 0);

  return (
    <section ref={root} className={`lp-wrap lz-section lp-walk ${offscreen || hovering ? "is-paused" : ""}`} id="live" aria-labelledby="lp-walk">
      <div className="lz-head" data-reveal><h2 id="lp-walk">{t("Schau zu, wie deine Seite entsteht")}</h2></div>
      <div className="lp-walk__grid">
        <ol className="lp-walk__steps" onMouseEnter={() => setHovering(true)} onMouseLeave={() => setHovering(false)}>
          {STEPS.map((st, i) => (
            <li key={st.title} data-step={i} ref={(el) => { steps.current[i] = el; }} className={scene === i ? "is-active" : scene > i ? "is-done" : ""} onClick={() => setScene(i)}>
              <span className="lp-walk__n" aria-hidden="true">{i + 1}</span>
              <h3>{t(st.title)}</h3>
              <p>{t(st.text)}</p>
              <div className="lp-walk__track" aria-hidden="true">
                <span
                  key={scene === i ? `on-${scene}` : `off-${i}`}
                  className={`lp-walk__fill ${scene === i ? "is-active" : ""}`}
                  style={scene === i ? { animationDuration: `${DURATION[i]}ms` } : undefined}
                  onAnimationEnd={scene === i ? next : undefined}
                />
              </div>
            </li>
          ))}
        </ol>
        <div className="lp-walk__sticky" aria-hidden="true">
          <div className="lp-window lp-walk__window">
            <div className="lp-window__bar"><i style={{ background: "#ff5f57" }} /><i style={{ background: "#febc2e" }} /><i style={{ background: "#28c840" }} /><span>{t("Beispiel · Lenzo Builder")}</span></div>
            <div className="lp-walk__stage" ref={stage}>
              <div className="lp-walk__app" ref={app} data-cam="app" style={{ transform: `translate(${tx}px, ${ty}px) scale(${s})` }}>
                <div className="lp-walk__chat" data-cam="chat">
                  <div className="lp-walk__head"><b>cafe-sonne</b><span>{t("KI-Kosten: {cost}", { cost: "$0.42" })}</span></div>
                  <div className="lp-walk__log">
                    {sent && <div className="lp-walk__bubble lp-walk__bubble--me">{prompt}</div>}
                    {sent && (
                      <div className="lp-walk__bubble lp-walk__bubble--agent">
                        {done < PROGRESS.length
                          ? <b><i className="lp-walk__spin" />{t(PROGRESS[Math.min(done, PROGRESS.length - 1)])}</b>
                          : <b>{t("Fertig. Startseite mit Angebot, Öffnungszeiten und Karte.")}</b>}
                        {PROGRESS.slice(0, done).map((p) => <span key={p}>✓ {t(p)}</span>)}
                      </div>
                    )}
                  </div>
                  <div className="lp-walk__input" data-cam="input">
                    <span>{sent ? "" : prompt.slice(0, typed)}{!sent && <i className="lp-walk__caret" />}</span>
                    <span className="lp-walk__send" data-cam="send">↑</span>
                  </div>
                </div>
                <div className="lp-walk__preview">
                  <div className="lp-walk__toolbar">
                    <span className={`lp-walk__seg ${!phone ? "is-on" : ""}`} data-cam="desktop">{t("Desktop")}</span>
                    <span className={`lp-walk__seg ${phone ? "is-on" : ""}`} data-cam="phone">{t("Handy")}</span>
                    <span className={`lp-walk__publish ${published ? "is-done" : ""}`} data-cam="publish">{published ? `✓ ${t("Veröffentlicht")}` : t("Veröffentlichen")}</span>
                  </div>
                  <div className={`lp-walk__frame ${phone ? "is-phone" : ""} ${done >= PROGRESS.length ? "is-ready" : ""}`}>
                    <div className="lp-walk__scale"><CafeSite phone={phone} /></div>
                  </div>
                  <div className={`lp-walk__live ${published ? "is-on" : ""}`}>✓ cafe-sonne.vercel.app {t("ist online")}</div>
                </div>
                {!reduced && (
                  <div className="lp-walk__cursor" style={{ left: cursor.x, top: cursor.y }}>
                    <svg width="22" height="22" viewBox="0 0 24 24"><path d="M4 2l16 9-7 2-3 7z" fill="#16171d" stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" /></svg>
                    <i key={cursor.click} className={cursor.click ? "lp-walk__ripple" : ""} />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
