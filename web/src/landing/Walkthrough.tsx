// «So baust du mit Lenzo»: beim Scrollen läuft ein kurzer Film. Rechts steht ein nachgebautes Lenzo-Fenster still
// (sticky), links laufen vier Schritte durch. Pro Schritt fährt die «Kamera» im Fenster an die richtige Stelle
// (nur transform, damit es flüssig bleibt). Bei reduzierter Bewegung: dieselben Bilder ohne Zoom.
import { useEffect, useRef, useState } from "react";
import { t } from "../i18n";

const STEPS = [
  { title: "Beschreib, was du willst", text: "Ein Satz reicht, so wie du es einer Person sagen würdest." },
  { title: "Lenzo baut und prüft", text: "Du siehst jeden Schritt. Schreib ruhig weiter, neue Wünsche kommen danach dran." },
  { title: "Schau dir die Vorschau an", text: "Auf dem Computer, Tablet oder Handy. Gefällt dir etwas nicht, sag es im Chat." },
  { title: "Mit einem Klick online", text: "Veröffentlichen, fertig. Lenzo hält die Seite danach aktuell." },
];

const TYPED = "Eine Website für mein Café mit Öffnungszeiten";

export function Walkthrough() {
  const [scene, setScene] = useState(0);
  const steps = useRef<(HTMLLIElement | null)[]>([]);

  useEffect(() => {
    // Der Schritt auf der Blicklinie bestimmt die Szene: Mitte, auf dem Handy unter dem stehenden Fenster
    const pick = () => {
      const line = innerHeight * (innerWidth <= 860 ? 0.78 : 0.5);
      let best = 0, dist = Infinity;
      steps.current.forEach((el, i) => {
        if (!el) return;
        const r = el.getBoundingClientRect();
        const d = Math.abs(r.top + r.height / 2 - line);
        if (d < dist) { dist = d; best = i; }
      });
      setScene(best);
    };
    pick();
    addEventListener("scroll", pick, { passive: true });
    addEventListener("resize", pick);
    return () => { removeEventListener("scroll", pick); removeEventListener("resize", pick); };
  }, []);

  return (
    <section className="lp-wrap lp-sec lp-walk" id="so-gehts" aria-labelledby="lp-walk">
      <div className="lp-sec__head" data-reveal>
        <span className="lp-kicker">{t("In vier Schritten")}</span>
        <h2 id="lp-walk">{t("So baust du mit Lenzo.")}</h2>
      </div>
      <div className="lp-walk__grid">
        <ol className="lp-walk__steps">
          {STEPS.map((s, i) => (
            <li key={s.title} data-step={i} ref={(el) => { steps.current[i] = el; }} className={scene === i ? "is-active" : ""}>
              <span className="lp-walk__n" aria-hidden="true">{i + 1}</span>
              <h3>{t(s.title)}</h3>
              <p>{t(s.text)}</p>
            </li>
          ))}
        </ol>
        <div className="lp-walk__stage" aria-hidden="true">
          <div className="lp-window lp-walk__window" data-scene={scene}>
            <div className="lp-window__bar"><i style={{ background: "#ff5f57" }} /><i style={{ background: "#febc2e" }} /><i style={{ background: "#28c840" }} /><span>{t("Beispiel · Lenzo Builder")}</span></div>
            <div className="lp-walk__camera">
              <div className="lp-walk__app">
                <div className="lp-walk__chat">
                  <div className="lp-walk__bubble lp-walk__bubble--me">{TYPED}</div>
                  <div className="lp-walk__bubble lp-walk__bubble--agent">
                    <b><i className="lp-walk__spin" />{t("Schreibt Code (Runde 1)")}</b>
                    <span>✓ {t("Bereitet alles vor")}</span>
                    <span>✓ {t("Installiert die Bausteine der Website")}</span>
                  </div>
                  <div className="lp-walk__bubble lp-walk__bubble--done">{t("Fertig. Startseite mit Öffnungszeiten und Karte.")}</div>
                  <div className="lp-walk__input"><span className="lp-walk__typed">{TYPED}</span><i className="lp-walk__caret" /></div>
                </div>
                <div className="lp-walk__preview">
                  <div className="lp-walk__toolbar"><span>{t("Desktop")}</span><span>{t("Handy")}</span><b className="lp-walk__publish">{t("Veröffentlichen")}</b></div>
                  <div className="lp-walk__site">
                    <div className="lp-walk__hero"><strong>Café Sonne</strong><em>{t("Kaffee, Kuchen, Sonne.")}</em></div>
                    <div className="lp-walk__hours"><span>{t("Mo–Fr")}</span><span>7–18 Uhr</span><span>{t("Sa–So")}</span><span>8–17 Uhr</span></div>
                  </div>
                  <div className="lp-walk__live">✓ cafe-sonne.vercel.app</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
