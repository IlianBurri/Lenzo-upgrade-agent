// Produkt-Abschnitt: ein großes App-Fenster im Stil der Referenz, mit nachgebautem Builder und einer echten
// Vorschau. Zwei schwebende Glas-Formen liegen am Rand und bewegen sich langsam. Bewegung bleibt ruhig.
import { t } from "../i18n";

const PROJECTS = ["Café Sonne", "Salon Fünf", "Turnverein Seewil"];
const STEPS = ["Startseite geschrieben", "Karte und Öffnungszeiten eingefügt", "Vorschau auf Handy geprüft", "Veröffentlicht"];

export function Showcase() {
  return (
    <section className="lz-show" aria-labelledby="lz-show">
      <div className="lz-head" data-reveal>
        <h2 id="lz-show">{t("Ein Satz rein, eine fertige Seite raus")}</h2>
        <p>{t("So sieht die Arbeit mit Lenzo aus: Projekte links, der Fortschritt in der Mitte, die Vorschau rechts.")}</p>
      </div>

      <div className="lz-show__stage" data-reveal>
        <div className="lz-show__win" role="img" aria-label={t("Lenzo Builder mit dem Projekt Café Sonne")}>
          <div className="lz-show__bar"><i /><i /><i /><span>{t("Suchen")}</span></div>
          <div className="lz-show__body">
            <aside className="lz-show__side">
              {PROJECTS.map((name, i) => (
                <div key={name} className={`lz-show__proj ${i === 0 ? "is-on" : ""}`}>
                  <span className="lz-show__dot" />{name}
                </div>
              ))}
            </aside>
            <div className="lz-show__main">
              <div className="lz-show__head"><b>Café Sonne</b><span className="lz-show__pill">{t("In Arbeit")}</span></div>
              <ol className="lz-show__steps">
                {STEPS.map((s, i) => (
                  <li key={s} className={i < 3 ? "is-done" : "is-open"}>
                    <span className="lz-show__check" aria-hidden="true">{i < 3 ? "✓" : ""}</span>{t(s)}
                  </li>
                ))}
              </ol>
              <div className="lz-show__preview">
                <img src="/examples/cafe-desktop.webp" alt={t("Vorschau der Café-Website")} width={1280} height={800} loading="lazy" decoding="async" />
              </div>
            </div>
          </div>
        </div>

        <svg className="lz-float lz-float--cube" viewBox="0 0 120 120" aria-hidden="true">
          <defs>
            <linearGradient id="lz-cube-l" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#7fc4c8" /><stop offset="1" stopColor="#2f6f73" /></linearGradient>
          </defs>
          <polygon points="60,8 108,34 60,60 12,34" fill="#cfeef0" />
          <polygon points="12,34 60,60 60,112 12,86" fill="url(#lz-cube-l)" />
          <polygon points="108,34 60,60 60,112 108,86" fill="#16171d" />
        </svg>
        <svg className="lz-float lz-float--torus" viewBox="0 0 140 140" aria-hidden="true">
          <defs>
            <linearGradient id="lz-torus" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#9bd6da" /><stop offset="1" stopColor="#16171d" /></linearGradient>
          </defs>
          <ellipse cx="70" cy="70" rx="48" ry="28" fill="none" stroke="url(#lz-torus)" strokeWidth="26" />
        </svg>
      </div>
    </section>
  );
}
