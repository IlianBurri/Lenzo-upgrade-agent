// Anmeldung aus Lenzo IDE: Die IDE öffnet /app/ide-login im Browser. Angemeldet (Clerk, über CloudRoot) bestätigt
// man hier einmal, dann geht ein Code für fünf Minuten zurück an die IDE auf demselben Rechner (127.0.0.1).
// Die IDE tauscht ihn mit ihrem Prüfwert gegen einen eigenen Geräte-Schlüssel. Niemand kopiert einen Schlüssel.
import { useState } from "react";
import { api } from "../api";
import { t } from "../i18n";
import { LogoMark } from "../landing/art";

const params = new URLSearchParams(window.location.search);
const request = {
  challenge: params.get("challenge") ?? "",
  port: Number(params.get("port")),
  state: params.get("state") ?? "",
  device: (params.get("device") ?? "").slice(0, 60),
};
const valid = /^[\w-]{43}$/.test(request.challenge) && Number.isInteger(request.port) && request.port >= 1024 && request.port <= 65535 && /^[\w-]{16,128}$/.test(request.state);

export function IdeLogin() {
  const [state, setState] = useState<"ask" | "busy" | "done" | "cancelled">("ask");
  const [error, setError] = useState("");

  const connect = async () => {
    setState("busy"); setError("");
    try {
      const { redirect } = await api.post<{ redirect: string }>("/api/ide/authorize", request);
      // Nur an den eigenen Rechner zurück, nie an eine andere Adresse
      if (!redirect.startsWith(`http://127.0.0.1:${request.port}/callback?`)) throw new Error(t("Unerwartete Antwort."));
      window.location.href = redirect;
      setState("done");
    } catch (err) {
      setError((err as Error).message);
      setState("ask");
    }
  };

  return (
    <div className="login">
      <div className="card login-card">
        <div className="brand" style={{ height: "auto", padding: 0, marginBottom: 20 }}>
          <LogoMark size={28} /><span>Lenzo</span>
        </div>
        {!valid ? (
          <>
            <h1 style={{ marginBottom: 6 }}>{t("Dieser Link ist ungültig")}</h1>
            <p className="muted small" style={{ margin: 0 }}>{t("Starte die Anmeldung nochmal in Lenzo IDE: Konto-Symbol unten links, dann «Bei Lenzo anmelden».")}</p>
          </>
        ) : state === "done" ? (
          <>
            <h1 style={{ marginBottom: 6 }}>{t("Lenzo IDE ist verbunden")}</h1>
            <p className="muted small" style={{ margin: 0 }}>{t("Du kannst dieses Fenster schliessen und zu Lenzo IDE zurückkehren.")}</p>
          </>
        ) : state === "cancelled" ? (
          <>
            <h1 style={{ marginBottom: 6 }}>{t("Abgebrochen")}</h1>
            <p className="muted small" style={{ margin: 0 }}>{t("Lenzo IDE wurde nicht verbunden. Du kannst dieses Fenster schliessen.")}</p>
          </>
        ) : (
          <>
            <h1 style={{ marginBottom: 6 }}>{t("Lenzo IDE verbinden")}</h1>
            <p className="muted small" style={{ margin: "0 0 18px" }}>
              {request.device ? t("Lenzo IDE auf «{device}» möchte sich mit deinem Konto verbinden.").replace("{device}", request.device) : t("Lenzo IDE möchte sich mit deinem Konto verbinden.")}{" "}
              {t("Deine Agenten sehen dann deinen Bauplan, und später Wissen und Tickets. Du kannst die Verbindung jederzeit in Lenzo IDE oder hier trennen.")}
            </p>
            {error && <div className="error-box" role="alert" style={{ marginBottom: 12 }}>{error}</div>}
            <button className="btn primary" onClick={connect} disabled={state === "busy"} style={{ width: "100%", justifyContent: "center", height: 40 }}>
              {state === "busy" ? <span className="spinner" /> : t("Verbinden")}
            </button>
            <button className="btn" onClick={() => setState("cancelled")} style={{ width: "100%", justifyContent: "center", height: 40, marginTop: 8 }}>{t("Abbrechen")}</button>
          </>
        )}
      </div>
    </div>
  );
}
