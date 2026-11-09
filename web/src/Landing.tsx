// Startseite: Auftrag ins Feld schreiben, absenden, anmelden, starten.
// Alle Farben und Masse stehen als Variablen oben in landing.css.
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { MAX_TASK_CHARS, saveDraft } from "./draft";
import { Icons, ThemeButton, Wordmark } from "./landing/art";
import { Lens } from "./landing/Lens";
import { Waitlist } from "./landing/Waitlist";
import { Walkthrough } from "./landing/Walkthrough";
import { useLocalTheme } from "./theme";
import { TOOL_LOGOS } from "./landing/tools";
import { getLang, t } from "./i18n";
import "./landing.css";

const EXAMPLES = [
  "…eine Website für mein Café in Luzern",
  "…ein Portfolio für meine Fotos",
  "…eine Seite für unseren Turnverein",
];
const CHIPS = [
  ["Café", "Eine Website für mein Café in Luzern mit Speisekarte und Öffnungszeiten"],
  ["Fotografin", "Ein Portfolio für meine Fotos mit Galerie und Kontaktformular"],
  ["Verein", "Eine Seite für unseren Turnverein mit Terminen und Anmeldung"],
] as const;

const SIGN_IN = "/app";
// Clerk nur laden, wenn jemand angemeldet ist: dann Profilbild mit Menü statt «Kostenlos starten»
const LandingAccount = lazy(() => import("./cloud").then((m) => ({ default: m.LandingAccount })));
const LandingAuthProbe = lazy(() => import("./cloud").then((m) => ({ default: m.LandingAuthProbe })));

/** Clerk setzt __client_uat auf dieser Domain: 0 = abgemeldet, sonst Zeitpunkt der Anmeldung */
const signedIn = () => { try { return /(?:^|;\s*)__client_uat(?:_[\w-]+)?=[1-9]\d*/.test(document.cookie); } catch { return false; } };
/** Spuren einer Anmeldung, die das Cookie noch nicht zeigt. Wer nie angemeldet war, lädt Clerk auf der Startseite gar nicht. */
const maybeSignedIn = () => { try { return /(?:^|;\s*)__(?:clerk_db_jwt|client_uat|session)/.test(document.cookie) || /__clerk/.test(location.search + location.hash); } catch { return false; } };

function useReducedMotion() {
  const query = "(prefers-reduced-motion: reduce)";
  const [reduced, setReduced] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setReduced(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return reduced;
}

/** Blendet [data-reveal]-Elemente beim Hineinscrollen ein, einmalig */
function useReveal() {
  useEffect(() => {
    const items = document.querySelectorAll<HTMLElement>(".lp [data-reveal]");
    if (!("IntersectionObserver" in window)) { items.forEach((el) => el.classList.add("is-in")); return; }
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); }
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.12 });
    items.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
}

/** Platzhalter, der sich selbst tippt und wieder löscht */
function useTypewriter(active: boolean, reduced: boolean) {
  const [shown, setShown] = useState("");
  useEffect(() => {
    if (!active) return;
    if (reduced) {
      let i = 0;
      setShown(t(EXAMPLES[0]));
      const timer = setInterval(() => setShown(t(EXAMPLES[++i % EXAMPLES.length])), 4000);
      return () => clearInterval(timer);
    }
    let example = 0, pos = 0, deleting = false, timer = 0;
    const tick = () => {
      const full = t(EXAMPLES[example]);
      pos += deleting ? -1 : 1;
      setShown(full.slice(0, pos));
      let wait = deleting ? 18 : 38 + Math.random() * 40;
      if (!deleting && pos === full.length) { deleting = true; wait = 1800; }
      else if (deleting && pos === 0) { deleting = false; example = (example + 1) % EXAMPLES.length; wait = 400; }
      timer = window.setTimeout(tick, wait);
    };
    timer = window.setTimeout(tick, 600);
    return () => clearTimeout(timer);
  }, [active, reduced]);
  return shown;
}

// ------------------------------------------------------------------ Kopfzeile

const NAV = [
  ["Builder", "#live"],
  ["Für Entwickler", "#entwickler"],
  ["Beispiele", "#beispiele"],
  ["Preise", "#transparenz"],
  ["FAQ", "#fragen"],
] as const;

