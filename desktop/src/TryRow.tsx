// Zeile «Ausprobieren» auf der Karte zum Übernehmen, unter dem Ergebnis der Tests
import { useState } from "react";
import { Check, CircleAlert, CircleDashed, LoaderCircle, Play } from "lucide-react";
import type { CopyChanges } from "./workCopy";
import { loadRule } from "./proof";
import { tryText } from "./preview";
import { usePreview } from "./usePreview";
import { t } from "./i18n";

const ICON = { ruhig: Play, laeuft: LoaderCircle, gut: Check, fragen: CircleAlert, unklar: CircleDashed } as const;

export function TryRow({ root, agent, name, changes }: { root: string; agent: string; name: string; changes: CopyChanges }) {
  const { before, run, error, ...p } = usePreview(root, agent, changes);
  const [more, setMore] = useState(false);
  const [command, setCommand] = useState<string | null>(null);
  const text = tryText(before, run, changes.tree, name);
  const Icon = ICON[text.look];
  const idle = before.state === "bereit" || before.state === "fehler";
  const busy = before.state === "vorbereiten" || (idle && run?.state === "startet");
  const running = idle && run?.state === "laeuft";
  const edit = () => setCommand(loadRule(root, undefined, "start").own || (before.state === "fragen" ? before.check.command : ""));
  return (
    <li className={`proof-row is-${text.look}`} aria-live="polite">
      <Icon size={15} aria-hidden="true" className={text.look === "laeuft" ? "spin" : undefined} />
      <div>
        <b>{text.title}</b>
        {text.note && <span className="muted">{text.note}</span>}
        {before.state === "fragen" && <pre className="proof-cmd">{before.check.command}{before.check.scripts.map(([n, s]) => `\n  ${n}: ${s}`).join("")}</pre>}
        {error && <span className="copy-error" role="alert">{error}</span>}
        {more && run?.output && <pre className="proof-out" tabIndex={0}>{run.output}</pre>}
        {command !== null ? (
          <form className="proof-edit" onSubmit={(e) => { e.preventDefault(); p.setCommand(command); setCommand(null); }}>
            <input autoFocus value={command} placeholder="npm run dev" aria-label={t("Befehl zum Starten")} onChange={(e) => setCommand(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setCommand(null); } }} />
            <button type="submit">{command.trim() ? t("Speichern und starten") : t("Wieder selbst erkennen")}</button>
            <button type="button" onClick={() => setCommand(null)}>{t("Abbrechen")}</button>
          </form>
        ) : (
          <div className="proof-do">
            {before.state === "fragen" && <><button type="button" onClick={() => p.allow(true)}>{t("In diesem Projekt erlauben")}</button><button type="button" onClick={() => p.allow(false)}>{t("Nur dieses Mal")}</button></>}
            {before.state === "pakete" && <button type="button" onClick={() => void p.start("", true)}>{t("Trotzdem starten")}</button>}
            {running && run.tree !== changes.tree && <button type="button" onClick={() => void p.start()}>{t("Neu starten")}</button>}
            {running && run.url && <button type="button" onClick={() => p.open(run.url!)}>{t("Öffnen")}</button>}
            {(busy || running) && <button type="button" onClick={() => void p.stop()}>{t("Stoppen")}</button>}
            {idle && !busy && !running && <button type="button" onClick={() => void p.start()}>{run || before.state === "fehler" ? t("Nochmals starten") : t("Selbst ausprobieren")}</button>}
            {run?.output && idle && <button type="button" className="proof-link" aria-expanded={more} onClick={() => setMore(!more)}>{more ? t("Ausgabe ausblenden") : t("Ausgabe")}</button>}
            {(before.state === "fragen" || before.state === "keine" || (idle && !busy && !running && (run || before.state === "fehler"))) && <button type="button" className="proof-link" onClick={edit}>{before.state === "keine" ? t("Befehl eintragen") : t("Befehl ändern")}</button>}
          </div>
        )}
      </div>
    </li>
  );
}
