// Startseite: worum es geht, dann Desktop-App holen oder auf die Warteliste.
// Alle Farben und Masse stehen als Variablen oben in landing.css.
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Icons, ThemeButton, Wordmark } from "./landing/art";
import { Developers, Faq, Footer, Takes, Transparency } from "./landing/Sections";
import { Waitlist } from "./landing/Waitlist";
import { HeroPreview } from "./landing/HeroPreview";
import { Story } from "./landing/Story";
import { useLocalTheme } from "./theme";
import { getLang, t } from "./i18n";
import "./landing.css";
import "./landing/sections.css";
import "./landing/story.css";
import "./landing/glass.css";

const SIGN_IN = "/app";
// Clerk nur laden, wenn jemand angemeldet ist: dann Profilbild mit Menü statt «Kostenlos starten»
const LandingAccount = lazy(() => import("./cloud").then((m) => ({ default: m.LandingAccount })));
const LandingAuthProbe = lazy(() => import("./cloud").then((m) => ({ default: m.LandingAuthProbe })));

/** Clerk setzt __client_uat auf dieser Domain: 0 = abgemeldet, sonst Zeitpunkt der Anmeldung */
const signedIn = () => { try { return /(?:^|;\s*)__client_uat(?:_[\w-]+)?=[1-9]\d*/.test(document.cookie); } catch { return false; } };
/** Spuren einer Anmeldung, die das Cookie noch nicht zeigt. Wer nie angemeldet war, lädt Clerk auf der Startseite gar nicht. */
const maybeSignedIn = () => { try { return /(?:^|;\s*)__(?:clerk_db_jwt|client_uat|session)/.test(document.cookie) || /__clerk/.test(location.search + location.hash); } catch { return false; } };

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

// ------------------------------------------------------------------ Kopfzeile

const NAV = [
  ["Planen", "#ablauf"],
  ["Managen", "#entwickler"],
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

function Hero() {
  return (
    <section className="lp-hero" aria-labelledby="lp-title">
      <div className="lp-wrap lp-hero__inner">
        <div className="lp-hero__copy">
          <h1 id="lp-title">{t("Plane wie ein")} <em>{t("AI-Engineer")}</em>{t(". Manage mit Lenzo.")}</h1>
          <p className="lp-hero__sub">{t("Du entscheidest Problem, Stack, Hosting und Budget mit Begründung, dein eigener Agent baut. Danach hält Lenzo deine Projekte aktuell: Library-Upgrades, freie Aufträge und Zeitpläne, immer als Pull Request.")}</p>
          <div className="lp-hero__actions">
            <a className="lp-btn lz-cta" href={SIGN_IN}>{t("Desktop-App holen")}</a>
            <a className="lp-btn lp-btn--secondary" href="#warteliste">{t("Auf die Warteliste")}</a>
          </div>
          <p className="lp-hero__hint">{t("Für Windows. Lenzo ist gerade nur auf Einladung offen: Nach dem Einloggen findest du die App unter «Heute».")}</p>
        </div>
        <HeroPreview />
      </div>
    </section>
  );
}

export function Landing() {
  const theme = useLocalTheme();
  useReveal();
  const start = () => { window.location.href = SIGN_IN; };

  return (
    <div className="lp" id="lp-top">
      <a className="lp-skip" href="#lp-main">{t("Zum Inhalt springen")}</a>
      <TopBar onStart={start} theme={theme} />
      <main id="lp-main" tabIndex={-1}>
        <Hero />
        <Story />
        <Takes />
        <Developers />
        <Transparency />
        <Faq />
        <section className="lz-cta-band" data-reveal aria-labelledby="lz-cta">
          <h2 id="lz-cta">{t("Planen, bauen lassen, managen")}</h2>
          <p>{t("Du triffst die Entscheidungen. Dein Agent baut, Lenzo hält es aktuell.")}</p>
          <button className="lp-btn lz-cta" onClick={start}>{t("Projekt starten")}</button>
        </section>
        <Waitlist lang={getLang() === "en" ? "en" : "de"} />
      </main>
      <Footer />
    </div>
  );
}
