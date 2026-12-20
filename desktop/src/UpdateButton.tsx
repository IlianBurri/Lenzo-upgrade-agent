// Update per Knopfdruck: prüft beim Start und alle 6 Stunden in den GitHub-Releases von Lenzo, ob es eine neue
// Version gibt (latest.json, signiert). Ohne Konto und ohne Lenzo-Server.
import { useEffect, useState } from "react";
import { check } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { ArrowDownCircle, LoaderCircle } from "lucide-react";
import { t } from "./i18n";

const EVERY = 6 * 3600 * 1000;

const findUpdate = () => check();

/** `compact`: für die Statusleiste, Fehler stehen dann im Tooltip statt darunter */
export function UpdateButton({ compact }: { compact?: boolean }) {
  const [version, setVersion] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [error, setError] = useState("");

  useEffect(() => {
    const look = () => findUpdate().then((u) => setVersion(u?.version ?? ""), () => undefined);
    void look();
    const id = setInterval(look, EVERY);
    return () => clearInterval(id);
  }, []);

  // Direkt vor dem Laden neu fragen, falls inzwischen eine noch neuere Version da ist
  const install = async () => {
    setState("loading");
    setError("");
    try {
      const u = await findUpdate();
      if (!u) { setVersion(""); setState("idle"); return; }
      await u.downloadAndInstall();
      await relaunch();
    } catch (e) {
      setError(String(e));
      setState("error");
    }
  };

  if (!version) return null;
  if (compact) return (
    <button className={`sb-item sb-update${state === "error" ? " sb-alert" : ""}`} disabled={state === "loading"} onClick={() => void install()}
      title={state === "error" ? `${t("Update hat nicht geklappt.")} ${error}` : t("Lenzo {version} installieren und neu starten", { version })}>
      {state === "loading" ? <LoaderCircle size={13} className="spin" aria-hidden="true" /> : <ArrowDownCircle size={13} aria-hidden="true" />}
      {state === "loading" ? t("Update läuft …") : state === "error" ? t("Update fehlgeschlagen") : `Update ${version}`}
    </button>
  );
  return (
    <div className="update-box">
      <button className="update-btn" disabled={state === "loading"} onClick={() => void install()} title={error || t("Lenzo {version} installieren und neu starten", { version })}>
        {state === "loading" ? <LoaderCircle size={15} className="spin" aria-hidden="true" /> : <ArrowDownCircle size={15} aria-hidden="true" />}
        <span>{state === "loading" ? t("Update läuft …") : t("Update auf {version}", { version })}</span>
      </button>
      {state === "error" && <small className="error" role="alert">{t("Update hat nicht geklappt.")} {error}</small>}
    </div>
  );
}
