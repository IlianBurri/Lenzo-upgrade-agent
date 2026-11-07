// KI mit Credits (nur in der Cloud): Anzeige in der Kopfzeile und «Auftrag verbessern».
import { useEffect, useState } from "react";
import { api, CLOUD } from "./api";
import { t } from "./i18n";
import { Icon } from "./ui";

export interface Credits {
  plan: string; planLabel: string; creditsLeft: number; creditsPerMonth: number; resetAt: string; enabled: boolean;
}

// Ein Stand für alle Stellen, die Credits zeigen
let current: Credits | null = null;
const listeners = new Set<(c: Credits | null) => void>();
const publish = (c: Credits | null) => { current = c; listeners.forEach((fn) => fn(c)); };
const refresh = () => api.get<Credits>("/api/ai/credits").then(publish, () => publish(null));

export function useCredits() {
  const [credits, setCredits] = useState(current);
  useEffect(() => {
    listeners.add(setCredits);
    if (CLOUD && !current) void refresh();
    return () => { listeners.delete(setCredits); };
  }, []);
  return credits;
}

const resetDate = (c: Credits) => new Date(c.resetAt).toLocaleDateString(undefined, { day: "numeric", month: "long" });

/** «3 Credits übrig · Free» in der Kopfzeile */
export function CreditsBadge() {
  const credits = useCredits();
  if (!credits?.enabled) return null;
  const empty = credits.creditsLeft <= 0;
  return (
    <span className={`credits ${empty ? "credits--empty" : ""}`}
      title={t("{n} von {max} Credits übrig. Neue Credits am {date}.", { n: credits.creditsLeft, max: credits.creditsPerMonth, date: resetDate(credits) })}>
      <Icon name="spark" size={14} />
      <span>{t("{n} Credits übrig", { n: credits.creditsLeft })}</span>
      <span className="credits__plan">{credits.planLabel}</span>
    </span>
  );
}

/** Knopf unter dem Auftrag: lässt die KI den Text klarer formulieren, mit Rückgängig */
export function ImproveTask({ task, setTask }: { task: string; setTask: (s: string) => void }) {
  const credits = useCredits();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [previous, setPrevious] = useState<string | null>(null);
  if (!credits?.enabled) return null;

  const empty = credits.creditsLeft <= 0;
  const improve = async () => {
    setBusy(true); setError("");
    try {
      const r = await api.post<{ task: string; credits: Credits }>("/api/ai/improve", { task });
      setPrevious(task);
      setTask(r.task);
      publish(r.credits);
    } catch (err) {
      setError((err as Error).message);
      if ((err as { status?: number }).status === 402) void refresh();
    } finally {
      setBusy(false);
    }
  };

  if (empty) {
    return (
      <div className="ai-empty">
        <div>
          <strong>{t("Deine KI-Credits sind für diesen Monat aufgebraucht.")}</strong>
          <div className="muted small">{t("Am {date} gibt es wieder {n} neue. Mit einem grösseren Plan bekommst du mehr.", { date: resetDate(credits), n: credits.creditsPerMonth })}</div>
        </div>
        {/* Platzhalter, bis es bezahlte Pläne gibt */}
        <button className="btn sm" disabled title={t("Bald verfügbar")}>{t("Upgrade")}</button>
      </div>
    );
  }

  return (
    <div className="ai-improve">
      <div className="row">
        <button className="btn sm" onClick={improve} disabled={busy || !task.trim()}>
          {busy ? <span className="spinner" /> : <Icon name="spark" size={14} />} {t("Auftrag verbessern")}
        </button>
        {previous !== null && !busy && (
          <button className="btn sm ghost" onClick={() => { setTask(previous); setPrevious(null); }}>{t("Rückgängig")}</button>
        )}
        <span className="faint small">{t("1 Credit · {n} übrig", { n: credits.creditsLeft })}</span>
      </div>
      {error && <div className="error-box">{error}</div>}
      <div className="faint small">{t("Der Text geht dafür an einen KI-Anbieter (Gemini, Groq oder Mistral). Im Gratis-Tier können sie ihn zum Training nutzen, schreib also nichts Geheimes hinein.")}</div>
    </div>
  );
}