/** Primär-CTA zieht ein paar Pixel zur Maus. Schreibt direkt in den Style, damit React nicht bei jeder Bewegung rendert. */
function useMagnet<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce), (pointer: coarse)").matches) return;
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const clamp = (v: number) => Math.max(-6, Math.min(6, v));
      el.style.translate = `${clamp((e.clientX - r.left - r.width / 2) * .18)}px ${clamp((e.clientY - r.top - r.height / 2) * .28)}px`;
    };
    const leave = () => { el.style.translate = ""; };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerleave", leave); };
  }, []);
  return ref;
}

function TopBar({ onStart, theme }: { onStart: () => void; theme: ReturnType<typeof useLocalTheme> }) {
  const [isIn, setIn] = useState(signedIn);
  const account = t(isIn ? "Zum Dashboard" : "Einloggen");
  const cta = useMagnet<HTMLButtonElement>();
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const onScroll = () => setCompact(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const markSignedIn = useCallback(() => setIn(true), []);
  const [menu, setMenu] = useState(false);
  const bar = useRef<HTMLElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !bar.current?.contains(e.target as Node)) setMenu(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, []);

  const go = () => setMenu(false);

  return (
    <header className={`lp-bar ${compact ? "is-compact" : ""}`} ref={bar}>
      <div className="lp-wrap lp-bar__inner">
        <a href="/" className="lp-bar__brand" aria-label={t("Lenzo, Startseite")}><Wordmark /></a>
        <nav className={`lp-nav ${menu ? "is-open" : ""}`} aria-label={t("Hauptnavigation")}>
          <ul>
            {NAV.map(([label, href]) => <li key={label} className="lp-nav__item"><a className="lp-pill" href={href} onClick={go}>{t(label)}</a></li>)}
          </ul>
          <div className="lp-nav__mobile-cta">
            <a className="lp-btn lp-btn--secondary" href={SIGN_IN}>{account}</a>
            {!isIn && maybeSignedIn() && <Suspense fallback={null}><LandingAuthProbe onSignedIn={markSignedIn} /></Suspense>}
            {!isIn && <button className="lp-btn lz-cta" onClick={() => { go(); onStart(); }}>{t("Projekt starten")}</button>}
          </div>
        </nav>
        <div className="lp-bar__actions">
          <ThemeButton resolved={theme.resolved} onToggle={theme.toggle} />
          <a className="lp-bar__signin" href={SIGN_IN}>{account}</a>
          {isIn
            ? <Suspense fallback={<span className="lp-avatar-slot" />}><span className="lp-avatar-slot"><LandingAccount dark={theme.resolved === "dark"} /></span></Suspense>
            : <button ref={cta} className="lp-btn lz-cta" onClick={onStart}>{t("Projekt starten")}</button>}
        </div>
        <ThemeButton resolved={theme.resolved} onToggle={theme.toggle} className="lp-theme lp-theme--mobile" />
        <button className="lp-burger" aria-label={t(menu ? "Menü schliessen" : "Menü öffnen")} aria-expanded={menu} onClick={() => setMenu(!menu)}>
          {menu ? <Icons.close /> : <Icons.menu />}
        </button>
      </div>
    </header>
  );
}

// ------------------------------------------------------------------ Hero

