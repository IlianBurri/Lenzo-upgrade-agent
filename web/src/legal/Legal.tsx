// Impressum und Datenschutz. Die Texte beschreiben, was Lenzo tatsächlich tut. Sie ersetzen keine
// Rechtsberatung. Angaben zum Betreiber kommen aus operator.ts.
import { useEffect } from "react";
import { ThemeButton, Wordmark } from "../landing/art";
import { useLocalTheme } from "../theme";
import { LEGAL_DATE, OPERATOR } from "./operator";
import "../landing.css";

export type LegalPage = "impressum" | "datenschutz";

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
      <h2>Lizenz und Haftung</h2>
      <p>Lenzo ist kostenlos und Open Source unter der <a href="https://www.apache.org/licenses/LICENSE-2.0">Apache License 2.0</a>.
        Die Software wird ohne Gewähr bereitgestellt, so wie sie ist. Agenten ändern Code nur nach deinen Regeln,
        und in dein Projekt kommt eine Änderung erst, wenn du sie übernimmst. Prüfe sie vorher.</p>
      <p>Für Inhalte verlinkter Seiten sind deren Betreiber verantwortlich.</p>
      <h2>Marken</h2>
      <p>Die gezeigten Logos stammen aus Simple Icons (CC0). Die Marken gehören ihren Inhabern
        und zeigen nur, mit welchen Werkzeugen Lenzo zusammenarbeitet.</p>
    </>
  );
}

function Datenschutz() {
  return (
    <>
      <h1>Datenschutz</h1>
      <p>Kurz: Lenzo sammelt keine Daten über dich. Es gibt keine Konten, keine Formulare, keine Analyse und
        keine Fehlerberichte. Diese Erklärung gilt für die Website lenzo.fun, die Desktop-App und Lenzo im Terminal.</p>

      <h2>Verantwortlich</h2>
      <Operator />

      <h2>Website</h2>
      <p>lenzo.fun läuft bei Vercel Inc. (USA). Wie jeder Webserver protokolliert Vercel technisch jede Anfrage,
        zum Beispiel IP-Adresse, Zeitpunkt und aufgerufene Adresse, und löscht diese Protokolle nach kurzer Zeit.
        Wir werten sie nicht aus. Das gilt auch, wenn du das Installationsskript oder Lenzo im Terminal hier
        herunterlädst. Schriften und Bilder kommen von lenzo.fun selbst, nicht von fremden Servern.</p>
      <p>Die Website setzt keine Cookies. Im Speicher deines Browsers liegt nur deine Wahl zwischen hell und dunkel.</p>
      <p>Wenn du den Download der Desktop-App startest, fragt dein Browser bei GitHub (USA) nach der neuesten Version
        und lädt die Datei von dort. GitHub sieht dabei deine IP-Adresse. Beim blossen Öffnen der Seite passiert das nicht.</p>

      <h2>Desktop-App und Terminal</h2>
      <p>Beide laufen auf deinem Rechner und schicken Lenzo nichts. Projekte, Code, Chats, Einstellungen und
        Schlüssel bleiben bei dir, Schlüssel im Schlüsselbund deines Systems. Die Programme verbinden sich nur mit
        den Diensten, die du selbst einrichtest, und zwar direkt von deinem Rechner aus, zum Beispiel:</p>
      <ul>
        <li>dein KI-Anbieter, etwa Claude Code (Anthropic) oder Codex (OpenAI), mit deinem eigenen Konto,</li>
        <li>GitHub, wenn du dich dort anmeldest, und GitHub Releases für Updates der Desktop-App,</li>
        <li>Telegram, Discord, Slack und andere Werkzeuge, wenn du sie verbindest,</li>
        <li>die Adresse für dein Handy, wenn du eines verbindest. Die Inhalte sind zwischen Handy und Rechner verschlüsselt.
          Wer den Server unter dieser Adresse betreibt, sieht nur, dass sich zwei Geräte verbinden, wann, wie viel und von welcher IP-Adresse.</li>
      </ul>
      <p>Dabei gelten die Datenschutzbestimmungen dieser Dienste. Lenzo sieht davon nichts.</p>

      <h2>Frühere Daten</h2>
      <p>Bis zum 9. Dezember 2026 gab es eine Warteliste und ein Cloud-Dashboard mit Konten. Beides ist geschlossen,
        die dort gespeicherten Daten werden gelöscht. Willst du wissen, was über dich gespeichert war, oder die Löschung
        bestätigt haben, schreib an die oben genannte Adresse.</p>

      <h2>Deine Rechte</h2>
      <p>Du kannst Auskunft verlangen, Berichtigung oder Löschung, und der Verarbeitung widersprechen. Schreib dafür an
        die oben genannte Adresse. Du kannst dich auch beim Eidgenössischen Datenschutz- und Öffentlichkeitsbeauftragten
        (EDÖB) beschweren.</p>
    </>
  );
}

export function Legal({ page }: { page: LegalPage }) {
  const theme = useLocalTheme();
  useEffect(() => { document.title = `${{ impressum: "Impressum", datenschutz: "Datenschutz" }[page]} · Lenzo`; }, [page]);
  return (
    <div className="lp lp-legal">
      <header className="lp-bar">
        <div className="lp-wrap lp-bar__inner">
          <a href="/" className="lp-bar__brand" aria-label="Lenzo, Startseite"><Wordmark /></a>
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
