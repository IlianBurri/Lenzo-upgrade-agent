// Impressum und Datenschutz. Die Texte beschreiben, was Relvo tatsächlich tut. Sie ersetzen keine
// Rechtsberatung. Angaben zum Betreiber kommen aus operator.ts.
import type { ReactNode } from "react";
import { ThemeButton, Wordmark } from "../landing/art";
import { useLocalTheme } from "../theme";
import { LEGAL_DATE, OPERATOR } from "./operator";
import "../landing.css";

export type LegalPage = "impressum" | "datenschutz";

const pending = <em className="lp-legal__pending">Angaben folgen</em>;
const Operator = () => (
  <address className="lp-legal__address">
    {OPERATOR.name || pending}<br />
    {OPERATOR.address || pending}<br />
    {OPERATOR.email ? <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a> : pending}
  </address>
);

function Impressum() {
  return (
    <>
      <h1>Impressum</h1>
      <h2>Betreiber</h2>
      <Operator />
      <h2>Haftung</h2>
      <p>Relvo ist ein Werkzeug in Entwicklung und nur auf Einladung nutzbar. Änderungen am Code entstehen
        ausschliesslich als Pull Request in deinen eigenen Repos und werden erst wirksam, wenn du sie selbst
        mergst. Prüfe jeden Pull Request vor dem Mergen.</p>
      <p>Für Inhalte verlinkter Seiten sind deren Betreiber verantwortlich.</p>
      <h2>Marken</h2>
      <p>Die im Logo-Band gezeigten Logos stammen aus Simple Icons (CC0). Die Marken gehören ihren Inhabern
        und zeigen nur, mit welchen Werkzeugen Relvo zusammenarbeitet.</p>
    </>
  );
}

