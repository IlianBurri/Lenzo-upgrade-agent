// Die Startseite von Lenzo. Englisch unter /, Deutsch unter /de, Chinesisch unter /zh. Schlicht wie DeepSeek Harness:
// Leiste, Titel links mit App-Fenster rechts, vier Karten, Handy mit vier Karten, Was ist Lenzo, Loslegen, Fragen, Open Source. Texte aus copy.ts, die App-Ausschnitte sind
// gebaut (AppMock.tsx), nicht fotografiert. Dunkel ist Standard. Licht nur hinter dem Titel, Glas in der Leiste und im App-Fenster davor.
import { useEffect, useState } from "react";
import { AppWindow, MockPart } from "./AppMock";
import { COPY, LANGS, type Lang } from "./copy";
import { DownloadButton } from "./DownloadButton";
import { Install } from "./Install";
import { Icon, Mark } from "./mock";

const THEME_KEY = "lenzo:site-theme";
const REPO = "https://github.com/IlianBurri/Lenzo-upgrade-agent";
const DOWNLOAD = `${REPO}/releases/latest`;
type Theme = "dark" | "light";

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem(THEME_KEY, theme); } catch { /* privater Modus */ }
}

/**
 * Dunkel ist der gerenderte Zustand, damit Server und Browser übereinstimmen. Die gespeicherte
 * Wahl setzt das Skript in index.html schon vor dem ersten Bild; hier wird sie nur übernommen.
 */
function useTheme() {
  const [theme, setTheme] = useState<Theme>("dark");
  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark");
  }, []);
  const toggle = () => setTheme((t: Theme) => {
    const next = t === "dark" ? "light" : "dark";
    applyTheme(next);
    return next;
  });
  return [theme, toggle] as const;
}

/**
 * Ruhiges Einblenden beim Scrollen (nicht im Titelbereich, der ist sofort da): Elemente mit data-reveal bekommen data-in, sobald sie ins Bild kommen.
 * Nur wenn das Skript in index.html lz-motion gesetzt hat (keine reduzierte Bewegung); sonst ist alles sofort da.
 */
function useReveal() {
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.revealReady = "1";
    if (!root.classList.contains("lz-motion")) return;
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.setAttribute("data-in", "");
      io.unobserve(e.target);
    }), { rootMargin: "0px 0px -8% 0px" });
    document.querySelectorAll("[data-reveal]").forEach((x) => io.observe(x));
    return () => io.disconnect();
  }, []);
}

/** Ganz oben verschmilzt die Leiste mit der Seite, beim Scrollen wird sie zur schwebenden Glas-Pille */
function useScrolled() {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    addEventListener("scroll", on, { passive: true });
    return () => removeEventListener("scroll", on);
  }, []);
  return scrolled;
}

/** Sprachwahl: ein kleines Menü mit den drei Sprachen, ohne JavaScript nutzbar (details) */
function LangMenu({ lang, label }: { lang: Lang; label: string }) {
  return (
    <details className="lz-lang">
      <summary className="lz-icon-btn" aria-label={label}><Icon name="globe" /></summary>
      <ul>
        {LANGS.map((l) => <li key={l.id}><a href={l.href} hrefLang={l.id} lang={l.id} aria-current={l.id === lang ? "page" : undefined}>{l.label}</a></li>)}
      </ul>
    </details>
  );
}

const GitHubMark = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M12 .3a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2c-3.3.7-4-1.6-4-1.6-.6-1.4-1.4-1.8-1.4-1.8-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 0-.8.4-1.3.7-1.6-2.7-.3-5.5-1.3-5.5-6 0-1.2.5-2.3 1.3-3.1-.2-.4-.6-1.6 0-3.2 0 0 1-.3 3.4 1.2a11.5 11.5 0 0 1 6 0c2.3-1.5 3.3-1.2 3.3-1.2.6 1.6.2 2.8 0 3.2.9.8 1.3 1.9 1.3 3.2 0 4.6-2.8 5.6-5.5 5.9.5.4.9 1.1.9 2.3v3.3c0 .3.1.7.8.6A12 12 0 0 0 12 .3" /></svg>
);

