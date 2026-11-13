// Die Sektionen der Startseite unter Hero und Film. Ruhige Fläche, die Farbe gehört den echten Ergebnissen.
import { useEffect, useRef, useState } from "react";
import { getLang, t } from "../i18n";
import { FocusMark, Icons, Wordmark } from "./art";
import { TOOL_LOGOS } from "./tools";
import { PixelArc } from "./PixelArc";
import { PreviewLink } from "./PreviewLink";

const SIGN_IN = "/app";
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Zählt beim Hineinscrollen hoch, einmalig */
function Count({ to, decimals = 0, prefix = "" }: { to: number; decimals?: number; prefix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [value, setValue] = useState(to);
  useEffect(() => {
    if (reducedMotion()) return;
    setValue(0);
    let frame = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const start = performance.now();
      const tick = (now: number) => {
        const p = Math.min((now - start) / 720, 1);
        setValue(to * (1 - Math.pow(1 - p, 4)));
        if (p < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    });
    if (ref.current) io.observe(ref.current);
    return () => { io.disconnect(); cancelAnimationFrame(frame); };
  }, [to]);
  return <span ref={ref} className="lz-num">{prefix}{value.toFixed(decimals)}</span>;
}

// ------------------------------------------------------------------ Beispiele

const EXAMPLES = [
  { id: "cafe", title: "Café Sonne", kind: "Café", url: "cafe-sonne-seewil.vercel.app" },
  { id: "salon", title: "Salon Fünf", kind: "Coiffeur", url: "salon-fuenf-seewil.vercel.app" },
  { id: "atelier", title: "Atelier Hochlicht", kind: "Fotografie", url: "atelier-hochlicht.vercel.app" },
  { id: "verein", title: "Turnverein Seewil", kind: "Verein", url: "turnverein-seewil.vercel.app" },
];

export function Gallery() {
  const rail = useRef<HTMLDivElement>(null);
  // Mit der Maus ziehen; am Handy übernimmt das natürliche Wischen
  const drag = useRef<{ x: number; left: number } | null>(null);
  return (
    <section className="lz-lit lz-gallery" id="beispiele" aria-labelledby="lz-gallery">
      <div className="lp-wrap lz-head" data-reveal>
        <h2 id="lz-gallery">{t("So kann deine Website aussehen")}</h2>
        <p>{t("Vier Beispiele, jedes mit eigener Handschrift. Betriebe und Bilder sind erfunden.")}</p>
      </div>
      <div
        className="lz-gallery__rail" ref={rail} tabIndex={0} role="group" aria-label={t("Beispiele")}
        onPointerDown={(e) => { if (e.pointerType === "mouse" && rail.current) drag.current = { x: e.clientX, left: rail.current.scrollLeft }; }}
        onPointerMove={(e) => { if (drag.current && rail.current) rail.current.scrollLeft = drag.current.left - (e.clientX - drag.current.x); }}
        onPointerUp={() => { drag.current = null; }} onPointerLeave={() => { drag.current = null; }}
      >
        {EXAMPLES.map((x) => (
          <figure key={x.id} className="lz-example" data-reveal>
            <div className="lz-example__desk">
              <div className="lz-example__bar"><span>{x.url}</span></div>
              <img src={`/examples/${x.id}-desktop.webp`} alt={t("Website {name} auf dem Computer", { name: x.title })} width={1280} height={800} loading="lazy" draggable={false} />
            </div>
            <div className="lz-example__phone">
              <img src={`/examples/${x.id}-phone.webp`} alt={t("Website {name} auf dem Handy", { name: x.title })} width={390} height={800} loading="lazy" draggable={false} />
            </div>
            <figcaption><FocusMark /><PreviewLink href={`https://${x.url}`} image={`/examples/${x.id}-desktop.webp`}><strong>{x.title}</strong></PreviewLink><span>{t(x.kind)}</span><span className="lz-demo">{t("Demo")}</span></figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ So läuft es

const STEPS = [
  ["Sag, was du willst", "Ein Satz im Chat. Du musst nichts einrichten und nichts programmieren."],
  ["Lenzo baut und prüft", "Du schaust live zu. Am Ende testet Lenzo die Seite selbst im Browser."],
  ["Du schaust dir die Vorschau an", "Auf Computer und Handy. Was nicht passt, sagst du im Chat."],
  ["Mit einem Klick online", "Lenzo hält die Seite danach aktuell und meldet sich, wenn etwas nicht stimmt."],
] as const;

export function HowItWorks() {
  const section = useRef<HTMLElement>(null);
  const [active, setActive] = useState(-1);
  useEffect(() => {
    const el = section.current;
    if (!el) return;
    if (reducedMotion()) { el.style.setProperty("--beam", "1"); setActive(STEPS.length - 1); return; }
    let frame = 0;
    const update = () => {
      frame = 0;
      const r = el.getBoundingClientRect();
      const p = Math.max(0, Math.min(1, (innerHeight * .78 - r.top) / (r.height * .9)));
      el.style.setProperty("--beam", p.toFixed(3));
      setActive(p === 0 ? -1 : Math.min(STEPS.length - 1, Math.floor(p * STEPS.length)));
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    addEventListener("scroll", onScroll, { passive: true });
    return () => { removeEventListener("scroll", onScroll); cancelAnimationFrame(frame); };
  }, []);
  return (
    <section className="lp-wrap lz-section lz-how" id="ablauf" ref={section} aria-labelledby="lz-how">
      <div className="lz-head" data-reveal><h2 id="lz-how">{t("Vom Wunsch zur Seite")}</h2></div>
      <div className="lz-how__track">
        <span className="lz-how__line" aria-hidden="true"><i /></span>
        <ol className="lz-how__steps">
          {STEPS.map(([title, text], i) => (
            <li key={title} className={i <= active ? "is-on" : ""}>
              <span className="lz-how__dot" aria-hidden="true" />
              <h3>{t(title)}</h3>
              <p>{t(text)}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ Was Lenzo dir abnimmt

export function Takes() {
  return (
    <section className="lp-wrap lz-section" id="funktionen" aria-labelledby="lz-takes">
      <div className="lz-head" data-reveal><h2 id="lz-takes">{t("Was Lenzo dir abnimmt")}</h2></div>
      <div className="lz-takes">
        <article className="lz-take lz-take--large" data-reveal>
          <div><h3>{t("Hosting und Adresse")}</h3><p>{t("Deine Seite läuft, ohne dass du einen Server anfassen musst.")}</p></div>
          <div className="lz-url"><FocusMark /><code>cafe-sonne-seewil.vercel.app</code><span>{t("ist online")}</span></div>
        </article>
        <article className="lz-take" data-reveal>
          <div className="lz-devices" aria-hidden="true"><i /><i /></div>
          <h3>{t("Mobil automatisch")}</h3><p>{t("Jede Seite passt aufs Handy.")}</p>
        </article>
        <article className="lz-take" data-reveal>
          <div className="lz-update" aria-hidden="true"><code>15.0.1</code><span>→</span><code>15.0.2</code></div>
          <h3>{t("Bleibt aktuell")}</h3><p>{t("Lenzo schaut jede Woche nach Updates und prüft sie.")}</p>
        </article>
        <article className="lz-take lz-take--large" data-reveal>
          <div><h3>{t("Kosten pro Lauf")}</h3><p>{t("Du siehst vor und nach jeder Nachricht, was sie kostet.")}</p></div>
          <div className="lz-cost"><Count to={0.42} decimals={2} prefix="$" /><small>{t("höchstens {max} pro Nachricht, in US-Dollar wie beim KI-Anbieter", { max: "$2.00" })}</small></div>
        </article>
        <article className="lz-take" data-reveal>
          <div className="lz-chat" aria-hidden="true"><span>{t("Mach den Titel grösser")}</span><span className="is-reply">{t("Erledigt")}</span></div>
          <h3>{t("Änderungen per Chat")}</h3><p>{t("Sag es so, wie du es einer Person sagen würdest.")}</p>
        </article>
        <article className="lz-take" data-reveal>
          <div className="lz-control" aria-hidden="true"><span>{t("Veröffentlichen")}</span><span>{t("Zurück")}</span></div>
          <h3>{t("Du behältst die Kontrolle")}</h3><p>{t("Nichts Neues geht ohne dich online, und jede Version lässt sich wiederherstellen.")}</p>
        </article>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ Für Entwickler

const DEMO_LOG = [
  ["muted", "Release Notes three 0.170.0 → 0.171.0 geholt"],
  ["", "Branch upgrade/three-0.171.0 erstellt"],
  ["", "Install und Checks: 1 von 2 rot"],
  ["muted", "Agent – Runde 1 von 3"],
  ["green", "npm test bestanden"],
  ["green", "node scripts/smoke.mjs bestanden"],
  ["", "Pull Request #3 geöffnet"],
] as const;

function RunCard() {
  const [step, setStep] = useState<number>(DEMO_LOG.length);
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (reducedMotion() || !card.current) return;
    let timer = 0;
    const io = new IntersectionObserver(([e]) => {
      clearInterval(timer);
      if (e.isIntersecting) timer = window.setInterval(() => setStep((s) => (s >= DEMO_LOG.length + 3 ? 1 : s + 1)), 1000);
    });
    io.observe(card.current);
    return () => { io.disconnect(); clearInterval(timer); };
  }, []);
  const done = step >= DEMO_LOG.length;
  return (
    <div className="lz-run" ref={card} aria-label={t("Beispiel eines Laufs")} role="img">
      <div className="lz-run__head">
        <code>three 0.170.0 → 0.171.0</code>
        <span className={`lz-status ${done ? "is-green" : "is-running"}`}>{done ? t("Grün") : t("Läuft")}</span>
      </div>
      <ul className="lz-run__log">
        {DEMO_LOG.slice(0, Math.min(step, DEMO_LOG.length)).map(([tone, line]) => <li key={line} className={tone}>{t(line)}</li>)}
      </ul>
      <div className="lz-run__diff"><span>src/scene.ts</span><b className="add">+<Count to={42} /></b><b className="del">−<Count to={17} /></b></div>
    </div>
  );
}

export function Developers() {
  return (
    <section className="lz-dev" id="entwickler" aria-labelledby="lz-dev">
      <PixelArc />
      <div className="lp-wrap lz-dev__grid">
        <div data-reveal>
          <span className="lz-eyebrow">{t("Für Entwickler")}</span>
          <h2 id="lz-dev">{t("Dein Repo, dein Agent, dein Merge")}</h2>
          <p>{t("Library-Upgrades, Fehler beheben, Tests schreiben: Lenzo arbeitet auf einem eigenen Branch, lässt deine Checks laufen, bessert nach und öffnet einen Pull Request.")}</p>
          <div className="lz-agents">{["Claude Code", "Codex", "OpenCode", t("Dein eigener")].map((a) => <code key={a}>{a}</code>)}</div>
          <p className="lz-dev__promise"><strong>0</strong> {t("Merges ohne dein OK")}</p>
        </div>
        <div data-reveal><RunCard /></div>
      </div>
      <ul className="lp-wrap lz-tools" aria-label={t("Werkzeuge")}>
        {TOOL_LOGOS.map((tool) => (
          <li key={tool.name}>
            {tool.path && <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={tool.path} /></svg>}
            {tool.name}
          </li>
        ))}
      </ul>
    </section>
  );
}

// ------------------------------------------------------------------ Transparenz

export function Transparency() {
  return (
    <section className="lp-wrap lz-section lz-truth" id="transparenz" aria-labelledby="lz-truth">
      <h2 id="lz-truth" className="visually-hidden">{t("Preise und Transparenz")}</h2>
      <p data-reveal>
        {t("In der Testphase kostet Lenzo")} <strong>0 CHF</strong>, {t("bessert")} <strong>{t("bis zu")} 3×</strong> {t("nach und schreibt in deinen Repos")} <strong>{t("nie")}</strong> {t("direkt auf main.")}
      </p>
    </section>
  );
}

// ------------------------------------------------------------------ Fragen

const FAQ = [
  ["Muss ich programmieren können?", "Nein. Du beschreibst im Chat, was du willst, und schaust dir das Ergebnis an. Code musst du nie anfassen, kannst aber im Dev-Modus alles sehen."],
  ["Was kostet Lenzo?", "In der Testphase ist Lenzo gratis. Später gibt es Pläne mit mehr KI-Credits, den Preis siehst du vorher. Die Läufe brauchen deinen eigenen Zugang zu einem KI-Modell. Das Budget pro Lauf legst du selbst fest."],
  ["Wer kann Lenzo gerade nutzen?", "Lenzo ist im Moment nur auf Einladung offen. Wenn du dich anmeldest, kommst du samt deinem Auftrag auf die Warteliste."],
  ["Gehört mir die Website?", "Ja. Der Code liegt in deinem eigenen GitHub-Konto. Du kannst ihn jederzeit mitnehmen."],
  ["Was passiert nach dem Veröffentlichen?", "Lenzo schaut jede Woche nach Updates. Kleine gehen nach bestandenen Prüfungen automatisch live, das kannst du pro Projekt abschalten. Grössere gibst du selbst frei."],
  ["Ändert Lenzo meinen main-Branch?", "Bei Repos, die du verbindest, nie direkt. Jeder Lauf arbeitet auf einem eigenen Branch und endet als Pull Request. Gemergt wird nur von dir."],
  ["Was passiert, wenn mein Repo keine Checks hat?", "Dann kann Lenzo nicht prüfen, ob alles noch funktioniert. Der Pull Request kommt als Entwurf und ist als «ungeprüft» markiert."],
  ["Wo läuft der Agent?", "In den GitHub Actions deines Repos. Lenzo richtet dafür einen kleinen Workflow per Pull Request ein, den du selbst mergst."],
];

export function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section className="lp-wrap lz-section lz-faq" id="fragen" aria-labelledby="lz-faq">
      <div data-reveal>
        <h2 id="lz-faq">{t("Fragen und Antworten")}</h2>
        <p>{t("Noch etwas offen?")} <a href="mailto:lenzoupgrade.ai@gmail.com">{t("Schreib uns")}</a></p>
      </div>
      <ul data-reveal>
        {FAQ.map(([q, a], i) => (
          <li key={q} className={open === i ? "is-open" : ""}>
            <h3>
              <button aria-expanded={open === i} aria-controls={`lz-faq-${i}`} onClick={() => setOpen(open === i ? null : i)}>
                {t(q)}<Icons.plus width={18} height={18} aria-hidden="true" />
              </button>
            </h3>
            <div id={`lz-faq-${i}`} className="lz-faq__body" aria-hidden={open !== i}><div><p>{t(a)}</p></div></div>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ------------------------------------------------------------------ Fusszeile

export function Footer() {
  const cols: [string, [string, string][]][] = [
    ["Bauen", [["Builder", "#live"], ["Beispiele", "#beispiele"], ["So läuft es", "#ablauf"], ["Dashboard", SIGN_IN]]],
    ["Entwickeln", [["Repo-Agent", "#entwickler"], ["Fragen", "#fragen"]]],
    ["Lenzo", [["Preise", "#transparenz"], ["Warteliste", "#warteliste"]]],
    ["Rechtliches & Kontakt", [["Datenschutz", "/datenschutz"], ["Nutzungsbedingungen", "/nutzungsbedingungen"], ["Impressum", "/impressum"], ["Kontakt", "mailto:lenzoupgrade.ai@gmail.com"]]],
  ];
  const en = getLang() === "en";
  return (
    <footer className="lz-foot">
      <div className="lp-wrap">
        <div className="lz-foot__cols">
          <div className="lz-foot__brand"><Wordmark /><p>{t("Ein Satz genügt")}</p></div>
          {cols.map(([title, links]) => (
            <nav key={title} aria-label={t(title)}>
              <h2>{t(title)}</h2>
              <ul>{links.map(([label, href]) => <li key={label}><a href={href}>{t(label)}</a></li>)}</ul>
            </nav>
          ))}
        </div>
        <div className="lz-foot__base">
          <span>© {new Date().getFullYear()} Lenzo</span>
          {/* Sprache wechseln: / ist Deutsch, /en Englisch */}
          <a href={en ? "/" : "/en"} hrefLang={en ? "de" : "en"}><Icons.globe width={16} height={16} /> {en ? "Deutsch" : "English"}</a>
        </div>
      </div>
      <div className="lz-foot__mark" aria-hidden="true" />
    </footer>
  );
}
