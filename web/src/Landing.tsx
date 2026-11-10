// Startseite: Auftrag ins Feld schreiben, absenden, anmelden, starten.
// Alle Farben und Masse stehen als Variablen oben in landing.css.
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { MAX_TASK_CHARS, saveDraft } from "./draft";
import { Icons, Mascot, ThemeButton, Wordmark } from "./landing/art";
import { Lines } from "./landing/Lines";
import { Developers, Faq, Footer, Gallery, Takes, Transparency } from "./landing/Sections";
import { Waitlist } from "./landing/Waitlist";
import { Showcase } from "./landing/Showcase";
import { Film } from "./landing/Film";
import { DotWaves } from "./landing/DotWaves";
import { useLocalTheme } from "./theme";
import { getLang, t } from "./i18n";
import "./landing.css";
import "./landing/sections.css";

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
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setReduced(m.matches);
    on();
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

function TopBar({ onStart, theme }: { onStart: () => void; theme: ReturnType<typeof useLocalTheme> }) {
  // Erst nach dem ersten Rendern prüfen: Das vorgerenderte HTML kennt niemanden
  const [isIn, setIn] = useState(false);
  const [probe, setProbe] = useState(false);
  useEffect(() => { setIn(signedIn()); setProbe(maybeSignedIn()); }, []);
  const account = t(isIn ? "Zum Dashboard" : "Einloggen");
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
            {!isIn && probe && <Suspense fallback={null}><LandingAuthProbe onSignedIn={markSignedIn} /></Suspense>}
            {!isIn && <button className="lp-btn lz-cta" onClick={() => { go(); onStart(); }}>{t("Projekt starten")}</button>}
          </div>
        </nav>
        <div className="lp-bar__actions">
          <ThemeButton resolved={theme.resolved} onToggle={theme.toggle} />
          <a className="lp-bar__signin lz-reveal" href={SIGN_IN}><span className="lz-reveal__badge" aria-hidden="true" /><span className="lz-reveal__label">{account}</span><span className="lz-reveal__icon" aria-hidden="true">→</span></a>
          {isIn
            ? <Suspense fallback={<span className="lp-avatar-slot" />}><span className="lp-avatar-slot"><LandingAccount dark={theme.resolved === "dark"} /></span></Suspense>
            : <button className="lp-btn lz-cta" onClick={onStart}>{t("Projekt starten")}</button>}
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
    const send = field.current?.form?.querySelector(".lp-prompt__send");
    send?.setAttribute("data-loading", "");
    // Zurück-Taste holt die Seite aus dem Speicher, dann darf der Knopf nicht weiterdrehen
    window.addEventListener("pageshow", () => send?.removeAttribute("data-loading"), { once: true });
    window.location.href = "/app#/auftrag";
  };

  return (
    <section className="lp-hero" aria-labelledby="lp-title">
      <Lines />
      <div className="lp-wrap lp-hero__inner">
        <div className="lp-hero__copy">
          <div className="lp-hero__kistl" aria-hidden="true"><Mascot /></div>
          <h1 id="lp-title">{t("Ein Satz genügt. Lenzo baut deine")} <em>{t("Website")}</em></h1>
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
      </div>
    </section>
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
        <Showcase />
        <Film />
        <Takes />
        <Gallery />
        <Developers />
        <Transparency />
        <Faq />
        <section className="lz-cta-band" data-reveal aria-labelledby="lz-cta">
          <DotWaves />
          <h2 id="lz-cta">{t("Sag einfach, was du willst")}</h2>
          <p>{t("Ein Satz genügt. Lenzo baut die Website, prüft sie und zeigt dir die Vorschau.")}</p>
          <button className="lp-btn lz-cta" onClick={start}>{t("Projekt starten")}</button>
        </section>
        <Waitlist lang={getLang() === "en" ? "en" : "de"} />
      </main>
      <Footer />
    </div>
  );
}
