// Die Startseite von Lenzo IDE. Englisch unter /, Deutsch unter /de.
// Texte aus copy.ts, echte Screenshots aus public/site/. Dark ist Standard (web/DESIGN.md).
import { useEffect, useState, type FormEvent } from "react";
import { COPY, type Lang } from "./copy";
import { Icon, Mark, ModelsMock, Shot } from "./mock";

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

// Das Signaturelement: eine Ampel für die drei Stufen, nach denen Lenzo jede Handlung entscheidet (desktop/src/permissions.ts).
// Die Stufe in der Mitte des Bildschirms schaltet ihre Lampe ein. Ohne JavaScript ist Stufe 1 an, alles bleibt lesbar.
function Levels({ c }: { c: (typeof COPY)[Lang] }) {
  const [on, setOn] = useState(0);
  useEffect(() => {
    const cards = [...document.querySelectorAll<HTMLElement>(".lz-level")];
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && setOn(cards.indexOf(e.target as HTMLElement))), { rootMargin: "-45% 0px -45% 0px" });
    cards.forEach((x) => io.observe(x));
    return () => io.disconnect();
  }, []);
  // Ampel von oben: Rot (Stufe 3), Gelb (2), Grün (1)
  return (
    <section className="lz-levels" id="why" aria-labelledby="lz-levels-title">
      <div className="lz-wrap lz-levels__grid">
        <div className="lz-levels__side">
          <h2 id="lz-levels-title" className="lz-levels__title">{c.levels.title}</h2>
          <div className="lz-light" aria-hidden="true">
            {[2, 1, 0].map((i) => <span key={i} className={`lz-lamp lz-lamp--${i + 1}${on === i ? " is-on" : ""}`} />)}
          </div>
        </div>
        <ol className="lz-levels__list">
          {c.levels.items.map(([step, title, text, code], i) => (
            <li key={step} className={`lz-level lz-level--${i + 1}${on === i ? " is-on" : ""}`}>
              <small><i aria-hidden="true" />{step}</small>
              <h3>{title}</h3>
              <p>{text}</p>
              <code>{code.map((line) => <span key={line}>{line}</span>)}</code>
              {/* Die echte Freigabe-Karte aus Lenzo IDE statt nachgebauter Knöpfe: unterer Ausschnitt von ide-approval */}
              {i === 2 && <div className="lz-level__shot"><Shot src="/site/ide-approval.webp" alt={c.control.alt} width={290} height={427} /></div>}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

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
            <p className="lz-hero__lead">{c.hero.lead}</p>
            <div className="lz-hero__actions">
              <a className="lz-btn lz-btn--primary" href="#waitlist">{c.hero.primary}</a>
              <a className="lz-link" href="#why">{c.hero.secondary}</a>
            </div>
            {/* Das Produkt gleich im ersten Bild, vom unteren Rand angeschnitten. Auf dem Handy nur der Agent-Chat. */}
            <figure className="lz-shotbox lz-hero__shot">
              <div className="lz-hero__frame"><Shot src="/site/ide-agent.webp" alt={c.hero.alt} width={1440} height={900} priority /></div>
              <figcaption>{c.hero.caption}</figcaption>
            </figure>
          </div>
        </section>

        {/* Das Signaturelement: die drei Stufen, nach denen Lenzo jede Handlung entscheidet (desktop/src/permissions.ts) */}
        <Levels c={c} />

        <section className="lz-section" aria-labelledby="lz-editor-title">
          <div className="lz-wrap lz-split">
            <div className="lz-split__text">
              <h2 id="lz-editor-title">{c.editor.title}</h2>
              <p className="lz-section__lead">{c.editor.lead}</p>
              <Points items={c.editor.points} />
            </div>
            <figure className="lz-shotbox">
              <Shot src="/site/ide-git.webp" alt={c.editor.alt} width={1440} height={900} />
            </figure>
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

        {/* Alles, was es gibt, und alles, was kommt, an einer Stelle statt Abzeichen an jedem Punkt */}
        <section className="lz-section" aria-labelledby="lz-next-title">
          <div className="lz-wrap">
            <h2 id="lz-next-title" className="lz-facts__title">{c.next.title}</h2>
            <div className="lz-facts">
              <div>
                <h3 className="lz-facts__head">{c.next.now}</h3>
                <div className="lz-facts__grid">
                  {c.why.items.filter(([, , soon]) => !soon).map(([title, text]) => <div key={title} className="lz-fact"><b>{title}</b><p>{text}</p></div>)}
                </div>
              </div>
              <div>
                <h3 className="lz-facts__head">{c.next.later}</h3>
                <div className="lz-facts__grid">
                  {[...c.why.items.filter(([, , soon]) => soon).map(([t, x]) => [t, x]), [c.knowledge.title, c.knowledge.lead], ...c.more.items].map(([title, text]) => <div key={title} className="lz-fact"><b>{title}</b><p>{text}</p></div>)}
                </div>
              </div>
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
