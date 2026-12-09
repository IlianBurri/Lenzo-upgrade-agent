// Impressum und Datenschutz. Die Texte beschreiben, was Lenzo tatsächlich tut. Sie ersetzen keine
// Rechtsberatung. Angaben zum Betreiber kommen aus operator.ts.
import { useEffect, type ReactNode } from "react";
import { ThemeButton, Wordmark } from "../landing/art";
import { useLocalTheme } from "../theme";
import { LEGAL_DATE, OPERATOR } from "./operator";
import "../landing.css";

export type LegalPage = "impressum" | "datenschutz" | "nutzungsbedingungen";

const pending = <em className="lp-legal__pending">Angaben folgen</em>;
const Operator = () => (
  <address className="lp-legal__address">
    {OPERATOR.name || pending}<br />
    {/* Lenzo ist kostenlos und kein Geschäft: die Postadresse ist freiwillig, ohne sie fällt die Zeile weg */}
    {OPERATOR.address && <>{OPERATOR.address}<br /></>}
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
      <p>Lenzo ist ein Werkzeug in Entwicklung und nur auf Einladung nutzbar. Änderungen am Code entstehen
        ausschliesslich als Pull Request in deinen eigenen Repos und werden erst wirksam, wenn du sie selbst
        mergst. Prüfe jeden Pull Request vor dem Mergen.</p>
      <p>Für Inhalte verlinkter Seiten sind deren Betreiber verantwortlich.</p>
      <h2>Marken</h2>
      <p>Die im Logo-Band gezeigten Logos stammen aus Simple Icons (CC0). Die Marken gehören ihren Inhabern
        und zeigen nur, mit welchen Werkzeugen Lenzo zusammenarbeitet.</p>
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
      <p>Diese Erklärung beschreibt, welche Daten Lenzo verarbeitet, wozu und bei welchen Dienstleistern.
        Sie gilt für die Website und das Dashboard unter lenzo.fun und für die Desktop-App.</p>

      <h2>Verantwortlich</h2>
      <Operator />

      <h2>Was wir verarbeiten</h2>
      <div className="lp-legal__table">
        <table>
          <thead><tr><th>Bereich</th><th>Daten</th><th>Dienstleister</th></tr></thead>
          <tbody>
            <Row what="Anmeldung" data="E-Mail-Adresse, Name, Profilbild, GitHub-Benutzername (bei Anmeldung mit GitHub), Anmeldezeitpunkte. Bei Anmeldung mit Google übermittelt Google Name, E-Mail-Adresse und Profilbild."
              where="Clerk Inc., USA; bei Google-Anmeldung Google LLC, USA" />
            <Row what="GitHub-Zugriff" data={<>Zugangstoken zu deinem GitHub-Konto. Damit liest Lenzo die
              Repos, die du hinzufügst, legt Branches, Pull Requests, die Workflow-Datei und Secrets an.
              Das Token verwaltet Clerk, Lenzo speichert es nicht selbst.</>}
              where="Clerk Inc., USA; GitHub Inc., USA" />
            <Row what="Deine Einträge" data={<>Repos (Name, Adresse, Checks), Agent-Profile, Jobs und Zeitpläne,
              Läufe mit Status, Log, Report und Diff, Einstellungen</>}
              where="Supabase (Datenbank in London, UK)" />
            <Row what="Profil" data={<>Freiwillig bei der Einrichtung nach der Anmeldung: Vor- und Nachname und Profilbild
              (bei Clerk), Sprache, ob du selbst programmierst, was du bauen willst und wie du von Lenzo erfahren hast
              (bei Lenzo). Wir nutzen das, um Lenzo passend einzustellen und zu verstehen, woher Nutzer kommen.</>}
              where="Clerk Inc., USA; Supabase (London, UK)" />
            <Row what="Desktop-App" data={<>Mit verbundenem Lenzo-Konto: deine Einstellungen und Agenten für den Abgleich zwischen
              deinen Rechnern (ohne Schlüssel und Projektpfade), und pro Rechner Name, App-Version und wann die App zuletzt
              gestartet wurde. Projekte, Code und Chats bleiben auf deinem Rechner.</>}
              where="Supabase (London, UK)" />
            <Row what="Fehlermeldungen" data={<>Stürzt die Website, der Server oder die Desktop-App ab, geht eine Fehlermeldung an
              Sentry: Fehlertyp, Meldung, Stelle im Code, Browser oder Betriebssystem und ungefähre Zeit. Ohne Namen, E-Mail,
              Cookies oder Inhalte deiner Projekte. Wir nutzen das nur, um Fehler zu beheben.</>}
              where="Functional Software Inc. (Sentry), Datenspeicherung in der EU" />
            <Row what="Backup" data={<>Einmal täglich eine Sicherung aller oben genannten Einträge, verschlüsselt mit einem
              Schlüssel, den nur der Betreiber hat. Lenzo selbst kann die Sicherung nicht lesen.</>}
              where="GitHub Inc., USA (privates Repo)" />
            <Row what="Warteliste" data={<>E-Mail-Adresse, Zeitpunkt und der Auftrag, den du auf der Startseite geschrieben hast.
              Über das Formular ohne Konto zusätzlich, falls angegeben, Name und «Was willst du bauen?». Gegen Spam
              speichern wir eine nicht umkehrbare Prüfsumme deiner IP-Adresse, nie die Adresse selbst.</>}
              where="Supabase (London, UK)" />
            <Row what="Schlüssel für den Agent" data={<>Wird im Browser eingegeben, auf dem Server mit dem öffentlichen
              Schlüssel deines Repos verschlüsselt und direkt als Secret an GitHub geschickt. Lenzo speichert
              und protokolliert ihn nicht.</>}
              where="GitHub Inc., USA" />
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
        Lenzo nutzt keine Analyse-, Tracking- oder Werbe-Cookies.</p>

      <h2>Zweck und Grundlage</h2>
      <p>Wir verarbeiten die Daten, um dir Lenzo bereitzustellen: Anmeldung, Zugriff auf deine Repos, Läufe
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

function Nutzungsbedingungen() {
  return (
    <>
      <h1>Nutzungsbedingungen</h1>
      <p>Diese Bedingungen gelten für die Nutzung von Lenzo unter lenzo.fun und der Desktop-App. Mit der Anmeldung
        stimmst du ihnen zu.</p>

      <h2>Anbieter</h2>
      <Operator />

      <h2>Testphase und Zugang</h2>
      <p>Lenzo ist in Entwicklung und nur auf Einladung nutzbar. In der Testphase ist die Nutzung gratis.
        Der Zugang kann jederzeit ohne Angabe von Gründen erteilt oder entzogen werden. Ein Anspruch auf
        Zugang besteht nicht.</p>

      <h2>Was Lenzo tut</h2>
      <p>Lenzo ändert auf deinen Auftrag Code in GitHub-Repos, die du hinzufügst. Jeder Lauf arbeitet auf einem
        eigenen Branch und endet als Pull Request. Lenzo mergt nie selbst. Ob du eine Änderung übernimmst,
        entscheidest allein du. Prüfe jeden Pull Request vor dem Mergen.</p>

      <h2>Deine Pflichten</h2>
      <ul>
        <li>Füge nur Repos hinzu, für die du berechtigt bist, Änderungen vorzunehmen.</li>
        <li>Läufe nutzen deinen eigenen Zugang zu einem KI-Anbieter, zum Beispiel einen API-Schlüssel von
          Anthropic oder OpenAI, und deine eigenen GitHub-Actions-Minuten. Die Kosten dafür trägst du beim
          jeweiligen Anbieter, nach dessen Bedingungen.</li>
        <li>Nutze Lenzo nicht, um Schadcode zu erstellen, fremde Systeme anzugreifen, Grenzen zu umgehen oder den
          Dienst zu überlasten.</li>
        <li>Schreib keine Geheimnisse in Aufträge. Schlüssel gehören nur in das dafür vorgesehene Feld bei
          «Einrichten».</li>
      </ul>

      <h2>Grenzen</h2>
      <p>Für eingeladene Konten gelten Grenzen, zurzeit höchstens 10 Repos, 5 Jobs, 20 Läufe pro Tag und 2 Läufe
        gleichzeitig. Die Grenzen können sich in der Testphase ändern. Bezahlte Pläne gibt es noch nicht. Kommen
        sie, siehst du den Preis, bevor etwas kostet.</p>

      <h2>Verfügbarkeit</h2>
      <p>Lenzo wird ohne Zusage einer bestimmten Verfügbarkeit oder Funktion angeboten. Ausfälle, Fehler und
        Änderungen am Dienst sind in der Testphase möglich.</p>

      <h2>Haftung</h2>
      <p>Soweit gesetzlich zulässig, ist die Haftung für Schäden aus der Nutzung von Lenzo ausgeschlossen,
        insbesondere für fehlerhafte Code-Änderungen, die du übernommen hast, für Kosten bei KI-Anbietern und
        für Datenverlust. Unberührt bleibt die Haftung für vorsätzlich oder grobfahrlässig verursachte Schäden.</p>

      <h2>Daten</h2>
      <p>Welche Daten Lenzo verarbeitet, steht in der <a href="/datenschutz">Datenschutzerklärung</a>.</p>

      <h2>Änderungen</h2>
      <p>Diese Bedingungen können angepasst werden. Wesentliche Änderungen kündigen wir im Dashboard oder per
        E-Mail an.</p>

      <h2>Recht und Gerichtsstand</h2>
      <p>Es gilt Schweizer Recht. Gerichtsstand ist der Wohnsitz des Anbieters, soweit das Gesetz nichts anderes
        zwingend vorschreibt.</p>
    </>
  );
}

export function Legal({ page }: { page: LegalPage }) {
  const theme = useLocalTheme();
  useEffect(() => { document.title = `${{ impressum: "Impressum", datenschutz: "Datenschutz", nutzungsbedingungen: "Nutzungsbedingungen" }[page]} · Lenzo`; }, [page]);
  return (
    <div className="lp lp-legal">
      <header className="lp-bar">
        <div className="lp-wrap lp-bar__inner">
          <a href="/" className="lp-bar__brand" aria-label="Lenzo, Startseite"><Wordmark /></a>
          <div className="lp-legal__nav">
            <a href="/impressum" aria-current={page === "impressum" ? "page" : undefined}>Impressum</a>
            <a href="/datenschutz" aria-current={page === "datenschutz" ? "page" : undefined}>Datenschutz</a>
            <a href="/nutzungsbedingungen" aria-current={page === "nutzungsbedingungen" ? "page" : undefined}>Bedingungen</a>
            <ThemeButton resolved={theme.resolved} onToggle={theme.toggle} />
          </div>
        </div>
      </header>
      <main className="lp-wrap lp-legal__body">
        <article>
          {page === "impressum" ? <Impressum /> : page === "datenschutz" ? <Datenschutz /> : <Nutzungsbedingungen />}
          <p className="lp-legal__date">Stand: {LEGAL_DATE}</p>
        </article>
      </main>
    </div>
  );
}
