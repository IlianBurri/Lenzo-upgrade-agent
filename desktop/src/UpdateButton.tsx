// Update per Knopfdruck: prüft beim Start und alle 6 Stunden bei lenzo.fun, ob es eine neue Version gibt.
// Nur mit verbundenem Lenzo-Konto, weil die Installer nur für zugelassene Konten bereitstehen.
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { check } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { ArrowDownCircle, LoaderCircle } from "lucide-react";

const EVERY = 6 * 3600 * 1000;

async function findUpdate() {
  const auth = await invoke<string | null>("lenzo_auth");
  return auth ? check({ headers: { Authorization: auth } }) : null;
}

/** `compact`: für die Statusleiste, Fehler stehen dann im Tooltip statt darunter */
export function UpdateButton({ connected, compact }: { connected: boolean | null; compact?: boolean }) {
  const [version, setVersion] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!connected) return;
    const look = () => findUpdate().then((u) => setVersion(u?.version ?? ""), () => undefined);
    void look();
    const id = setInterval(look, EVERY);
    return () => clearInterval(id);
  }, [connected]);

  // Der Download-Link von GitHub gilt nur Minuten, darum direkt vor dem Laden neu fragen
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
      title={state === "error" ? `Update hat nicht geklappt. ${error}` : `Lenzo ${version} installieren und neu starten`}>
      {state === "loading" ? <LoaderCircle size={13} className="spin" aria-hidden="true" /> : <ArrowDownCircle size={13} aria-hidden="true" />}
      {state === "loading" ? "Update läuft …" : state === "error" ? "Update fehlgeschlagen" : `Update ${version}`}
    </button>
  );
  return (
    <div className="update-box">
      <button className="update-btn" disabled={state === "loading"} onClick={() => void install()} title={error || `Lenzo ${version} installieren und neu starten`}>
        {state === "loading" ? <LoaderCircle size={15} className="spin" aria-hidden="true" /> : <ArrowDownCircle size={15} aria-hidden="true" />}
        <span>{state === "loading" ? "Update läuft …" : `Update auf ${version}`}</span>
      </button>
      {state === "error" && <small className="error" role="alert">Update hat nicht geklappt. {error}</small>}
    </div>
  );
}
