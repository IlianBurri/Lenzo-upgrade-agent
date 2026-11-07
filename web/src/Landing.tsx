// Startseite mit Eingabefeld: Auftrag schreiben, absenden, anmelden, starten.
// Vorläufige Gestaltung. In W2 kommt hier Teds Relvo-Website drumherum.
import { useEffect, useRef, useState } from "react";
import { MAX_TASK_CHARS, saveDraft } from "./draft";

const EXAMPLES = [
  "Aktualisiere three auf die neueste Version und passe den Code an",
  "Fix den Fehler beim Login, wenn das Passwort Sonderzeichen enthält",
  "Füge Tests für die Preisberechnung hinzu",
  "Ersetze moment.js durch date-fns",
];

export function Landing() {
  const [text, setText] = useState("");
  const [example, setExample] = useState(0);
  const field = useRef<HTMLTextAreaElement>(null);

  // Wechselnde Beispiele als Platzhalter, solange nichts eingegeben ist
  useEffect(() => {
    if (text) return;
    const timer = setInterval(() => setExample((i) => (i + 1) % EXAMPLES.length), 3500);
    return () => clearInterval(timer);
  }, [text]);

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const task = text.trim();
    if (!task) { field.current?.focus(); return; }
    saveDraft(task);
    window.location.href = "/app#/auftrag";
  };

  return (
    <main className="landing">
      <div className="landing__inner">
        <a className="landing__brand" href="/app">Relvo</a>
        <h1>Was soll in deinem Repo passieren?</h1>
        <p className="landing__lead">Relvo erledigt es in einem eigenen Branch, prüft es mit deinen Checks und öffnet einen Pull Request. Gemergt wird nur von dir.</p>
        <form className="landing__prompt" onSubmit={submit}>
          <label htmlFor="auftrag" className="visually-hidden">Auftrag an Relvo</label>
          <textarea
            id="auftrag" ref={field} value={text} rows={3} maxLength={MAX_TASK_CHARS}
            placeholder={`${EXAMPLES[example]} …`}
            onChange={(e) => setText(e.target.value)}
            // Enter sendet ab, Umschalt+Enter macht eine neue Zeile
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }}
          />
          <button type="submit" aria-label="Auftrag absenden" disabled={!text.trim()}>↑</button>
        </form>
        <p className="landing__hint">Nach dem Absenden meldest du dich mit GitHub an und wählst das Repo.</p>
      </div>
    </main>
  );
}
