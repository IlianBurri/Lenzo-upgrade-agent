// «So planst du mit Lenzo»: Die Bühne bleibt stehen, beim Scrollen wechseln darin vier Szenen vom Bauplan bis zum Agent.
// Ohne JavaScript und bei «Bewegung reduzieren» stehen die Szenen untereinander (Stile in story.css).
import { useEffect, useRef, useState } from "react";
import { t } from "../i18n";
import { Mascot } from "./art";

const STEPS = [
  ["Problem finden", "Deine Idee, oder Lenzo schlägt Problemfelder vor. Du prüfst, wer es hat und ob jemand dafür zahlen würde."],
  ["Selbst entscheiden", "Kunden, Plattform, Budget, Aufbau, Stack und Hosting. Zu jedem Schritt zeigt Lenzo Optionen mit Warum und Nachteil."],
  ["Skill für deinen Agent", "Aus deinen Entscheidungen wird ein SKILL.md oder AGENTS.md. Kopieren, herunterladen oder live verbinden."],
  ["Dein Agent baut, du verstehst", "Er hält sich an deinen Plan, erklärt jeden Schritt und führt eine ARCHITECTURE.md."],
] as const;

const OPTIONS = [
  ["Next.js + Postgres", "Ein Projekt für Seite und Backend, gratis bis zu den ersten Kunden"],
  ["Expo-App + Supabase", "Echte App im Store, dafür doppelter Aufwand"],
  ["Formular + Tabelle", "In einem Tag fertig, wächst aber nicht mit"],
];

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
            <h2 id="st-title">{t("Planen wie ein AI-Engineer")}</h2>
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
                <div className="st-chat__me">{t("Coiffeure verlieren Kunden, weil niemand ans Telefon geht")}</div>
                <div className="st-chat__kistl"><Mascot /><span>{t("Wer hat das Problem genau, und würde er dafür zahlen? Frag drei Coiffeure, die du kennst.")}</span></div>
                <div className="st-chat__input"><span>{t("Welches Problem willst du lösen?")}</span><i /></div>
              </div>
            </div>

            <div className="st-scene st-scene--1">
              <div className="st-window st-build">
                <div className="st-window__bar"><i /><i /><i /><span>{t("Bauplan · Stack")}</span></div>
                <ul className="st-log st-options">
                  {OPTIONS.map(([title, why], i) => <li key={title} className={i === 0 ? "is-picked" : ""}><b>{i === 0 ? "✓" : ""}</b><span><strong>{title}</strong>{t(why)}</span></li>)}
                </ul>
              </div>
            </div>

            <div className="st-scene st-scene--2">
              <div className="st-window st-window--desk">
                <div className="st-window__bar"><i /><i /><i /><span>.claude/skills/termin-coiffeur/SKILL.md</span></div>
                <pre className="st-skill">{`---
name: termin-coiffeur
description: "${t("Bauplan für «Termin-Coiffeur»")}"
---
## ${t("Bauplan")}
### ${t("Kunden")}
${t("Coiffeure in Luzern, am Anfang 3")}
### Stack
Next.js + Postgres
## ${t("So arbeitest du")}
- ${t("Erkläre nach jedem Schritt, was du gebaut hast")}
- ${t("Halte ARCHITECTURE.md aktuell")}`}</pre>
              </div>
            </div>

            <div className="st-scene st-scene--3">
              <div className="st-publish">
                <code className="st-publish__btn">claude mcp add lenzo</code>
                <div className="st-publish__url"><i /><code>get_blueprint</code><span>{t("verbunden")}</span></div>
                <p>{t("Dein Agent holt sich den Bauplan selbst, immer im neusten Stand.")}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