function Hero({ field }: { field: React.RefObject<HTMLTextAreaElement> }) {
  const reduced = useReducedMotion();
  const [text, setText] = useState("");
  const [typing, setTyping] = useState(false);
  const placeholder = useTypewriter(!text, reduced);
  const energy = useRef({ current: 0 }).current;
  const idle = useRef(0);

  // Jeder Tastendruck schiebt Licht in die Linse, Kistl schaut kurz auf
  const write = (value: string) => {
    setText(value);
    energy.current = 1;
    setTyping(true);
    clearTimeout(idle.current);
    idle.current = window.setTimeout(() => setTyping(false), 700);
  };

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const task = text.trim();
    if (!task) { field.current?.focus(); return; }
    saveDraft(task);
    window.location.href = "/app#/auftrag";
  };

  return (
    <section className="lp-hero" aria-labelledby="lp-title">
      <div className="lp-wrap lp-hero__inner">
        <div className="lp-hero__copy">
          <h1 id="lp-title">{t("Sag es. Lenzo bringt es in")} <em>{t("Fokus")}</em>.</h1>
          <p className="lp-hero__sub">{t("Beschreib in einem Satz, was du brauchst. Lenzo baut die Website, prüft sie und zeigt dir die Vorschau.")}</p>
          <form className="lp-prompt" onSubmit={submit}>
            <label htmlFor="auftrag" className="visually-hidden">{t("Was soll Lenzo bauen?")}</label>
            <textarea
              id="auftrag" ref={field} value={text} rows={3} maxLength={MAX_TASK_CHARS}
              placeholder={placeholder}
              onChange={(e) => write(e.target.value)}
              // Enter sendet ab, Umschalt+Enter macht eine neue Zeile
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }}
            />
            <div className="lp-prompt__foot">
              <span>{t("Enter zum Senden")}</span>
              <button type="submit" className="lp-prompt__send lz-cta" aria-label={t("Absenden")} disabled={!text.trim()}>
                <Icons.arrowUp width={20} height={20} strokeWidth={2.2} />
              </button>
            </div>
          </form>
          <div className="lp-hero__chips">
            {CHIPS.map(([label, value]) => <button key={label} type="button" className="lp-chip-btn" onClick={() => { write(t(value)); field.current?.focus(); }}>{t(label)}</button>)}
          </div>
          <p className="lp-hero__hint">{t("Nach dem Absenden meldest du dich an. Lenzo baut, du siehst die Vorschau auf Desktop und Handy.")}</p>
        </div>
        <Lens energy={energy} typing={typing} />
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ Produkt-Vorschau

const DEMO_LOG = [
  ["muted", "Release Notes three 0.170.0 → 0.171.0 geholt"],
  ["", "Branch upgrade/three-0.171.0 erstellt"],
  ["", "Install und Checks: 1 von 2 rot"],
  ["muted", "Agent – Runde 1 von 3"],
  ["green", "npm test bestanden"],
  ["green", "node scripts/smoke.mjs bestanden"],
  ["", "Pull Request #3 geöffnet"],
] as const;