function Datenschutz() {
  const Row = ({ what, data, where }: { what: string; data: ReactNode; where: ReactNode }) => (
    <tr><th scope="row">{what}</th><td>{data}</td><td>{where}</td></tr>
  );
  return (
    <>
      <h1>Datenschutz</h1>
      <p>Diese Erklärung beschreibt, welche Daten Relvo verarbeitet, wozu und bei welchen Dienstleistern.
        Sie gilt für die Website und das Dashboard unter relvo-upgrade-agent.vercel.app.</p>

      <h2>Verantwortlich</h2>
      <Operator />

      <h2>Was wir verarbeiten</h2>
      <div className="lp-legal__table">
        <table>
          <thead><tr><th>Bereich</th><th>Daten</th><th>Dienstleister</th></tr></thead>
          <tbody>
            <Row what="Anmeldung" data="E-Mail-Adresse, Name, Profilbild, GitHub-Benutzername, Anmeldezeitpunkte"
              where="Clerk Inc., USA" />
            <Row what="GitHub-Zugriff" data={<>Zugangstoken zu deinem GitHub-Konto. Damit liest Relvo die
              Repos, die du hinzufügst, legt Branches, Pull Requests, die Workflow-Datei und Secrets an.
              Das Token verwaltet Clerk, Relvo speichert es nicht selbst.</>}
              where="Clerk Inc., USA; GitHub Inc., USA" />
            <Row what="Deine Einträge" data={<>Repos (Name, Adresse, Checks), Agent-Profile, Jobs und Zeitpläne,
              Läufe mit Status, Log, Report und Diff, Einstellungen</>}
              where="Supabase (Datenbank in London, UK)" />
            <Row what="Warteliste" data="E-Mail-Adresse, Zeitpunkt und der Auftrag, den du auf der Startseite geschrieben hast"
              where="Supabase (London, UK)" />
            <Row what="Schlüssel für den Agent" data={<>Wird im Browser eingegeben, auf dem Server mit dem öffentlichen
              Schlüssel deines Repos verschlüsselt und direkt als Secret an GitHub geschickt. Relvo speichert
              und protokolliert ihn nicht.</>}
              where="GitHub Inc., USA" />
            <Row what="«Auftrag verbessern»" data={<>Der Text deines Auftrags. Protokolliert werden nur Anbieter,
              Modell, Anzahl Tokens und Status, nie der Inhalt. Im Gratis-Tier darf Google die Inhalte zur
              Verbesserung seiner Produkte nutzen.</>}
              where="Google LLC (Gemini), USA; Groq Inc., USA" />
            <Row what="Läufe" data={<>Der Code deines Repos wird für einen Lauf in deine eigenen GitHub Actions
              geladen und dort vom Agent bearbeitet, den du mit deinem Schlüssel gewählt hast (z. B. Anthropic
              oder OpenAI). Für den Betreiber selbst laufen Läufe auch in einer Vercel Sandbox.</>}
              where="GitHub Inc., USA; dein gewählter KI-Anbieter; Vercel Inc., USA" />
            <Row what="Hosting" data="Technische Protokolle der Anfragen (z. B. IP-Adresse, Zeitpunkt, aufgerufene Adresse)"
              where="Vercel Inc., USA" />
          </tbody>
        </table>
      </div>

      <h2>Cookies und Speicher im Browser</h2>
      <p>Für die Anmeldung setzt Clerk notwendige Cookies. Im Speicher deines Browsers liegen dein Auftrag von
        der Startseite (höchstens 24 Stunden, bis du angemeldet bist) und deine Wahl zwischen hell und dunkel.
        Relvo nutzt keine Analyse-, Tracking- oder Werbe-Cookies.</p>

      <h2>Zweck und Grundlage</h2>
      <p>Wir verarbeiten die Daten, um dir Relvo bereitzustellen: Anmeldung, Zugriff auf deine Repos, Läufe
        und Pull Requests. Grundlage ist die Nutzung des Dienstes, den du angefordert hast, sowie unser
        berechtigtes Interesse an einem sicheren Betrieb (Schweizer DSG, soweit anwendbar DSGVO).</p>

      <h2>Übermittlung ins Ausland</h2>
      <p>Mehrere Dienstleister sitzen in den USA oder im Vereinigten Königreich. Sie verarbeiten die Daten
        nach ihren eigenen Datenschutzbestimmungen und den dafür vorgesehenen Garantien, etwa
        Standardvertragsklauseln oder dem Swiss-U.S. Data Privacy Framework, soweit sie daran teilnehmen.</p>

      <h2>Speicherdauer</h2>
      <p>Deine Einträge bleiben gespeichert, solange dein Zugang besteht. Wird dir der Zugang entzogen, bleiben
        sie zunächst erhalten und werden auf Anfrage gelöscht. Einträge auf der Warteliste löschen wir auf
        Anfrage oder wenn wir die Warteliste schliessen.</p>

      <h2>Deine Rechte</h2>
      <p>Du kannst Auskunft über deine Daten verlangen, ihre Berichtigung oder Löschung, und der Verarbeitung
        widersprechen. Schreib dafür an die oben genannte Adresse. Du kannst dich auch beim Eidgenössischen
        Datenschutz- und Öffentlichkeitsbeauftragten (EDÖB) beschweren.</p>
    </>
  );
}

export function Legal({ page }: { page: LegalPage }) {
  const theme = useLocalTheme();
  return (
    <div className="lp lp-legal">
      <header className="lp-bar">
        <div className="lp-wrap lp-bar__inner">
          <a href="/" className="lp-bar__brand" aria-label="Relvo, Startseite"><Wordmark /></a>
          <div className="lp-legal__nav">
            <a href="/impressum" aria-current={page === "impressum" ? "page" : undefined}>Impressum</a>
            <a href="/datenschutz" aria-current={page === "datenschutz" ? "page" : undefined}>Datenschutz</a>
            <ThemeButton resolved={theme.resolved} onToggle={theme.toggle} />
          </div>
        </div>
      </header>
      <main className="lp-wrap lp-legal__body">
        <article>
          {page === "impressum" ? <Impressum /> : <Datenschutz />}
          <p className="lp-legal__date">Stand: {LEGAL_DATE}</p>
        </article>
      </main>
    </div>
  );
}
