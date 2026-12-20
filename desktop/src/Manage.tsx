// Managen-Tab: veraltete Pakete des Projekts. Ein Klick gibt das Upgrade an den gewählten Agenten (manage-store.ts schreibt den Auftrag).
import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ArrowUpCircle, LoaderCircle, RefreshCw } from "lucide-react";
import { parseOutdated, upgradePrompt, type Bump, type Outdated } from "./manage-store";
import { t } from "./i18n";

const BUMP_LABEL: Record<Bump, string> = { patch: "Patch", minor: "Minor", major: "Major" };
const BUMP_HINT: Record<Bump, string> = { patch: t("Fehlerbehebungen"), minor: t("neue Funktionen"), major: t("Breaking Changes möglich") };

export function Manage({ root, locked, agents, onUpgrade }: {
  root: string; locked: boolean; agents: { id: string; name: string }[];
  onUpgrade: (task: { title: string; prompt: string; agent: string }) => void;
}) {
  const [list, setList] = useState<Outdated[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [agent, setAgent] = useState("");
  const [started, setStarted] = useState<string[]>([]);

  const check = async () => {
    setError("");
    setBusy(true);
    try { setList(parseOutdated(await invoke<string>("pkg_outdated", { dir: root }))); } catch (e) { setError(String(e)); setList(null); } finally { setBusy(false); }
  };
  const upgrade = (p: Outdated) => {
    onUpgrade({ title: `Upgrade ${p.name} auf ${p.latest}`, prompt: upgradePrompt(p), agent });
    setStarted((s) => [...s, p.name]);
  };

  return (
    <div className="jobs manage">
      <h2>Managen</h2>
      <p className="muted">{t("Lenzo prüft, welche Pakete deines Projekts veraltet sind. Ein Klick gibt das Upgrade an deinen Agenten: eigener Branch, Release Notes lesen, Code anpassen, Checks bis alles grün ist. Gepusht wird nichts, das entscheidest du im Git-Reiter.")}</p>
      <div className="manage-bar">
        <button className="primary-btn with-icon" disabled={busy} onClick={() => void check()}>
          {busy ? <LoaderCircle size={14} className="spin" aria-hidden="true" /> : <RefreshCw size={14} aria-hidden="true" />}{list ? t("Nochmal prüfen") : t("Pakete prüfen")}
        </button>
        <label className="manage-agent">Agent
          <select value={agent} onChange={(e) => setAgent(e.target.value)}>
            <option value="">{t("Allgemeiner Chat")}</option>
            {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </label>
      </div>
      {error && <p className="error">{error}</p>}
      {list && list.length === 0 && <p className="ok-msg">{t("Alles aktuell.")}</p>}
      {list && list.length > 0 && (
        <ul className="job-list">
          {list.map((p) => (
            <li key={p.name} className="job job-open">
              <div className="job-head">
                <b>{p.name}</b>
                <span className={`manage-bump bump-${p.bump}`} title={BUMP_HINT[p.bump]}>{BUMP_LABEL[p.bump]}</span>
              </div>
              <span className="muted">{p.current} → {p.latest}{p.wanted !== p.latest && p.wanted !== p.current ? ` ${t("(im erlaubten Bereich bis {version})", { version: p.wanted })}` : ""} · {BUMP_HINT[p.bump]}</span>
              <div className="job-actions">
                <button className="with-icon" disabled={locked || started.includes(p.name)} onClick={() => upgrade(p)}>
                  <ArrowUpCircle size={14} aria-hidden="true" />{started.includes(p.name) ? t("Läuft beim Agenten") : t("Auf {version} anheben", { version: p.latest })}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