function ProductShot() {
  const reduced = useReducedMotion();
  const [paused, setPaused] = useState(false);
  const [step, setStep] = useState<number>(DEMO_LOG.length);

  useEffect(() => {
    if (reduced || paused) return;
    const t = setInterval(() => setStep((s) => (s >= DEMO_LOG.length + 2 ? 1 : s + 1)), 1100);
    return () => clearInterval(t);
  }, [reduced, paused]);

  const visible = Math.min(step, DEMO_LOG.length);
  const done = visible === DEMO_LOG.length;

  return (
    <div className="lp-shot" aria-label={t("Vorschau der Lenzo-Oberfläche")} role="group">
      <div className="lp-window">
        <div className="lp-window__bar" aria-hidden="true">
          <i style={{ background: "#ff5f57" }} /><i style={{ background: "#febc2e" }} /><i style={{ background: "#28c840" }} />
          <span>{t("Beispiel · Lauf #3 · emberfall")}</span>
        </div>
        <div className="lp-window__body" role="img" aria-label={t("Beispiel: Lenzo aktualisiert three im Repo emberfall, die Checks werden grün und ein Pull Request entsteht.")}>
          <div className="lp-shot__head" aria-hidden="true">
            <div><b>three 0.170.0 → 0.171.0</b><span>emberfall · Claude</span></div>
            <span className={`lp-badge ${done ? "lp-badge--green" : ""}`}>{t(done ? "Grün" : "Läuft")}</span>
          </div>
          <ol className="lp-shot__log" aria-hidden="true">
            {DEMO_LOG.slice(0, visible).map(([tone, line]) => <li key={line} className={tone}>{t(line)}</li>)}
          </ol>
          <div className={`lp-shot__pr ${done ? "is-done" : ""}`} aria-hidden="true">
            <Icons.check width={16} height={16} strokeWidth={2.6} />
            <span><b>{t("Pull Request bereit")}</b><em>{t("+42 −17 · 6 Dateien")}</em></span>
          </div>
          {!reduced && (
            <button className="lp-glassbtn" onClick={() => setPaused(!paused)} aria-label={t(paused ? "Animation abspielen" : "Animation anhalten")}>
              {paused ? <Icons.play width={16} height={16} /> : <Icons.pause width={16} height={16} />}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Werkzeuge

function Proof() {
  return (
    <section className="lp-wrap lp-proof" aria-labelledby="lp-proof" data-reveal>
      <h2 id="lp-proof">{t("Arbeitet mit den Werkzeugen, die du schon hast.")}</h2>
      {/* Endlos-Band: die Liste steht zweimal hintereinander und wandert um eine Länge nach links */}
      <div className="lp-marquee">
        <ul className="lp-marquee__track">
          {[...TOOL_LOGOS, ...TOOL_LOGOS].map((tool, i) => (
            <li key={i} aria-hidden={i >= TOOL_LOGOS.length || undefined}>
              {tool.path
                ? <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={tool.path} /></svg>
                : <Icons.agent width={26} height={26} />}
              <span>{tool.name}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ Ablauf

function Story() {
  const steps: { title: string; text: string; art: ReactNode }[] = [
    { title: "Auftrag schreiben", text: "Ein Satz reicht. Oder Lenzo sucht selbst nach veralteten Paketen.",
      art: <div className="lp-mini lp-mini--prompt"><span>{t("Ersetze moment.js durch date-fns")}</span><i><Icons.arrowUp width={14} height={14} strokeWidth={2.4} /></i></div> },
    { title: "Eigener Branch", text: "Lenzo arbeitet auf relvo/… oder upgrade/…, dein main bleibt unberührt.",
      art: <div className="lp-mini lp-mini--branch"><span className="lp-mini__main">main</span><span className="lp-mini__fork">relvo/date-fns</span></div> },
    { title: "Checks bis grün", text: "Tests und Build laufen vorher und nachher. Bis zu drei Runden Nachbessern.",
      art: <div className="lp-mini lp-mini--checks">{["npm test", "npm run build", "smoke.mjs"].map((c) => <span key={c}><Icons.check width={14} height={14} strokeWidth={2.6} />{c}</span>)}</div> },
    { title: "Pull Request für dich", text: "Mit Report und Diff. Gemergt wird nur von dir.",
      art: <div className="lp-mini lp-mini--pr"><b>{t("Lenzo: Ersetze moment.js")}</b><span>{t("+84 −112 · 9 Dateien")}</span><em>{t("Bereit zum Review")}</em></div> },
  ];
  return (
    <section className="lp-wrap lp-sec" id="ablauf" aria-labelledby="lp-story">
      <div className="lp-sec__head" data-reveal>
        <span className="lp-kicker">{t("So läuft es")}</span>
        <h2 id="lp-story">{t("Vom Auftrag zum Pull Request.")}</h2>
      </div>
      {/* Pipeline: vier Stationen auf einer Linie, auf dem Handy untereinander */}
      <ol className="lp-pipe">
        {steps.map((s, i) => (
          <li key={s.title} data-reveal style={{ transitionDelay: `${i * 80}ms` }}>
            <span className="lp-pipe__n" aria-hidden="true">{i + 1}</span>
            <h3>{t(s.title)}</h3>
            <p>{t(s.text)}</p>
            <div className="lp-pipe__art" aria-hidden="true">{s.art}</div>
          </li>
        ))}
      </ol>
    </section>
  );
}

// ------------------------------------------------------------------ Bento

function Bento() {
  return (
    <section className="lp-wrap lp-sec" id="funktionen" aria-labelledby="lp-bento">
      <h2 id="lp-bento" data-reveal>{t("Für deine Repos gemacht.")}</h2>
      <div className="lp-bento">
        <article className="lp-card lp-card--wide" data-reveal>
          <h3>{t("Library-Upgrades")}</h3>
          <p>{t("Lenzo liest die Release Notes und baut Breaking Changes ein.")}</p>
          <div className="lp-mini lp-mini--upgrade" aria-hidden="true">
            <span className="lp-chip">0.170.0</span><Icons.arrowUp width={16} height={16} style={{ transform: "rotate(90deg)" }} /><span className="lp-chip lp-chip--accent">0.171.0</span>
            <ul><li><b>Breaking</b> {t("WebGLRenderer.outputEncoding entfernt")}</li><li><b>{t("Neu")}</b> outputColorSpace</li></ul>
          </div>
        </article>
        <article className="lp-card" data-reveal>
          <h3>{t("Du entscheidest")}</h3>
          <p>{t("Ohne Checks gibt es nur einen Entwurf.")}</p>
          <div className="lp-mini lp-mini--post" aria-hidden="true">
            <b>{t("Lenzo: Tests für Preise")}</b>
            <span className="lp-badge lp-badge--amber">{t("Wartet auf dein OK")}</span>
          </div>
        </article>
        <article className="lp-card" data-reveal>
          <h3>{t("Release Notes")}</h3>
          <p>{t("Aus npm und GitHub, Version für Version.")}</p>
          <div className="lp-mini lp-mini--sources" aria-hidden="true">
            <span className="lp-mini__stack"><i /><i /><i /></span><b>{t("7 Versionen")}</b><span>{t("gelesen")}</span>
          </div>
        </article>
        <article className="lp-card lp-card--wide" data-reveal>
          <h3>{t("Freie Aufträge")}</h3>
          <p>{t("Fehler beheben, Tests schreiben, aufräumen.")}</p>
          <div className="lp-mini lp-mini--slide" aria-hidden="true">
            <span>{t("Auftrag")}</span><b>{t("Behebe den Login mit Sonderzeichen")}</b><em>{t("Claude · 4 Min")}</em>
          </div>
        </article>
        <article className="lp-card lp-card--full" data-reveal>
          <h3>{t("Alle Läufe im Blick")}</h3>
          <p>{t("Status, Dauer und Kosten pro Lauf.")}</p>
          <table className="lp-mini lp-mini--table" aria-hidden="true">
            <thead><tr><th>Repo</th><th>{t("Paket")}</th><th>Status</th><th>{t("Dauer")}</th></tr></thead>
            <tbody>
              <tr><td>emberfall</td><td>three</td><td><span className="lp-dot lp-dot--green" />{t("Grün")}</td><td>6:12</td></tr>
              <tr><td>shop-api</td><td>zod</td><td><span className="lp-dot lp-dot--unchecked" />{t("Ungeprüft")}</td><td>3:48</td></tr>
              <tr><td>docs</td><td>vite</td><td><span className="lp-dot lp-dot--green" />{t("Grün")}</td><td>2:05</td></tr>
            </tbody>
          </table>
        </article>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ Dunkle Sektion

const TOUR: { icon: (p: React.SVGProps<SVGSVGElement>) => JSX.Element; tab: string; title: string; text: string; art: ReactNode }[] = [
  { icon: Icons.agent, tab: "Dein Agent", title: "Bring your own agent",
    text: "Claude Code, Codex oder ein anderer Coding-Agent, mit deinem eigenen Schlüssel. Du wählst ihn pro Lauf, er bekommt deinen Auftrag, die Fehler der Checks und die Release Notes.",
    art: <ul className="lp-tv lp-tv--agents">{[["Claude Code", true], ["Codex", false], ["Eigener Agent", false]].map(([n, on]) => <li key={String(n)} className={on ? "on" : ""}><i />{t(String(n))}</li>)}</ul> },
  { icon: Icons.actions, tab: "GitHub Actions", title: "Läuft in deinen GitHub Actions",
    text: "Ein kleiner Workflow im Repo führt den Lauf aus. Lenzo schlägt ihn per Pull Request vor, du mergst ihn mit einem Klick. Kein eigener Server.",
    art: <pre className="lp-tv lp-tv--code"><b>.github/workflows/relvo.yml</b>{"\non: workflow_dispatch\njobs:\n  relvo:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: IlianBurri/relvo-action@v1"}</pre> },
  { icon: Icons.key, tab: "Schlüssel", title: "Dein Schlüssel bleibt bei dir",
    text: "Der Zugang zum Agent liegt als Secret in deinem Repo auf GitHub. Lenzo sieht und speichert ihn nicht.",
    art: <div className="lp-tv lp-tv--secret"><span>Repository secret</span><b>ANTHROPIC_API_KEY</b><code>••••••••••••••••</code><em>{t("Nur GitHub kennt den Wert")}</em></div> },
  { icon: Icons.clock, tab: "Zeitpläne", title: "Upgrades nach Zeitplan",
    text: "Lenzo prüft Pakete regelmässig und öffnet Pull Requests, wenn es etwas zu tun gibt.",
    art: <ul className="lp-tv lp-tv--cal">{[["Mo", "06:00", "three, vite"], ["Mo", "06:00", "zod"], ["Mo", "06:00", "keine Updates"]].map(([d, time, w], i) => <li key={i}><b>{t(d)}</b><span>{time}</span><em>{t(w)}</em></li>)}</ul> },
  { icon: Icons.shield, tab: "Sicherheit", title: "Nie direkt auf main",
    text: "Jeder Lauf hat seinen eigenen Branch. Gemergt wird nur, was du selbst freigibst.",
    art: <div className="lp-tv lp-tv--branch"><span className="m">main</span><span className="b">relvo/date-fns</span><em>{t("PR #12 · wartet auf dein Review")}</em></div> },
];
const TOUR_MS = 6000;

function Tour() {
  const reduced = useReducedMotion();
  const [active, setActive] = useState(0);
  const [hold, setHold] = useState(false);

  useEffect(() => {
    if (reduced || hold) return;
    const t = setTimeout(() => setActive((a) => (a + 1) % TOUR.length), TOUR_MS);
    return () => clearTimeout(t);
  }, [active, reduced, hold]);

  const item = TOUR[active];
  return (
    <section className="lp-wrap lp-sec" id="werkzeuge" aria-labelledby="lp-tour">
      <div className="lp-dark" data-reveal onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)} onFocus={() => setHold(true)} onBlur={() => setHold(false)}>
        <h2 id="lp-tour">{t("Dein Repo, dein Agent, deine Regeln.")}</h2>
        <p className="lp-dark__sub">{t("Lenzo verbindet die Teile, die du schon hast, und bleibt dabei gratis.")}</p>
        <div className="lp-tabs" role="tablist" aria-label={t("Themen")}>
          {TOUR.map((tab, i) => (
            <button key={tab.tab} type="button" role="tab" id={`lp-tab-${i}`} aria-selected={i === active} aria-controls="lp-tabpanel"
              className={`lp-tab ${i === active ? "is-active" : ""}`} onClick={() => setActive(i)}>
              <tab.icon width={18} height={18} /><span>{t(tab.tab)}</span>
              {i === active && !reduced && !hold && <i className="lp-tab__bar" style={{ animationDuration: `${TOUR_MS}ms` }} />}
            </button>
          ))}
        </div>
        <div className="lp-panel" role="tabpanel" id="lp-tabpanel" aria-labelledby={`lp-tab-${active}`} key={active}>
          <div className="lp-panel__text">
            <h3>{t(item.title)}</h3>
            <p>{t(item.text)}</p>
          </div>
          <div className="lp-panel__art" aria-hidden="true">{item.art}</div>
        </div>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ Zahlen

function Stats() {
  const stats = [
    ["Kosten für Lenzo in der Testphase", "0 CHF"],
    ["Runden zum Nachbessern", "bis 3"],
    ["Standard-Budget pro Lauf", "2 $"],
    ["Merges ohne dein OK", "0"],
  ];
  return (
    <section className="lp-wrap lp-sec" id="zahlen" aria-labelledby="lp-stats">
      <h2 id="lp-stats" className="visually-hidden">{t("Lenzo in Zahlen")}</h2>
      <dl className="lp-stats">
        {stats.map(([label, value], i) => (
          <div key={label} data-reveal style={{ transitionDelay: `${i * 60}ms` }}><dt>{t(label)}</dt><dd>{t(value)}</dd></div>
        ))}
      </dl>
    </section>
  );
}

// ------------------------------------------------------------------ Fragen

const FAQ = [
  ["Muss ich etwas installieren?", "Nein. Alles läuft im Browser: mit GitHub anmelden, Repo auswählen, Auftrag schreiben. Den kleinen Workflow für dein Repo schlägt Lenzo per Pull Request vor, du mergst ihn mit einem Klick. Ein Terminal brauchst du nicht."],
  ["Was kostet Lenzo?", "In der Testphase ist Lenzo gratis. Später gibt es Pläne mit mehr KI-Credits, den Preis siehst du vorher. Die Läufe brauchen deinen eigenen Zugang zu Claude oder Codex, zum Beispiel einen API-Key von Anthropic oder OpenAI. Das Budget pro Lauf stellst du selbst ein."],
  ["Wer kann Lenzo gerade nutzen?", "Lenzo ist im Moment nur auf Einladung offen. Wenn du dich anmeldest, kommst du samt deinem Auftrag auf die Warteliste."],
  ["Ändert Lenzo meinen main-Branch?", "Nein. Jeder Lauf arbeitet auf einem eigenen Branch und endet als Pull Request. Gemergt wird nur von dir."],
  ["Was passiert, wenn mein Repo keine Checks hat?", "Dann kann Lenzo nicht prüfen, ob alles noch funktioniert. Der Pull Request kommt als Entwurf und ist als «ungeprüft» markiert."],
  ["Wo läuft der Agent?", "In den GitHub Actions deines Repos. Lenzo richtet dafür einen kleinen Workflow per Pull Request ein, den du selbst mergst."],
  ["Was sieht Lenzo von meinem Code?", "Nur die Repos, die du hinzufügst. Deinen Schlüssel für den Agent gibst du einmal bei der Einrichtung ein. Lenzo verschlüsselt ihn direkt für GitHub, legt ihn als Secret in deinem Repo ab und speichert ihn selbst nicht."],
];

function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section className="lp-wrap lp-sec lp-faq" id="fragen" aria-labelledby="lp-faq">
      <div className="lp-faq__head" data-reveal>
        <span className="lp-kicker">FAQ</span>
        <h2 id="lp-faq">{t("Fragen, beantwortet.")}</h2>
        <p>{t("Was du vor dem ersten Lauf wissen willst.")}</p>
      </div>
      <ul data-reveal>
        {FAQ.map(([q, a], i) => (
          <li key={q}>
            <h3>
              <button aria-expanded={open === i} aria-controls={`lp-faq-${i}`} onClick={() => setOpen(open === i ? null : i)}>
                {t(q)}{open === i ? <Icons.minus width={18} height={18} /> : <Icons.plus width={18} height={18} />}
              </button>
            </h3>
            <div id={`lp-faq-${i}`} hidden={open !== i}><p>{t(a)}</p></div>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ------------------------------------------------------------------ Fuss

function Footer() {
  const cols: [string, [string, string?][]][] = [
    ["Produkt", [["Library-Upgrades", "#ablauf"], ["Freie Aufträge", "#funktionen"], ["Zeitpläne", "#werkzeuge"], ["Dashboard", SIGN_IN]]],
    ["Lösungen", [["Für Einzelentwickler", "#fragen"], ["Für kleine Teams", "#werkzeuge"], ["Mit GitHub Actions", "#werkzeuge"]]],
    ["Unternehmen", [["Fragen", "#fragen"], ["Warteliste", "#warteliste"], ["Kontakt", "mailto:lenzoupgrade.ai@gmail.com"]]],
    ["Rechtliches", [["Datenschutz", "/datenschutz"], ["Nutzungsbedingungen", "/nutzungsbedingungen"], ["Impressum", "/impressum"]]],
  ];
  return (
    <footer className="lp-foot">
      <div className="lp-wrap">
        <div className="lp-foot__cols">
          <div className="lp-foot__brand"><Wordmark /><p>{t("Updates, die sich selbst einbauen.")}</p></div>
          {cols.map(([title, links]) => (
            <nav key={title} aria-label={t(title)}>
              <h2>{t(title)}</h2>
              <ul>{links.map(([label, href]) => (
                <li key={label}>{href
                  ? <a href={href} {...(href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})}>{t(label)}</a>
                  : <span>{t(label)}</span>}</li>
              ))}</ul>
            </nav>
          ))}
        </div>
        <div className="lp-foot__base">
          <span>© {new Date().getFullYear()} Lenzo</span>
          <div className="lp-foot__meta">
            {/* Sprache wechseln: / ist Deutsch, /en Englisch */}
            <a className="lp-foot__lang" href={getLang() === "en" ? "/" : "/en"} hrefLang={getLang() === "en" ? "de" : "en"}><Icons.globe width={18} height={18} />{getLang() === "en" ? "Deutsch" : "English"}</a>
          </div>
        </div>
      </div>
    </footer>
  );
}

export function Landing() {
  const field = useRef<HTMLTextAreaElement>(null);
  const theme = useLocalTheme();
  useReveal();

  const start = () => {
    document.getElementById("lp-top")?.scrollIntoView({ behavior: "smooth" });
    field.current?.focus({ preventScroll: true });
  };

  return (
    <div className="lp" id="lp-top">
      <a className="lp-skip" href="#lp-main">{t("Zum Inhalt springen")}</a>
      <TopBar onStart={start} theme={theme} />
      <main id="lp-main" tabIndex={-1}>
        <Hero field={field} />
        <section className="lp-wrap lp-sec"><ProductShot /></section>
        <Proof />
        <Story />
        <Walkthrough />
        <Bento />
        <Tour />
        <Stats />
        <Faq />
        <Waitlist lang={getLang() === "en" ? "en" : "de"} />
      </main>
      <Footer />
    </div>
  );
}
