// Anbieter und Modell wählen: Listen kommen vom Server (/api/models).
import { useEffect, useState } from "react";
import { api } from "./api";
import { t } from "./i18n";
import { Segmented } from "./ui";

export type Provider = "claude" | "codex" | "opencode";
interface ModelOption { value: string; label: string; description?: string }
interface ProviderModels { available: boolean; auth: string; models: ModelOption[]; error?: string }
type ModelsResponse = Record<Provider, ProviderModels>;

let cache: Promise<ModelsResponse> | null = null;
export function useModels() {
  const [data, setData] = useState<ModelsResponse | null>(null);
  useEffect(() => {
    cache ??= api.get<ModelsResponse>("/api/models").catch((err) => { cache = null; throw err; });
    cache.then(setData, () => setData(null));
  }, []);
  return data;
}

export const providerName = (p?: string) => (p === "codex" ? "Codex" : p === "opencode" ? "OpenCode" : "Claude");

const CUSTOM = "__custom__";

export function ModelPicker({ provider, model, onChange }: {
  provider: Provider; model: string; onChange: (provider: Provider, model: string) => void;
}) {
  const data = useModels();
  const list = data?.[provider];
  const known = !model || list?.models.some((m) => m.value === model);
  const [custom, setCustom] = useState(!known && !!model);
  useEffect(() => { if (data && !known && model) setCustom(true); }, [data, known, model]);

  const authText = (p: Provider) => {
    const a = data?.[p]?.auth;
    if (p === "claude") return a === "api-key" ? t("API-Key") : a === "oauth-token" ? t("Abo-Token") : t("Claude-Code-Login");
    if (p === "opencode") return t("Schlüssel im Repo (ANTHROPIC_API_KEY oder OPENAI_API_KEY)");
    return a === "api-key" ? t("API-Key") : a === "chatgpt-login" ? t("ChatGPT-Login") : t("nicht angemeldet");
  };

  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="field">
        <span className="label">{t("Anbieter")}</span>
        <Segmented value={provider} onChange={(p) => { setCustom(false); onChange(p, ""); }}
          options={[["claude", "Claude"], ["codex", "Codex"], ["opencode", "OpenCode"]]} />
        {data && <span className="hint">{t("Anmeldung: {a}", { a: authText(provider) })}</span>}
        {data && !list?.available && (
          <div className="note-box">
            {provider === "codex"
              ? t("Codex ist hier nicht angemeldet. Auf dem Server einmal «codex login» ausführen oder OPENAI_API_KEY setzen.")
              : t("Claude-Modelle konnten nicht geladen werden: {e}", { e: list?.error ?? "?" })}
          </div>
        )}
      </div>
      <label className="field">
        <span className="label">{t("Modell")}</span>
        <select value={custom ? CUSTOM : model} onChange={(e) => {
          if (e.target.value === CUSTOM) { setCustom(true); return; }
          setCustom(false); onChange(provider, e.target.value);
        }}>
          <option value="">{provider === "codex" ? t("Codex-Voreinstellung") : provider === "opencode" ? t("OpenCode-Voreinstellung") : t("Standard des Kontos")}</option>
          {list?.models.map((m) => <option key={m.value} value={m.value}>{m.label}{m.description ? `: ${m.description}` : ""}</option>)}
          <option value={CUSTOM}>{t("Eigenes Modell …")}</option>
        </select>
        {!data && <span className="hint">{t("Lade Modelle …")}</span>}
      </label>
      {custom && (
        <label className="field">
          <span className="label">{t("Modellname")}</span>
          <input className="mono" value={model} onChange={(e) => onChange(provider, e.target.value)} placeholder={provider === "codex" ? "gpt-…" : provider === "opencode" ? "anbieter/modell" : "claude-…"} autoFocus />
        </label>
      )}
    </div>
  );
}
