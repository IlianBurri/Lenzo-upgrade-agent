// Öffentliche Anleitung unter /docs: was Lenzo kann und wie man es benutzt. Nur beschreiben, was es wirklich gibt.
import { useEffect, type ReactNode } from "react";
import { ThemeButton, Wordmark } from "../landing/art";
import { useLocalTheme } from "../theme";
import { OPERATOR } from "./operator";
import "../landing.css";

const SECTIONS: { id: string; title: string; body: ReactNode }[] = [
  { id: "ueberblick", title: "Überblick", body: <>
    <p>Lenzo hilft dir, ein Software-Projekt zu planen wie ein AI-Engineer und es danach aktuell zu halten.
      Es gibt zwei Teile:</p>
    <ul>
      <li><b>Web (lenzo.fun):</b> die Zentrale. Hier liegt dein Bauplan, hier verwaltest du Repos, Läufe und
        Zeitpläne, und hier lädst du die Desktop-App herunter.</li>
      <li><b>Desktop-App (Windows):</b> dein Arbeitsplatz. Agenten arbeiten direkt in deinen Projektordnern,
        mit deinem eigenen Claude- oder Codex-Abo.</li>
    </ul>
    <p>Lenzo ist zurzeit nur auf Einladung nutzbar. Nach der Anmeldung mit GitHub landest du auf der Warteliste,
      bis dein Konto freigeschaltet ist.</p>
  </> },
  { id: "start", title: "Erste Schritte", body: <>
    <ol>
      <li>Auf <a href="/">lenzo.fun</a> mit GitHub oder Google anmelden. Für den Bauplan reicht Google, zum Managen von Repos verbindest du danach GitHub.</li>
      <li>Sobald dein Konto freigeschaltet ist, öffnet sich die Seite <b>Heute</b>. Dort siehst du, wie weit dein
        Bauplan ist, was gerade läuft, und den Download der Desktop-App.</li>
      <li>Desktop-App herunterladen und installieren (siehe <a href="#desktop">Desktop-App</a>).</li>
      <li>In der App mit GitHub anmelden: ein Klick auf «Mit GitHub anmelden», im Browser «Authorize» bestätigen, fertig.</li>
      <li>Ein neues Projekt anlegen oder einen bestehenden Ordner öffnen.</li>
    </ol>
  </> },
  { id: "bauplan", title: "Bauplan", body: <>
    <p>Im Bauplan entscheidest du Schritt für Schritt, was gebaut wird. Zu jedem Schritt gibt es Knöpfe mit
      Optionen und ein Feld für eigenen Text. Lenzo speichert automatisch.</p>
    <p>Die Schritte: <b>Idee, Problem, Kunden, Plattform, Budget, Aufbau, Stack, Hosting</b>. Am Ende wählst du
      Qualitätsregeln (zum Beispiel UI-Design) und exportierst den Plan.</p>
    <h3>Export für deinen Agenten</h3>
    <ul>
      <li><b>SKILL.md</b> für Claude Code</li>
      <li><b>AGENTS.md</b> für Codex, Cursor und andere Agenten</li>
    </ul>
    <p>Gebaut wird danach mit deinem eigenen Agenten. Er hält sich an die Entscheidungen im Plan und fragt nach,
      wo ein Schritt noch offen ist.</p>
    <h3>Mit KI besprechen</h3>
    <p>Bei jedem Schritt kannst du einen fertigen Text kopieren und in deinen Agenten einfügen. Der Agent schlägt
      dann zwei bis drei Optionen mit Vor- und Nachteilen vor und trägt deine Wahl ein, wenn er über MCP verbunden ist.</p>
  </> },
  { id: "mcp", title: "MCP: Agent mit Lenzo verbinden", body: <>
    <p>Über MCP (Model Context Protocol) holt sich dein Agent den Bauplan direkt bei Lenzo und kann Entscheidungen
      eintragen. Den Schlüssel legst du im Bauplan unter «Skill» an. Er wird nur einmal angezeigt.</p>
    <p>Für Claude Code zeigt Lenzo dir einen fertigen Befehl zum Kopieren. Für andere Agenten gibt es dieselbe
      Verbindung als JSON. Der Server heisst <code>lenzo</code> und bietet zwei Werkzeuge:</p>
    <ul>
      <li><code>get_blueprint</code>: holt den Bauplan als SKILL.md oder AGENTS.md</li>
      <li><code>update_blueprint</code>: trägt eine Entscheidung ein, die du bestätigt hast</li>
    </ul>
    <p>Brauchst du den Schlüssel nicht mehr, löschst du ihn an derselben Stelle. Ein neuer Schlüssel ersetzt den alten.</p>
  </> },
  { id: "desktop", title: "Desktop-App", body: <>
    <h3>Installieren</h3>
    <p>Die App gibt es zurzeit für Windows. Den Installer lädst du angemeldet auf der Seite <b>Heute</b> herunter.
      Unter «Neu in Version …» steht, was sich geändert hat. Für Agenten brauchst du Claude Code oder Codex mit
      deinem eigenen Abo, für «Managen» zusätzlich Node.js.</p>
    <h3>Projekte</h3>
    <p>Ein neues Projekt startet als Entwurf, den Speicherort wählst du später mit «Speichern unter». Bestehende
      Ordner öffnest du direkt oder klonst sie mit «Von GitHub». Mehrere Projekte können gleichzeitig offen sein,
      Strg+Tab wechselt zwischen ihnen.</p>
    <h3>Reiter im Projekt</h3>
    <ul>
      <li><b>Chat:</b> mit Claude Code oder Codex arbeiten, Modell wählen, Dateien anhängen, jederzeit stoppen.</li>
      <li><b>Plan:</b> der Bauplan des Projekts als <code>.lenzo/bauplan.md</code>, per Klick oder mit KI erstellt.</li>
      <li><b>Code:</b> Dateibaum und Editor.</li>
      <li><b>Browser:</b> Seiten öffnen, die du oder der Agent brauchst.</li>
      <li><b>Jobs:</b> Aufträge an Agenten, auch nach Zeitplan (täglich oder wöchentlich).</li>
      <li><b>Managen:</b> veraltete Pakete finden und upgraden lassen (siehe unten).</li>
      <li><b>Git:</b> Änderungen mit Diff, Branches, Commit, Push und Pull Request. Auf <code>main</code> wird nie gepusht.</li>
      <li><b>Terminal</b>, <b>Protokoll</b> (was die Agenten getan haben, mit Kosten) und <b>Gedächtnis</b>
        (was sich Agenten gemerkt haben, sichtbar und löschbar).</li>
      <li><b>Veröffentlichen</b> (Raketen-Knopf oben im Projekt): startet im Terminal den Befehl deines Hosting-Anbieters
        aus dem Bauplan, zurzeit Vercel oder Netlify. Beim ersten Mal meldest du dich dort an und verknüpfst das Projekt.
        Lenzo speichert dafür keine Zugangsdaten.</li>
    </ul>
    <h3>Aufgaben aus dem Bauplan</h3>
    <p>Im Reiter Jobs zerlegt «Aufgaben erstellen» deinen Plan in kleine Schritte und verteilt sie an dein Team.
      «Alle abarbeiten» erledigt eine Aufgabe nach der anderen und hält bei einem Fehler an.</p>
    <h3>Agenten und Rechte</h3>
    <p>Du stellst dir ein Team aus Agenten zusammen, mit Vorlagen, Rolle und Skills. Jeder Agent hat Rechte für
      Dateien, Befehle, Web und Apps: Nein, Fragen oder Ja. Pushen, Veröffentlichen und Löschen fragen immer nach.
      Freigaben erscheinen als Karte im Chat.</p>
  </> },
  { id: "managen", title: "Managen", body: <>
    <h3>In der Desktop-App</h3>
    <p>«Pakete prüfen» zeigt, welche Pakete deines Projekts veraltet sind, eingeteilt in Patch (Fehlerbehebungen),
      Minor (neue Funktionen) und Major (Breaking Changes möglich). Ein Klick gibt das Upgrade an einen Agenten:
      eigener Branch, Release Notes lesen, Code anpassen, Checks laufen lassen, bis alles grün ist. Gepusht wird
      nichts, das entscheidest du im Git-Reiter. Zurzeit geht das nur bei Projekten mit npm.</p>
    <h3>In der Cloud</h3>
    <ol>
      <li>Unter <b>Managen → Repos</b> ein GitHub-Repo hinzufügen.</li>
      <li>«Einrichten» schlägt dir die nötige Workflow-Datei als Pull Request vor. Die Läufe laufen danach in deinen
        eigenen GitHub Actions.</li>
      <li>Einen <b>Lauf</b> starten: Lenzo hebt das Paket auf einem eigenen Branch an, liest die Release Notes,
        passt den Code an und prüft selbst nach, bis zu drei Runden.</li>
      <li>Am Ende steht ein Pull Request. Gemergt wird nur von dir.</li>
    </ol>
    <p>Unter <b>Jobs &amp; Zeitplan</b> laufen Upgrades und freie Aufträge automatisch, unter <b>Läufe</b> siehst du
      jeden Lauf mit Protokoll, Änderungen und Kosten.</p>
  </> },
  { id: "einstellungen", title: "Einstellungen und Nutzung", body: <>
    <ul>
      <li><b>Allgemein:</b> Sprache, Darstellung, Standard-Agent für neue Läufe, Zeitplan pausieren.</li>
      <li><b>Agents:</b> Profile für die Läufe in der Cloud, mit Modell, Anweisungen, erlaubten Werkzeugen und Budget pro Lauf.</li>
      <li><b>Nutzung:</b> Läufe, Tokens und geschätzte Kosten. Mit einem Abo sind die Kosten nur geschätzt.</li>
    </ul>
    <p>In der Desktop-App findest du unter Einstellungen zusätzlich Aussehen, Anbieter, Verbindungen und MCP-Server,
      Skills, Standard-Rechte und Tastenkürzel.</p>
  </> },
  { id: "sicherheit", title: "Sicherheit und Daten", body: <>
    <ul>
      <li>Code ändert Lenzo nur auf eigenen Branches. In der Cloud entsteht immer ein Pull Request, den du selbst mergst.</li>
      <li>Schlüssel und Anmeldungen der Desktop-App liegen in der Windows-Anmeldeinformationsverwaltung, nicht in Dateien.</li>
      <li>Agenten der Desktop-App laufen mit deinem eigenen Abo. Lenzo setzt keine fremden API-Schlüssel ein.</li>
      <li>Was Lenzo im Web speichert und bei welchen Dienstleistern, steht im <a href="/datenschutz">Datenschutz</a>.</li>
    </ul>
  </> },
  { id: "probleme", title: "Häufige Probleme", body: <>
    <dl>
      <dt>Ich lande nach der Anmeldung auf der Warteliste.</dt>
      <dd>Lenzo ist zurzeit nur auf Einladung nutzbar. Sobald dein Konto freigeschaltet ist, kommst du direkt ins Dashboard.</dd>
      <dt>Ich sehe keinen Download.</dt>
      <dd>Der Download erscheint nur angemeldet und mit freigeschaltetem Konto auf der Seite Heute.</dd>
      <dt>Die App sagt «Noch nicht mit GitHub verbunden».</dt>
      <dd>Installiere die neueste Version der App und melde dich noch einmal mit «Mit GitHub anmelden» an.</dd>
      <dt>«npm wurde nicht gefunden» im Reiter Managen.</dt>
      <dd>Installiere Node.js und starte die App neu.</dd>
      <dt>«kein package.json» im Reiter Managen.</dt>
      <dd>Managen geht zurzeit nur bei Node-Projekten. Entwürfe ohne package.json haben noch nichts zu managen.</dd>
      <dt>Der Agent antwortet nicht.</dt>
      <dd>Prüfe, ob Claude Code oder Codex installiert und angemeldet ist, und ob dein Abo noch Kontingent hat.</dd>
    </dl>
  </> },
  { id: "kontakt", title: "Kontakt", body: <>
    <p>Fragen, Fehler oder Wünsche: {OPERATOR.email ? <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a> : "über die Kontaktangabe im Impressum"}.</p>
  </> },
];

export function Docs() {
  const theme = useLocalTheme();
  useEffect(() => { document.title = "Docs · Lenzo"; }, []);
  return (
    <div className="lp lp-legal lp-docs">
      <header className="lp-bar">
        <div className="lp-wrap lp-bar__inner">
          <a href="/" className="lp-bar__brand" aria-label="Lenzo, Startseite"><Wordmark /></a>
          <div className="lp-legal__nav">
            <a href="/docs" aria-current="page">Docs</a>
            <a href="/app">Dashboard</a>
            <ThemeButton resolved={theme.resolved} onToggle={theme.toggle} />
          </div>
        </div>
      </header>
      <main className="lp-wrap lp-legal__body lp-docs__body">
        <nav className="lp-docs__toc" aria-label="Inhalt">
          <ul>{SECTIONS.map((s) => <li key={s.id}><a href={`#${s.id}`}>{s.title}</a></li>)}</ul>
        </nav>
        <article>
          <h1>Docs</h1>
          <p>Wie Lenzo funktioniert, vom ersten Anmelden bis zum Pull Request.</p>
          {SECTIONS.map((s) => <section key={s.id} id={s.id}><h2>{s.title}</h2>{s.body}</section>)}
        </article>
      </main>
    </div>
  );
}
