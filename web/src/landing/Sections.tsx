// Die Sektionen der Startseite unter Hero und Film. Ruhige Fläche, die Farbe gehört den echten Ergebnissen.
import { useEffect, useRef, useState } from "react";
import { getLang, t } from "../i18n";
import { Icons, Wordmark } from "./art";
import { TOOL_LOGOS } from "./tools";
import { PixelArc } from "./PixelArc";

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

// ------------------------------------------------------------------ Was du davon hast

export function Takes() {
  return (
    <section className="lp-wrap lz-section lz-done" id="funktionen" aria-labelledby="lz-done">
      <h2 id="lz-done" data-reveal>{t("Was du davon hast")}</h2>
      <ul>
        {DONE.map(([title, text]) => <li key={title} data-reveal><h3>{t(title)}</h3><p>{t(text)}</p></li>)}
      </ul>
    </section>
  );
}

const DONE = [
  ["Du verstehst, was entsteht", "Jede Entscheidung triffst du selbst und weisst, warum. Dein Agent erklärt danach jeden Schritt."],
  ["Optionen statt Rezept", "Zu Stack, Hosting und Budget zeigt Lenzo zwei, drei Wege mit Vor- und Nachteilen, passend zu deinem Problem."],
  ["Dein Agent, dein Abo", "Claude Code, Codex, Cursor oder ein anderer: Du verbindest den Agent, den du schon hast."],
  ["Bleibt aktuell", "Zeitpläne prüfen jede Woche auf neue Versionen. Lenzo passt den Code an und lässt deine Checks laufen."],
  ["Nichts ohne dein OK", "Jede Änderung an deinem Repo kommt als Pull Request. Gemergt wird nur von dir."],
  ["Kein Lock-in", "Der Bauplan ist eine normale Markdown-Datei. Er gehört dir und funktioniert auch ohne Lenzo."],
] as const;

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
          <span className="lz-eyebrow">{t("Managen")}</span>
          <h2 id="lz-dev">{t("Dein Projekt bleibt in Schuss")}</h2>
          <p>{t("Verbinde deine Repos, auch die, die nach dem Bauplan entstanden sind. Lenzo hebt Libraries samt Breaking Changes an, erledigt freie Aufträge wie Fehler beheben oder Tests schreiben und läuft auf Wunsch jede Woche von selbst. Immer auf einem eigenen Branch, mit deinen Checks, als Pull Request.")}</p>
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
  ["Baut Lenzo mein Projekt?", "Nein, das macht dein eigener Agent. Lenzo hilft dir, vorher die richtigen Entscheidungen zu treffen, und schreibt daraus einen Skill, an den sich dein Agent hält."],
  ["Was heisst Projekte managen?", "Du verbindest ein GitHub-Repo. Lenzo hebt Libraries auf neue Versionen und passt den Code an, erledigt freie Aufträge wie Fehler beheben oder Tests schreiben und startet das auf Wunsch nach Zeitplan. Jeder Lauf endet als Pull Request."],
  ["Welche Agents funktionieren?", "Alle, die SKILL.md oder AGENTS.md lesen: Claude Code, Codex, Cursor und viele mehr. Claude Code und andere mit MCP holen sich den Bauplan auch direkt bei Lenzo."],
  ["Muss ich programmieren können?", "Nein, aber du lernst dabei, wie ein Projekt aufgebaut ist. Du entscheidest Stack, Hosting und Budget selbst, Lenzo erklärt die Optionen in einfachen Worten."],
  ["Was kostet Lenzo?", "In der Testphase ist Lenzo gratis. Planen, Bauen und Läufe nutzen deinen eigenen Agent und dein Abo, zum Beispiel Claude Code oder Codex. Lenzo verkauft keine KI."],
  ["Wer kann Lenzo gerade nutzen?", "Lenzo ist im Moment nur auf Einladung offen. Wenn du dich anmeldest, kommst du auf die Warteliste."],
  ["Was sieht Lenzo von meinem Code?", "Nichts. Lenzo kennt nur deinen Bauplan. Der Schlüssel für die Verbindung erlaubt deinem Agent nur, diesen Bauplan zu lesen, und du kannst ihn jederzeit widerrufen."],
  ["Ändert Lenzo meinen main-Branch?", "Bei Library-Upgrades in Repos, die du verbindest, nie direkt. Jeder Lauf arbeitet auf einem eigenen Branch und endet als Pull Request. Gemergt wird nur von dir."],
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
    ["Lenzo", [["Docs", "/docs"], ["Preise", "#transparenz"], ["Warteliste", "#warteliste"]]],
    ["Rechtliches & Kontakt", [["Datenschutz", "/datenschutz"], ["Nutzungsbedingungen", "/nutzungsbedingungen"], ["Impressum", "/impressum"], ["Kontakt", "mailto:lenzoupgrade.ai@gmail.com"]]],
  ];
  const en = getLang() === "en";
  return (
    <footer className="lz-foot">
      <div className="lp-wrap">
        <div className="lz-foot__cols">
          <div className="lz-foot__brand"><Wordmark /><p>{t("Planen und managen")}</p></div>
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
