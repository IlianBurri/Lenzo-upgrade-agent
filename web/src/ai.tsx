// KI mit Credits (nur in der Cloud): Anzeige in der Kopfzeile, «Auftrag verbessern» und «Plan & Credits».
import { useEffect, useState } from "react";
import { api, CLOUD } from "./api";
import { t } from "./i18n";
import { Icon, useToast } from "./ui";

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

export interface PlanInfo { id: string; label: string; creditsPerMonth: number }
interface UsageRecord { at: string; provider: string; model: string; creditsUsed: number; status: "ok" | "busy" }
interface Usage { credits: Credits; plans: PlanInfo[]; history: UsageRecord[] }

/** Plan eines Kontos setzen (nur Admin). Gilt es dem eigenen Konto, ändert sich auch die Kopfzeile. */
export async function setPlan(userId: string, plan: string, own: boolean) {
  const c = await api.put<Credits>(`/api/admin/plan/${userId}`, { plan });
  if (own) publish(c);
  return c;
}

const resetDate = (c: Credits) => new Date(c.resetAt).toLocaleDateString(undefined, { day: "numeric", month: "long" });

/** «3 Credits übrig · Free» in der Kopfzeile, führt zu «Plan & Credits» in den Einstellungen */
export function CreditsBadge() {
  const credits = useCredits();
  if (!credits?.enabled) return null;
  const empty = credits.creditsLeft <= 0;
  return (
    <a href="#/settings" className={`credits ${empty ? "credits--empty" : ""}`}
      title={t("{n} von {max} Credits übrig. Neue Credits am {date}.", { n: credits.creditsLeft, max: credits.creditsPerMonth, date: resetDate(credits) })}>
      <Icon name="spark" size={14} />
      <span>{t("{n} Credits übrig", { n: credits.creditsLeft })}</span>
      <span className="credits__plan">{credits.planLabel}</span>
    </a>
  );
}

/** Abschnitt in den Einstellungen: Stand, Pläne zum Vergleichen und die letzten Anfragen */
export function PlanCredits({ admin, userId }: { admin: boolean; userId?: string }) {
  const [data, setData] = useState<Usage | null | "off">(null);
  const toast = useToast();
  const load = () => api.get<Usage>("/api/ai/usage").then((d) => { setData(d); publish(d.credits); }, () => setData("off"));
  useEffect(() => { void load(); }, []);

  const choose = async (plan: string) => {
    if (!userId) return;
    try { await setPlan(userId, plan, true); toast(t("Plan geändert")); void load(); }
    catch (err) { toast((err as Error).message, true); }
  };

  let body;
  if (data === null) body = <div className="card-body muted">{t("Lade …")}</div>;
  else if (data === "off" || !data.credits.enabled) body = <div className="card-body muted">{t("Die KI ist auf diesem Server noch nicht eingerichtet.")}</div>;
  else {
    const c = data.credits;
    const share = c.creditsPerMonth ? Math.min(100, (c.creditsLeft / c.creditsPerMonth) * 100) : 0;
    body = (
      <div className="card-body stack plan">
        <div className="plan-now">
          <div className="row">
            <span className="badge blue">{c.planLabel}</span>
            <strong>{t("{n} von {max} Credits übrig", { n: c.creditsLeft, max: c.creditsPerMonth })}</strong>
            <span className="faint small right">{t("Neue Credits am {date}", { date: resetDate(c) })}</span>
          </div>
          <div className={`plan-meter ${c.creditsLeft <= 0 ? "plan-meter--empty" : ""}`} role="meter" aria-valuemin={0}
            aria-valuemax={c.creditsPerMonth} aria-valuenow={c.creditsLeft} aria-label={t("Credits übrig")}>
            <span style={{ width: `${share}%` }} />
          </div>
          <div className="faint small">{t("1 Credit = einmal «Auftrag verbessern». Schlägt die Anfrage fehl, wird nichts abgezogen. Läufe selbst kosten keine Credits, sie laufen mit deinem eigenen Schlüssel.")}</div>
        </div>

        <div className="plan-grid">
          {data.plans.map((p) => {
            const mine = p.id === c.plan;
            return (
              <div key={p.id} className={`plan-card ${mine ? "plan-card--current" : ""}`}>
                <div className="row"><strong>{p.label}</strong>{mine && <span className="badge green right">{t("Dein Plan")}</span>}</div>
                <div className="plan-card__credits">{p.creditsPerMonth}</div>
                <div className="muted small">{t("Credits pro Monat")}</div>
                {!mine && (admin
                  ? <button className="btn sm" onClick={() => choose(p.id)}>{t("Für mich setzen")}</button>
                  // Platzhalter, bis es bezahlte Pläne gibt
                  : <button className="btn sm" disabled title={t("Bald verfügbar")}>{t("Upgrade")}</button>)}
              </div>
            );
          })}
        </div>
        {admin && <div className="faint small">{t("Als Admin setzt du Pläne von Hand: für dich hier, für Eingeladene unter «Freigeschaltete Konten». Bezahlte Upgrades kommen mit Stripe.")}</div>}

        <div>
          <h3 className="plan-sub">{t("Letzte Anfragen")}</h3>
          {data.history.length === 0 ? <div className="muted small">{t("Noch keine. Probier «Auftrag verbessern» bei einem neuen Auftrag.")}</div> : (
            <ul className="plan-history">
              {data.history.map((h, i) => (
                <li key={i}>
                  <span className="faint">{new Date(h.at).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" })}</span>
                  <span>{t("Auftrag verbessern")}</span>
                  {h.provider && <span className="faint small">{h.model ? `${h.provider} · ${h.model}` : h.provider}</span>}
                  {h.status === "ok"
                    ? <span className="badge right">{t("{n} Credit", { n: h.creditsUsed })}</span>
                    : <span className="badge amber right">{t("Fehlgeschlagen, nicht abgezogen")}</span>}
                </li>
              ))}
            </ul>
          )}
          <div className="faint small" style={{ marginTop: 6 }}>{t("Gespeichert werden nur Zeitpunkt, Anbieter und Status, nie der Text deines Auftrags.")}</div>
        </div>
      </div>
    );
  }

  return (
    <section className="card" aria-labelledby="s-plan">
      <div className="card-head"><h2 id="s-plan">{t("Plan & Credits")}</h2></div>
      {body}
    </section>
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
      <div className="faint small">{t("Der Text geht dafür an einen KI-Anbieter (Gemini oder Groq). Im Gratis-Tier kann Google ihn zum Training nutzen, schreib also nichts Geheimes hinein.")}</div>
    </div>
  );
}
