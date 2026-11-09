// Schlüssel für den Agent als GitHub-Secret anlegen, ohne dass Lenzo ihn behält. Der Wert wird
// mit dem öffentlichen Schlüssel des Repos verschlüsselt (libsodium «sealed box», wie GitHub es
// verlangt). Nur GitHub kann ihn wieder entschlüsseln. Lenzo speichert und protokolliert ihn nie.
import { createRequire } from "node:module";
// Das ESM-Paket von libsodium-wrappers 0.7.16 verweist auf eine fehlende Datei, die CommonJS-Fassung geht
const sodium = createRequire(import.meta.url)("libsodium-wrappers") as typeof import("libsodium-wrappers");

/** Diese Namen liest der Lenzo-Workflow (siehe actions.ts) */
export const AGENT_SECRETS = {
  ANTHROPIC_API_KEY: { label: "Anthropic API-Key (Claude)", prefix: "sk-ant-" },
  OPENAI_API_KEY: { label: "OpenAI API-Key (Codex)", prefix: "sk-" },
  CLAUDE_CODE_OAUTH_TOKEN: { label: "Claude-Abo-Token", prefix: "sk-ant-" },
  OPENROUTER_API_KEY: { label: "OpenRouter API-Key (viele Modelle, über OpenCode)", prefix: "sk-or-" },
} as const;

export type AgentSecret = keyof typeof AGENT_SECRETS;
export const isAgentSecret = (v: unknown): v is AgentSecret => typeof v === "string" && Object.hasOwn(AGENT_SECRETS, v);

/** Grobe Plausibilität, damit kein vertippter oder falscher Wert in GitHub landet. Gibt eine Fehlermeldung zurück oder "". */
export function checkSecretValue(name: AgentSecret, value: unknown): string {
  if (typeof value !== "string" || !value.trim()) return "Der Schlüssel fehlt.";
  const v = value.trim();
  if (/\s/.test(v)) return "Der Schlüssel darf keine Leerzeichen enthalten.";
  if (v.length < 20 || v.length > 500) return "Das sieht nicht nach einem gültigen Schlüssel aus.";
  if (!v.startsWith(AGENT_SECRETS[name].prefix)) return `Ein ${AGENT_SECRETS[name].label} beginnt mit «${AGENT_SECRETS[name].prefix}».`;
  return "";
}

/** Verschlüsselt den Wert für GitHub. publicKey kommt base64-codiert von /actions/secrets/public-key. */
export async function sealSecret(value: string, publicKey: string): Promise<string> {
  await sodium.ready;
  const key = sodium.from_base64(publicKey, sodium.base64_variants.ORIGINAL);
  const sealed = sodium.crypto_box_seal(sodium.from_string(value), key);
  return sodium.to_base64(sealed, sodium.base64_variants.ORIGINAL);
}
