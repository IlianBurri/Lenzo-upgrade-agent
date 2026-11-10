// Hosting-Konto für Vorschau und Veröffentlichung: Der Kunde verbindet sein eigenes Vercel-Konto mit einem Token.
// Die Projekte liegen dann in seinem Konto, die Kosten trägt er selbst.
import { useEffect, useState } from "react";
import { api } from "./api";
import { t } from "./i18n";
import { useToast } from "./ui";

interface HostingStatus { vercel?: { login: string; connectedAt: string } }

// Schritt-für-Schritt-Anleitung beim Anbieter
const VERCEL_TOKENS = "https://vercel.com/account/tokens";
const VERCEL_DOCS = "https://vercel.com/docs/rest-api";

export function HostingConnect() {
  const toast = useToast();
  const [status, setStatus] = useState<HostingStatus | null>(null);
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);

  const load = () => api.get<HostingStatus>("/api/hosting").then(setStatus, () => setStatus({}));
  useEffect(() => { void load(); }, []);

  const connect = async () => {
    setBusy(true);
    try {
      const { login } = await api.put<{ login: string }>("/api/hosting/vercel", { token: token.trim() });
      setToken("");
      toast(t("Vercel ist verbunden als {name}", { name: login }));
      await load();
    } catch (err) {
      toast((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    setBusy(true);
    try {
      await api.del("/api/hosting/vercel");
      toast(t("Vercel ist getrennt"));
      await load();
    } catch (err) {
      toast((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  };

  if (!status) return <div className="card-body muted">{t("Lade …")}</div>;

  if (status.vercel) {
    return (
      <div className="card-body">
        <p>{t("Verbunden mit Vercel als {name}.", { name: status.vercel.login })}</p>
        <p className="muted small">{t("Vorschauen und Veröffentlichungen laufen über dein Konto.")}</p>
        <button className="btn" onClick={disconnect} disabled={busy}>{t("Trennen")}</button>
      </div>
    );
  }

  return (
    <div className="card-body">
      <p className="muted">{t("Lenzo baut die Vorschau in deinem eigenen Vercel-Konto. Die Hosting-Kosten trägst du, Lenzo nicht.")}</p>
      <ol className="muted">
        <li>
          {t("Erstelle auf der Vercel-Seite einen neuen Token.")}{" "}
          <a href={VERCEL_TOKENS} target="_blank" rel="noreferrer">{t("Vercel-Token-Seite öffnen")}</a>
        </li>
        <li>{t("Kopiere den Token und füge ihn unten ein.")}</li>
        <li>
          {t("Unsicher? Die Anleitung von Vercel erklärt es Schritt für Schritt.")}{" "}
          <a href={VERCEL_DOCS} target="_blank" rel="noreferrer">{t("Vercel-Doku")}</a>
        </li>
      </ol>
      <label className="small" htmlFor="hosting-token">{t("Vercel-Token")}</label>
      <input
        id="hosting-token" type="password" autoComplete="off" spellCheck={false}
        value={token} onChange={(e) => setToken(e.target.value)}
      />
      <div>
        <button className="btn primary" onClick={connect} disabled={busy || !token.trim()}>{t("Verbinden")}</button>
      </div>
    </div>
  );
}