export function Site({ lang }: { lang: Lang }) {
  const c = COPY[lang];
  const [theme, toggleTheme] = useTheme();
  useReveal();
  const scrolled = useScrolled();

  return (
    <div className="lz">
      <a className="lz-skip" href="#main">{c.nav.skip}</a>

      {/* Leiste: Logo links, rechts Sprache, Thema, GitHub und Download */}
      <header className="lz-bar" data-scrolled={scrolled ? "" : undefined}>
        <div className="lz-bar__inner">
          <a className="lz-logo" href={LANGS.find((l) => l.id === lang)!.href} aria-label={c.nav.home}><Mark size={20} /> Lenzo</a>
          <span className="lz-bar__spacer" />
          <LangMenu lang={lang} label={c.nav.lang} />
          <button type="button" className="lz-icon-btn" onClick={toggleTheme} aria-label={c.nav.theme} aria-pressed={theme === "light"}>
            <Icon name={theme === "dark" ? "sun" : "moon"} />
          </button>
          <a className="lz-btn lz-btn--small lz-btn--ghost lz-bar__github" href={REPO}><GitHubMark /> GitHub</a>
          <a className="lz-btn lz-btn--small lz-btn--primary" href="#start">{c.nav.download}</a>
        </div>
      </header>

      <main id="main" tabIndex={-1}>
        <section className="lz-hero" aria-labelledby="lz-hero-title">
          {/* Weicher Schein von rechts wie bei DeepSeek, das App-Fenster davor ist aus Glas */}
          <div className="lz-hero__light" aria-hidden="true" />
          {/* Links der Text, rechts die App in einem Fenster wie auf dem Mac, rechts leicht angeschnitten */}
          <div className="lz-wrap lz-hero__grid">
            <div className="lz-hero__text">
              <span className="lz-badge">{c.hero.badge}</span>
              <h1 id="lz-hero-title">{c.hero.title}</h1>
              <p className="lz-hero__lead">{c.hero.lead}</p>
              <div className="lz-hero__actions">
                <DownloadButton c={c} label={c.hero.download} releases={DOWNLOAD} />
                <a className="lz-btn lz-btn--ghost" href={REPO}><GitHubMark /> {c.hero.github}</a>
              </div>
              <p className="lz-hero__note">{c.hero.note}</p>
            </div>
            <div className="lz-hero__shot">
              <AppWindow ui={c.ui} label={c.hero.alt} />
            </div>
          </div>
        </section>

        <section className="lz-section" aria-labelledby="lz-features-title">
          <div className="lz-wrap">
            <h2 id="lz-features-title" className="lz-title" data-reveal>{c.features.title}</h2>
            <div className="lz-cards">
              {c.features.items.map((f) => (
                <article key={f.title} className="lz-card" data-reveal>
                  <h3>{f.title}</h3>
                  <p>{f.text}</p>
                  <div className="lz-card__shot"><MockPart kind={f.ui} ui={c.ui} /></div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="lz-section lz-more" aria-labelledby="lz-more-title">
          <div className="lz-wrap">
            <h2 id="lz-more-title" className="lz-title" data-reveal>{c.more.title}</h2>
            <div className="lz-cards">
              <article className="lz-card lz-card--phone" data-reveal>
                <div>
                  <h3>{c.more.phone.title}</h3>
                  <p>{c.more.phone.text}</p>
                  <p className="lz-card__note">{c.more.phone.note}</p>
                </div>
                <MockPart kind="phone" ui={c.ui} />
              </article>
              {c.more.items.map((f) => (
                <article key={f.title} className="lz-card" data-reveal>
                  <h3>{f.title}</h3>
                  <p>{f.text}</p>
                  <div className="lz-card__shot"><MockPart kind={f.ui} ui={c.ui} /></div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="lz-section lz-about" aria-labelledby="lz-about-title">
          <div className="lz-wrap">
            <h2 id="lz-about-title" className="lz-title" data-reveal>{c.about.title}</h2>
            <div className="lz-about__text" data-reveal>
              {c.about.text.map((t) => <p key={t}>{t}</p>)}
            </div>
          </div>
        </section>

        <section className="lz-section" id="start" aria-labelledby="lz-start-title">
          <div className="lz-wrap">
            <h2 id="lz-start-title" className="lz-title" data-reveal>{c.start.title}</h2>
            <div className="lz-cards lz-cards--start">
              <article className="lz-card lz-card--start" data-reveal>
                <h3>{c.start.desktop.title}</h3>
                <p>{c.start.desktop.text}</p>
                <DownloadButton c={c} label={c.start.desktop.button} releases={DOWNLOAD} className="lz-card__action" />
              </article>
              <article className="lz-card lz-card--start" data-reveal>
                <h3>{c.start.terminal.title}</h3>
                <p>{c.start.terminal.text}</p>
                <Install c={c} />
              </article>
            </div>
          </div>
        </section>

        <section className="lz-section lz-faq" aria-labelledby="lz-faq-title">
          <div className="lz-wrap">
            <h2 id="lz-faq-title" className="lz-title" data-reveal>{c.faq.title}</h2>
            <div className="lz-faq__list" data-reveal>
              {c.faq.items.map((f) => (
                <details key={f.q} className="lz-faq__item">
                  <summary><h3>{f.q}</h3></summary>
                  <p>{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="lz-section lz-open" aria-labelledby="lz-open-title">
          <div className="lz-wrap" data-reveal>
            <h2 id="lz-open-title" className="lz-title">{c.open.title}</h2>
            <p className="lz-open__text">{c.open.text}</p>
            <a className="lz-btn lz-btn--ghost" href={REPO}><GitHubMark /> {c.open.github}</a>
          </div>
        </section>
      </main>

      <footer className="lz-foot">
        <div className="lz-wrap lz-foot__inner">
          <span className="lz-logo"><Mark size={18} /> Lenzo</span>
          <nav aria-label="Legal">
            <a href="/datenschutz">{c.footer.privacy}</a>
            <a href="/impressum">{c.footer.imprint}</a>
            <a href={REPO}>GitHub</a>
          </nav>
          <p className="lz-foot__rights">{c.footer.rights}</p>
        </div>
      </footer>
    </div>
  );
}
