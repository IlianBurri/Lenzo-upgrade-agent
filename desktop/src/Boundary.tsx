// Absturzschutz: Fällt ein Bereich bei der Anzeige aus, steht dort eine Erklärung, und der Rest läuft weiter.
// Ohne ihn entfernt React bei einem einzigen Fehler die ganze Oberfläche. Regeln für die Angaben: crash.ts
import { Component, useEffect, useState, type ReactNode } from "react";
import { Copy, TriangleAlert } from "lucide-react";
import { getVersion } from "@tauri-apps/api/app";
import { crashedAgain, report } from "./crash";
import { t } from "./i18n";

interface Props {
  children: ReactNode;
  /** Fester Name für die Angaben und das Zählen, ohne Namen von Personen oder Projekten */
  part: string;
  /** So heisst der Bereich im Satz «… kann gerade nicht angezeigt werden» */
  label: string;
  /** «ganz»: das Fenster selbst. «projekt»: samt Editor und Chats. «leiste»: schmal, der Inhalt darunter behält seinen Platz. */
  kind?: "chat" | "projekt" | "leiste" | "ganz";
  /** Nur fürs Zählen, nie in den Angaben: gleiche Namen in zwei Projekten sind zweierlei */
  scope?: string;
  /** Fenster und Menüs: statt der Erklärung an ihrer Stelle schliesst sie sich und meldet es oben */
  onClose?: (message: string) => void;
  /** Wessen Chat es ist */
  name?: string;
  /** Ändert er sich, versucht Lenzo es von selbst nochmals (z. B. ein anderer Reiter) */
  resetKey?: string;
  /** Neue Sitzung statt der kaputten */
  onNew?: () => void;
  onCrash?: () => void;
}
interface State { error: unknown; failed: boolean; again: boolean; stack: string }
const FINE: State = { error: null, failed: false, again: false, stack: "" };

export class Boundary extends Component<Props, State> {
  state = FINE;
  static getDerivedStateFromError(error: unknown): Partial<State> { return { error, failed: true }; }
  componentDidCatch(_: unknown, info: { componentStack?: string | null }) {
    this.setState({ again: crashedAgain([this.props.part, this.props.scope, this.props.name, this.props.resetKey].join("\n")), stack: info.componentStack ?? "" });
    this.props.onCrash?.();
    this.props.onClose?.(t("{area} kann gerade nicht angezeigt werden", { area: this.props.label }));
  }
  componentDidUpdate(before: Props) { if (this.state.failed && before.resetKey !== this.props.resetKey) this.setState(FINE); }
  render() {
    if (!this.state.failed) return this.props.children;
    if (this.props.onClose) return null;
    return <Crash {...this.props} {...this.state} onRetry={() => this.setState(FINE)} />;
  }
}

function Crash({ part, label, kind, name = "", onNew, error, again, stack, onRetry }: Props & State & { onRetry: () => void }) {
  const [version, setVersion] = useState("");
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState("");
  useEffect(() => { getVersion().then(setVersion, () => {}); }, []);
  const text = report(version, navigator.userAgent, part, error, stack);
  const copy = () => navigator.clipboard.writeText(text).then(() => setCopied(t("Kopiert")), () => { setOpen(true); setCopied(t("Kopieren ging nicht. Markiere den Text und kopiere ihn von Hand.")); });
  const whole = kind === "ganz", stuck = again && !!onNew, details = open || (again && !whole);
  return (
    <div className={`crash${whole ? " whole" : kind === "leiste" ? " slim" : ""}`} role="alert">
      <TriangleAlert size={22} aria-hidden="true" />
      <b>{whole ? t("Lenzo hat ein Problem und muss neu laden") : stuck ? t("{area} lässt sich nicht öffnen", { area: label }) : t("{area} kann gerade nicht angezeigt werden", { area: label })}</b>
      {whole ? <>
        <p>{t("Dein Projekt und die gespeicherten Chats bleiben erhalten. Was du gerade getippt und noch nicht gesendet oder gespeichert hast, kann verloren gehen.")}</p>
        <p>{t("Agenten, die gerade gearbeitet haben, wurden angehalten. Schreib ihnen danach «weiter».")}</p>
      </> : stuck ? <p>{name ? t("Starte eine neue Sitzung mit {name}. Der alte Chat bleibt im Verlauf, und Änderungen bleiben in der Arbeitskopie.", { name }) : t("Starte eine neue Sitzung. Der alte Chat bleibt im Verlauf.")}</p> : <>
        <p>{t("Das ist ein Fehler in Lenzo, nicht in deinem Projekt. Die anderen Bereiche kannst du weiter benutzen.")}</p>
        {kind === "chat" && <p>{name ? t("Hat {name} gerade gearbeitet, wurde die Arbeit angehalten. Schreib danach «weiter».", { name }) : t("Hat der Agent gerade gearbeitet, wurde die Arbeit angehalten. Schreib danach «weiter».")}</p>}
        {kind === "projekt" && <p>{t("Agenten in diesem Projekt wurden angehalten. Was du im Editor noch nicht gespeichert hast, kann verloren gehen.")}</p>}
      </>}
      <div className="crash-do">
        {whole ? <button className="primary-btn" onClick={() => location.reload()}>{t("Lenzo neu laden")}</button>
          : stuck ? <><button className="primary-btn" onClick={onNew}>{t("Neue Sitzung starten")}</button><button onClick={onRetry}>{t("Nochmals versuchen")}</button></>
          : <button className="primary-btn" onClick={onRetry}>{t("Nochmals versuchen")}</button>}
        {whole ? <button onClick={() => void copy()}>{t("Angaben kopieren")}</button>
          : !again && <button aria-expanded={open} onClick={() => setOpen(!open)}>{t("Angaben zum Fehler")}</button>}
      </div>
      {details && <pre className="crash-details">{text}</pre>}
      {details && !whole && <button className="with-icon" onClick={() => void copy()}><Copy size={13} aria-hidden="true" />{t("Angaben kopieren")}</button>}
      {copied && <span className="muted" role="status">{copied}</span>}
      {(details || whole) && <p className="crash-note">{t("Ohne Chattext, Dateien und Schlüssel. Lenzo sendet nichts von selbst.")}</p>}
    </div>
  );
}
