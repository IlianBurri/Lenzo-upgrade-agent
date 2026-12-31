// Anbieter: Claude Code und Codex (lokales CLI, keine Schlüssel nötig) und API-Schlüssel für die Anbieter-APIs.
// Schlüssel werden nur im Schlüsselbund gespeichert. Die Oberfläche bekommt nie den Wert zurück.
import type { AgentKind } from "./agentProfiles";
import { SETUP } from "./agentSwitch";
import { useEffect, useState } from "react";
import { invoke } from "./invoke";
import { ProviderMark } from "./providerLogos";
import { t } from "./i18n";

type CliState = { name: string; installed: boolean; version: string };
const API_PROVIDERS: { id: "anthropic" | "openai" | "openrouter" | "gemini"; label: string; hint: string }[] = [
  { id: "anthropic", label: "Anthropic (Claude)", hint: t("Schlüssel aus der Anthropic-Konsole") },
  { id: "openai", label: "OpenAI", hint: t("Schlüssel aus dem OpenAI-Dashboard") },
  { id: "openrouter", label: "OpenRouter", hint: t("Ein Schlüssel für viele Modelle (openrouter.ai → Keys)") },
  { id: "gemini", label: "Google Gemini", hint: t("Schlüssel aus Google AI Studio") },
];

function ApiKeyRow({ id, label, hint }: { id: "anthropic" | "openai" | "openrouter" | "gemini"; label: string; hint: string }) {
  const [present, setPresent] = useState<boolean | null>(null);
  const [value, setValue] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = () => invoke<boolean>("key_present", { provider: id }).then(setPresent, (e) => setError(String(e)));
  useEffect(() => { void load(); }, [id]);

  const save = async () => {
    setError(""); setMessage("");
    try { await invoke("key_save", { provider: id, key: value }); setValue(""); setMessage("Gespeichert."); await load(); }
    catch (e) { setError(String(e)); }
  };
  const test = async () => {
    setError(""); setMessage("Prüfe…");
    try { setMessage(await invoke<string>("key_test", { provider: id })); }
    catch (e) { setMessage(""); setError(String(e)); }
  };
  const remove = async () => {
    setError(""); setMessage("");
    try { await invoke("key_delete", { provider: id }); setMessage("Entfernt."); await load(); }
    catch (e) { setError(String(e)); }
  };

  return (
    <div className="prov">
      <div className="prov-head"><b className="prov-title"><ProviderMark agent={id} size={24} />{label}</b><span className="muted">{present === null ? "" : present ? "Schlüssel gespeichert" : "kein Schlüssel"}</span></div>
      <p className="muted">{hint}</p>
      <form className="prov-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <input type="password" autoComplete="off" spellCheck={false} placeholder={present ? t("Neuer Schlüssel (ersetzt den alten)") : t("API-Schlüssel einfügen")} value={value} onChange={(e) => setValue(e.target.value)} />
        <button disabled={!value.trim()}>Speichern</button>
      </form>
      <div className="prov-actions">
        <button disabled={!present} onClick={() => void test()}>Prüfen</button>
        <button className="danger" disabled={!present} onClick={() => void remove()}>Entfernen</button>
      </div>
      {message && <p className="ok-msg">{message}</p>}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

/** `keysOnly`: nur die Schlüssel (z. B. in der Einrichtung, wo die CLIs schon oben stehen) */
export function Providers({ keysOnly = false }: { keysOnly?: boolean }) {
  const [cli, setCli] = useState<CliState[]>([]);
  useEffect(() => { invoke<CliState[]>("agent_status").then(setCli, () => setCli([])); }, []);
  const cliLabel: Record<string, string> = { claude: "Claude Code (CLI)", codex: "Codex (CLI)", copilot: "GitHub Copilot (CLI)", opencode: "OpenCode (CLI)" };

  return (
    <div className="providers">
      {!keysOnly && <p className="muted">{t("Entweder das lokale CLI nutzen, das du schon angemeldet hast, oder einen API-Schlüssel hinterlegen. Beides geht nebeneinander.")}</p>}
      {!keysOnly && cli.map((c) => (
        <div key={c.name} className="prov">
          <div className="prov-head"><b className="prov-title"><ProviderMark agent={c.name as AgentKind} size={24} />{cliLabel[c.name] ?? c.name}</b><span className={c.installed ? "agent-state ok" : "muted"}>{c.installed ? (c.version || t("bereit")) : t("nicht gefunden")}</span></div>
          {!c.installed && <p className="muted">{t("Installiere das CLI und melde dich einmal darin an.")} {SETUP[c.name as AgentKind] && <><code>{SETUP[c.name as AgentKind]!.install}</code> <code>{SETUP[c.name as AgentKind]!.login}</code></>}</p>}
        </div>
      ))}
      {API_PROVIDERS.map((p) => <ApiKeyRow key={p.id} id={p.id} label={`${p.label} (API)`} hint={p.hint} />)}
      <div className="prov">
        <div className="prov-head"><b className="prov-title"><ProviderMark agent="ollama" size={24} />{t("Ollama (lokal)")}</b><span className="muted">{t("kein Schlüssel nötig")}</span></div>
        <p className="muted">{t("Läuft auf deinem Rechner (http://localhost:11434). Modell mit «ollama pull» laden und im Agenten eintragen. Für Werkzeuge braucht es ein Modell, das Tool-Aufrufe kann.")}</p>
      </div>
    </div>
  );
}
