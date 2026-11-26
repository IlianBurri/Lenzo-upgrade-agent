// Vorschau der Desktop-App im Hero: so sieht Lenzo bei der Arbeit aus. Nachgebaut in HTML (kein Bild),
// mit dem Moment, der Lenzo ausmacht: Harmloses läuft per Auto Review durch, Pushen fragt dich.
// Beim ersten Sichtbarwerden spielt der Chat seinen Ablauf einmal ab (Stile in glass.css), danach steht er still.
import { t } from "../i18n";

const TEAM = [["Projektmanager", "#5f8a5a"], ["Frontend-Entwickler", "#b0773e"], ["Backend-Entwickler", "#c0703a"], ["Tester", "#8a7a5a"]] as const;

export function HeroPreview() {
  return (
    <div className="hp" data-reveal role="img" aria-label={t("Lenzo Desktop: Der Agent baut die Terminbuchung, harmlose Schritte laufen durch, fürs Pushen fragt er dich.")}>
      <div className="hp__bar"><i /><i /><i /><span>Lenzo</span></div>
      <div className="hp__body">
        <aside className="hp__side">
          <b className="hp__brand">Lenzo</b>
          <span className="hp__label">{t("Projekte")}</span>
          <span className="hp__item is-on">termin-coiffeur</span>
          <span className="hp__item">vereins-app</span>
          <span className="hp__label">Team</span>
          {TEAM.map(([name, color]) => <span key={name} className="hp__item"><i style={{ background: color }} />{t(name)}</span>)}
          <span className="hp__meter"><span>{t("Woche")} 8 %</span><i><b style={{ width: "8%" }} /></i></span>
        </aside>
        <div className="hp__main">
          <div className="hp__tabs"><b>termin-coiffeur</b><span className="is-on">Chat</span><span>Plan</span><span>Code</span><span>Git</span></div>
          <div className="hp__chat">
            <p className="hp__me hp__step" style={{ "--i": 0 } as React.CSSProperties}>{t("Bau die Online-Terminbuchung nach dem Bauplan und mach einen Pull Request.")}</p>
            <p className="hp__tool hp__step" style={{ "--i": 1 } as React.CSSProperties}>Write  app/termine/page.tsx</p>
            <p className="hp__tool hp__step" style={{ "--i": 2 } as React.CSSProperties}>Auto Review: {t("erlaubt")}, npm test  <em>({t("liest nur und bleibt im Projekt")})</em></p>
            <p className="hp__agent hp__step" style={{ "--i": 3 } as React.CSSProperties}>{t("Die Buchungsseite steht: Kalender, freie Zeiten, Bestätigung per Mail. Alle 14 Tests laufen durch.")}</p>
            <div className="hp__ask hp__step" style={{ "--i": 4 } as React.CSSProperties}>
              <span className="hp__ask-title">{t("Claude Code möchte: Befehl ausführen")}</span>
              <code>git push origin termin-buchung</code>
              <span className="hp__ask-actions"><b>{t("Erlauben")}</b><span>{t("Ablehnen")}</span></span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
