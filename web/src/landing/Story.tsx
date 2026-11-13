// «So baust du mit Lenzo»: Die Bühne bleibt stehen, beim Scrollen wechseln darin vier echte Szenen aus dem Builder.
// Ohne JavaScript und bei «Bewegung reduzieren» stehen die Szenen untereinander (Stile in story.css).
import { useEffect, useRef, useState } from "react";
import { t } from "../i18n";
import { Mascot } from "./art";

const STEPS = [
  ["Sag, was du willst", "Ein Satz im Chat. Du musst nichts einrichten und nichts programmieren."],
  ["Lenzo baut und prüft", "Du schaust live zu. Am Ende testet Lenzo die Seite selbst im Browser."],
  ["Du schaust dir die Vorschau an", "Auf Computer und Handy. Was nicht passt, sagst du im Chat."],
  ["Mit einem Klick online", "Lenzo hält die Seite danach aktuell und meldet sich, wenn etwas nicht stimmt."],
] as const;

const LOG = ["Installiert die Bausteine der Website", "Schreibt Code (Runde 1)", "Prüft, ob die Website fehlerfrei baut", "Testet die fertige Seite im Browser"];

export function Story() {
  const root = useRef<HTMLElement>(null);
  const [step, setStep] = useState(0);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const r = el.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - innerHeight)));
      setStep(Math.min(STEPS.length - 1, Math.floor(p * STEPS.length)));
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", onScroll);
    return () => { removeEventListener("scroll", onScroll); removeEventListener("resize", onScroll); cancelAnimationFrame(frame); };
  }, []);

  return (
    <section ref={root} className="st" id="ablauf" data-step={step} aria-labelledby="st-title">
      <div className="st__pin">
        <div className="lp-wrap st__grid">
          <div className="st__copy">
            <h2 id="st-title">{t("So baust du mit Lenzo")}</h2>
            <ol className="st__steps">
              {STEPS.map(([title, text], i) => (
                <li key={title} className={i === step ? "is-on" : ""}>
                  <span className="st__n" aria-hidden="true">{i + 1}</span>
                  <div><h3>{t(title)}</h3><p>{t(text)}</p></div>
                </li>
              ))}
            </ol>
          </div>

          <div className="st__stage" aria-hidden="true">
            <div className="st-scene st-scene--0">
              <div className="st-chat">
                <div className="st-chat__me">{t("Eine Website für mein Café Sonne mit Speisekarte, Öffnungszeiten und Reservierung")}</div>
                <div className="st-chat__kistl"><Mascot /><span>{t("Alles klar, ich lege los.")}</span></div>
                <div className="st-chat__input"><span>{t("Was soll Lenzo ändern oder bauen?")}</span><i /></div>
              </div>
            </div>

            <div className="st-scene st-scene--1">
              <div className="st-window st-build">
                <div className="st-window__bar"><i /><i /><i /><span>{t("Beispiel · Lenzo Builder")}</span></div>
                <div className="st-build__body">
                  <div className="st-build__chat">
                    <span className="st-build__me">{t("Eine Website für mein Café Sonne")}</span>
                    <span className="st-build__kistl"><Mascot />{t("Baut gerade …")}</span>
                    <i className="st-build__bar"><b /></i>
                  </div>
                  <div className="st-build__preview"><img src="/examples/cafe-desktop.webp" width={1280} height={800} alt="" loading="lazy" /></div>
                </div>
              </div>
              <ul className="st-log">
                {LOG.map((line) => <li key={line}><b>✓</b>{t(line)}</li>)}
              </ul>
            </div>

            <div className="st-scene st-scene--2">
              <div className="st-window st-window--desk">
                <div className="st-window__bar"><i /><i /><i /><span>cafe-sonne-seewil.vercel.app</span></div>
                <img src="/examples/cafe-desktop.webp" width={1280} height={800} alt="" loading="lazy" />
              </div>
              <div className="st-phone"><img src="/examples/cafe-phone.webp" width={390} height={800} alt="" loading="lazy" /></div>
            </div>

            <div className="st-scene st-scene--3">
              <div className="st-publish">
                <span className="st-publish__btn">{t("Veröffentlichen")}</span>
                <div className="st-publish__url"><i /><code>cafe-sonne-seewil.vercel.app</code><span>{t("ist online")}</span></div>
                <p>{t("Lenzo schaut jede Woche nach Updates und prüft sie.")}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
