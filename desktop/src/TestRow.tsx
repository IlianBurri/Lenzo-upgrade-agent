// Zeile auf der Karte zum Übernehmen: ein anderer Agent testet die App (läuft, Ergebnis mit Bildern)
import { useEffect, useState } from "react";
import { Check, CircleDashed, LoaderCircle, TriangleAlert, X } from "lucide-react";
import { failed, shotForAgent, testFixPrompt, testFixShown, testShot, testText, type TestStep } from "./tester";
import type { TesterHandle } from "./useTester";
import { t } from "./i18n";

const ICON = { laeuft: LoaderCircle, gut: Check, vorher: TriangleAlert, unklar: CircleDashed } as const;
const MARK = { klappt: Check, fehler: X } as const;

function Shot({ root, agent, step }: { root: string; agent: string; step: TestStep }) {
  const [src, setSrc] = useState("");
  const [big, setBig] = useState(false);
  useEffect(() => {
    let gone = false;
    setSrc("");
    if (step.shot) testShot(root, agent, step.shot).then((s) => { if (!gone) setSrc(s); }, () => {});
    return () => { gone = true; };
  }, [root, agent, step.shot]);
  const Mark = MARK[step.result as keyof typeof MARK] ?? CircleDashed;
  return (
    <figure className={`test-shot is-${step.result}${big ? " big" : ""}`}>
      {src
        ? <button type="button" aria-expanded={big} title={big ? t("Verkleinern") : t("Vergrössern")} onClick={() => setBig(!big)}><img src={src} alt={t("Bild der App: {title}", { title: step.title })} /></button>
        : <span className="test-none muted">{t("Kein Bild")}</span>}
      <figcaption title={step.text}><Mark size={13} aria-label={step.result === "klappt" ? t("Klappt") : step.result === "fehler" ? t("Fehler") : t("Nicht geprüft")} /><span>{step.title}</span></figcaption>
    </figure>
  );
}

export function TestRow({ root, agent, name, busy, tester, onAsk, onAgain }: {
  root: string; agent: string; name: string;
  /** Der Agent arbeitet gerade */
  busy: boolean;
  tester: TesterHandle;
  onAsk: (text: string, shown?: string) => void;
  onAgain: () => void;
}) {
  const { run, running, error } = tester;
  if (!run) return error ? <li className="proof-row is-unklar"><CircleDashed size={15} aria-hidden="true" /><div><b>{t("Test konnte nicht starten")}</b><span className="copy-error" role="alert">{error}</span></div></li> : null;
  const text = testText(run), Icon = ICON[text.look];
  const fix = async () => {
    const pictures = await Promise.all(failed(run).map((s) => (s.shot ? shotForAgent(root, agent, s.shot).catch(() => "") : "")));
    onAsk(testFixPrompt(run, pictures), testFixShown(run));
  };
  const told = run.steps.filter((s) => s.result !== "klappt");
  return (
    <li className={`proof-row is-${text.look}`} aria-live="polite">
      <Icon size={15} aria-hidden="true" className={running ? "spin" : undefined} />
      <div>
        <b>{text.title}</b>
        {text.note && <span className="muted">{text.note}</span>}
        {run.steps.length > 0 && <div className="test-shots">{run.steps.map((s, i) => <Shot key={s.shot ?? i} root={root} agent={agent} step={s} />)}</div>}
        {!running && told.length > 0 && <ul className="proof-list">{told.map((s, i) => <li key={i}><b>{s.title}:</b> {s.text}</li>)}</ul>}
        {error && <span className="copy-error" role="alert">{error}</span>}
        <div className="proof-do">
          {running ? <><button type="button" onClick={tester.show}>{t("Zuschauen")}</button><button type="button" onClick={() => void tester.stop()}>{t("Stoppen")}</button></> : <>
            {failed(run).length > 0 && <button type="button" disabled={busy} onClick={() => void fix()}>{t("{name} beheben lassen", { name })}</button>}
            <button type="button" className="proof-link" onClick={onAgain}>{t("Nochmals testen")}</button>
          </>}
        </div>
      </div>
    </li>
  );
}
