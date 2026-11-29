// Die Startseite von Lenzo IDE. Englisch unter /, Deutsch unter /de.
// Texte aus copy.ts, echte Screenshots aus public/site/. Dark ist Standard (web/DESIGN.md).
import { useEffect, useState, type FormEvent } from "react";
import { COPY, type Lang } from "./copy";
import { BoardMock, Icon, Mark, ModelsMock, Shot } from "./mock";

const THEME_KEY = "lenzo:site-theme";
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

const Points = ({ items }: { items: string[] }) => (
  <ul className="lz-points">
    {items.map((x) => <li key={x}>{x}</li>)}
  </ul>
);

function Waitlist({ lang, c }: { lang: Lang; c: (typeof COPY)[Lang] }) {
  const t = c.waitlist;
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState("");

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setState("busy");
    setError("");
    try {
      const res = await fetch("/api/public/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...Object.fromEntries(form), lang }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? t.error);
      setState("done");
    } catch (err) {
      // Server-Meldungen sind deutsch; auf Englisch lieber der allgemeine Satz
      setError(lang === "de" ? (err as Error).message || t.error : t.error);
      setState("idle");
    }
  };

  return (
    <section className="lz-wait" id="waitlist" aria-labelledby="lz-wait-title">
      <div className="lz-wrap">
        <div className="lz-wait__card">
          <div className="lz-wait__intro">
            <h2 id="lz-wait-title">{t.title}</h2>
            <p className="lz-wait__lead">{t.lead}</p>
          </div>
          {state === "done" ? (
            <p className="lz-wait__done" role="status">{t.done}</p>
          ) : (
            <form className="lz-form" onSubmit={submit}>
              <label>
                <span>{t.email}</span>
                <input name="email" type="email" required autoComplete="email" maxLength={200} />
              </label>
              <label>
                <span>{t.name}</span>
                <input name="name" autoComplete="name" maxLength={80} />
              </label>
              <label className="lz-form__wide">
                <span>{t.idea}</span>
                <textarea name="idea" rows={3} maxLength={1000} placeholder={t.ideaHint} />
              </label>
              {/* Für Menschen unsichtbar, nur Bots füllen das Feld (Spamschutz) */}
              <div className="lz-hp" aria-hidden="true">
                <input name="website" tabIndex={-1} autoComplete="off" />
              </div>
              {error && <p className="lz-form__error" role="alert">{error}</p>}
              <div className="lz-form__foot">
                <button type="submit" className="lz-btn lz-btn--primary" disabled={state === "busy"}>
                  {state === "busy" ? t.sending : t.send}
                </button>
                <span className="lz-form__note">
                  {t.privacy} <a href="/datenschutz">{t.privacyLink}</a>
                </span>
              </div>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}

export function Site({ lang }: { lang: Lang }) {
  const c = COPY[lang];
  const [theme, toggleTheme] = useTheme();
  const [menu, setMenu] = useState(false);

  const nav = [
    ["#why", c.nav.features],
    ["#models", c.nav.models],
    ["#changelog", c.nav.changelog],
    ["#faq", c.nav.faq],
  ] as [string, string][];

  return (
    <div className="lz">
      <a className="lz-skip" href="#main">{c.nav.skip}</a>
      <header className="lz-nav">
        <div className="lz-wrap lz-nav__inner">
          <a className="lz-logo" href={lang === "de" ? "/de" : "/"} aria-label={c.nav.home}>
            <Mark size={22} /> Lenzo IDE
          </a>
          <nav aria-label="Primary">
            <ul className="lz-nav__links">
              {nav.map(([href, label]) => <li key={href}><a href={href}>{label}</a></li>)}
            </ul>
          </nav>
          <span className="lz-nav__spacer" />
          <div className="lz-nav__actions">
            <a className="lz-nav__plain lz-nav__signin" href="/app">{c.nav.signIn}</a>
            <a className="lz-btn lz-btn--small lz-btn--primary lz-nav__cta" href="#waitlist">{c.nav.waitlist}</a>
            <a className="lz-icon-btn lz-icon-btn--text" href={c.nav.langHref} hrefLang={lang === "de" ? "en" : "de"} aria-label={c.nav.lang}>
              {lang === "de" ? "EN" : "DE"}
            </a>
            <button type="button" className="lz-icon-btn" onClick={toggleTheme} aria-label={c.nav.theme} aria-pressed={theme === "light"}>
              <Icon name={theme === "dark" ? "sun" : "moon"} />
            </button>
            <button
              type="button"
              className="lz-icon-btn lz-nav__burger"
              onClick={() => setMenu((v) => !v)}
              aria-expanded={menu}
              aria-controls="lz-menu"
              aria-label={c.nav.menu}
            >
              <Icon name="menu" />
            </button>
          </div>
        </div>
        <div className="lz-nav__panel" id="lz-menu" hidden={!menu}>
          <ul>
            {nav.map(([href, label]) => <li key={href}><a href={href} onClick={() => setMenu(false)}>{label}</a></li>)}
            <li><a href="/app" onClick={() => setMenu(false)}>{c.nav.signIn}</a></li>
            <li><a href="#waitlist" onClick={() => setMenu(false)}>{c.nav.waitlist}</a></li>
          </ul>
        </div>
      </header>

      <main id="main" tabIndex={-1}>
        <section className="lz-hero" aria-labelledby="lz-hero-title">
          <div className="lz-wrap">
            <h1 id="lz-hero-title">{c.hero.title}</h1>
            <div className="lz-hero__side">
              <p className="lz-hero__lead">{c.hero.lead}</p>
              <div className="lz-hero__actions">
                <a className="lz-btn lz-btn--primary" href="#waitlist">{c.hero.primary}</a>
                <a className="lz-btn" href="#why">{c.hero.secondary}</a>
              </div>
            </div>
          </div>
          <figure className="lz-wrap lz-hero__shot">
            <div className="lz-hero__frame"><Shot src="/site/ide-agent.webp" alt={c.hero.alt} width={1440} height={900} priority /></div>
            <figcaption>{c.hero.caption}</figcaption>
          </figure>
        </section>

        <section className="lz-section" id="why" aria-labelledby="lz-why-title">
          <div className="lz-wrap lz-why">
            <div className="lz-why__head">
              <h2 id="lz-why-title">{c.why.title}</h2>
              <p className="lz-section__lead">{c.why.lead}</p>
            </div>
            <ul className="lz-why__list">
              {c.why.items.map(([title, text, soon]) => (
                <li key={title} className={soon ? "soon" : ""}>
                  <h3>{title}{soon && <span className="lz-soon">{c.soonShort}</span>}</h3>
                  <p>{text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="lz-section" aria-labelledby="lz-control-title">
          <div className="lz-wrap lz-split">
            <div className="lz-split__text">
              <h2 id="lz-control-title">{c.control.title}</h2>
              <p className="lz-section__lead">{c.control.lead}</p>
              <Points items={c.control.points} />
            </div>
            <div className="lz-crop">
              <Shot src="/site/ide-approval.webp" alt={c.control.alt} width={290} height={427} />
            </div>
          </div>
        </section>

        <section className="lz-section" aria-labelledby="lz-editor-title">
          <div className="lz-wrap">
            <div className="lz-section__head lz-section__head--row">
              <h2 id="lz-editor-title">{c.editor.title}</h2>
              <div>
                <p className="lz-section__lead">{c.editor.lead}</p>
                <Points items={c.editor.points} />
              </div>
            </div>
            <Shot className="lz-wide" src="/site/ide-git.webp" alt={c.editor.alt} width={1440} height={900} />
          </div>
        </section>

        <section className="lz-section" id="models" aria-labelledby="lz-models-title">
          <div className="lz-wrap lz-split">
            <div className="lz-split__text">
              <h2 id="lz-models-title">{c.models.title}</h2>
              <p className="lz-section__lead">{c.models.lead}</p>
            </div>
            <ModelsMock c={c} />
          </div>
        </section>

        <section className="lz-section" id="knowledge" aria-labelledby="lz-knowledge-title">
          <div className="lz-wrap">
            <div className="lz-section__head">
              <span className="lz-soon">{c.soon}</span>
              <h2 id="lz-knowledge-title">{c.knowledge.title}</h2>
              <p className="lz-section__lead">{c.knowledge.lead}</p>
            </div>
            <BoardMock c={c} />
          </div>
        </section>

        <section className="lz-section" aria-labelledby="lz-more-title">
          <div className="lz-wrap">
            <div className="lz-section__head">
              <span className="lz-soon">{c.soon}</span>
              <h2 id="lz-more-title">{c.more.title}</h2>
              <p className="lz-section__lead">{c.more.lead}</p>
            </div>
            <div className="lz-more">
              {c.more.items.map(([title, text]) => (
                <article key={title} className="lz-more__item">
                  <h3>{title}</h3>
                  <p>{text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="lz-section" aria-label={`${c.changelog.title} / ${c.faq.title}`}>
          <div className="lz-wrap lz-columns">
            <div id="changelog">
              <h2>{c.changelog.title}</h2>
              <ol className="lz-log">
                {c.changelog.items.map(([date, title, text]) => (
                  <li key={title}>
                    <time>{date}</time>
                    <div>
                      <b>{title}</b>
                      <p>{text}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
            <div id="faq">
              <h2>{c.faq.title}</h2>
              <div className="lz-faq">
                {c.faq.items.map(([q, a]) => (
                  <details key={q}>
                    <summary>{q}</summary>
                    <p>{a}</p>
                  </details>
                ))}
              </div>
            </div>
          </div>
        </section>

        <Waitlist lang={lang} c={c} />
      </main>

      <footer className="lz-foot">
        <div className="lz-wrap lz-foot__inner">
          <div className="lz-foot__brand">
            <span className="lz-logo"><Mark size={20} /> Lenzo IDE</span>
            <p>{c.footer.tagline}</p>
          </div>
          <nav aria-label="Legal">
            <a href="/datenschutz">{c.footer.privacy}</a>
            <a href="/nutzungsbedingungen">{c.footer.terms}</a>
            <a href="/impressum">{c.footer.imprint}</a>
            <a href="mailto:lenzoupgrade.ai@gmail.com">{c.footer.contact}</a>
          </nav>
          <p className="lz-foot__rights">{c.footer.rights}</p>
        </div>
      </footer>
    </div>
  );
}
