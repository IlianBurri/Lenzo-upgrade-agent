// Austauschbare KI-Anbieter. Solange es keine zahlenden Kunden gibt, laufen nur Gratis-Tiers:
// Gemini zuerst, Groq und Mistral als Ersatz. Reihenfolge und Modelle kommen aus der Umgebung.
import { AI_LIMITS } from "./plans.js";

export interface AIMessage { role: "system" | "user" | "assistant"; content: string }
export interface AIOptions { maxOutputTokens?: number; temperature?: number; timeoutMs?: number }
export interface AIResult { text: string; provider: string; model: string; tokensIn: number; tokensOut: number }

export interface AIProvider {
  name: string;
  model: string;
  generate(messages: AIMessage[], options?: AIOptions): Promise<AIResult>;
}

/** Fehler eines Anbieters. retryable: der nächste Anbieter in der Kette soll es versuchen. */
export class ProviderError extends Error {
  constructor(public provider: string, public status: number, message: string, public retryable: boolean) {
    super(message);
  }
}

/** Alle Anbieter sind ausgefallen. Nie den Credit abziehen. */
export class AllProvidersBusy extends Error {
  constructor(public attempts: ProviderError[]) {
    super("KI gerade ausgelastet, versuch es gleich nochmal.");
  }
}

// 429 und 5xx laut Vorgabe. Dazu 401/403 (Schlüssel ungültig oder gesperrt), damit ein
// kaputter Schlüssel nicht die ganze Funktion lahmlegt, solange ein anderer Anbieter geht.
const RETRY_STATUS = (status: number) => status === 429 || status >= 500 || status === 401 || status === 403;

type Fetch = typeof fetch;

async function call(name: string, fetchImpl: Fetch, url: string, init: RequestInit, timeoutMs: number) {
  let res: Response;
  try {
    res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    // Netzwerkfehler oder Zeitüberschreitung: wie ein 5xx behandeln
    throw new ProviderError(name, 0, `${name}: ${(err as Error).name === "TimeoutError" ? "Zeitüberschreitung" : "nicht erreichbar"}`, true);
  }
  if (!res.ok) {
    // Den Text der Fehlermeldung nicht weitergeben: er kann Teile der Anfrage enthalten
    throw new ProviderError(name, res.status, `${name}: HTTP ${res.status}`, RETRY_STATUS(res.status));
  }
  return res.json() as Promise<any>;
}

const empty = (name: string) => new ProviderError(name, 200, `${name}: leere Antwort`, true);

/** Google Gemini über die eigene REST-Schnittstelle (generateContent) */
export function geminiProvider(apiKey: string, model: string, fetchImpl: Fetch = fetch): AIProvider {
  const name = "gemini";
  return {
    name, model,
    async generate(messages, o = {}) {
      const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
      const contents = messages.filter((m) => m.role !== "system")
        .map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));
      const data = await call(name, fetchImpl,
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify({
            ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
            contents,
            generationConfig: { maxOutputTokens: o.maxOutputTokens ?? AI_LIMITS.maxOutputTokens, temperature: o.temperature ?? 0.3 },
          }),
        }, o.timeoutMs ?? AI_LIMITS.timeoutMs);
      const text = (data.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("").trim();
      if (!text) throw empty(name);
      return {
        text, provider: name, model,
        tokensIn: data.usageMetadata?.promptTokenCount ?? 0,
        tokensOut: data.usageMetadata?.candidatesTokenCount ?? 0,
      };
    },
  };
}

/** Anbieter mit OpenAI-kompatibler Schnittstelle (Groq, Mistral) */
export function openAICompatProvider(name: string, baseUrl: string, apiKey: string, model: string, fetchImpl: Fetch = fetch): AIProvider {
  return {
    name, model,
    async generate(messages, o = {}) {
      const data = await call(name, fetchImpl, `${baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model, messages,
          max_tokens: o.maxOutputTokens ?? AI_LIMITS.maxOutputTokens,
          temperature: o.temperature ?? 0.3,
        }),
      }, o.timeoutMs ?? AI_LIMITS.timeoutMs);
      const text = String(data.choices?.[0]?.message?.content ?? "").trim();
      if (!text) throw empty(name);
      return { text, provider: name, model, tokensIn: data.usage?.prompt_tokens ?? 0, tokensOut: data.usage?.completion_tokens ?? 0 };
    },
  };
}

/** Bekannte Anbieter. Modelle geprüft am 7.11.2026 in der Doku der Anbieter, per ENV überschreibbar. */
const KNOWN: Record<string, { keyVar: string; modelVar: string; model: string; make: (key: string, model: string, f: Fetch) => AIProvider }> = {
  gemini: { keyVar: "GEMINI_API_KEY", modelVar: "GEMINI_MODEL", model: "gemini-3.6-flash", make: (k, m, f) => geminiProvider(k, m, f) },
  groq: { keyVar: "GROQ_API_KEY", modelVar: "GROQ_MODEL", model: "llama-3.3-70b-versatile",
    make: (k, m, f) => openAICompatProvider("groq", "https://api.groq.com/openai/v1", k, m, f) },
  mistral: { keyVar: "MISTRAL_API_KEY", modelVar: "MISTRAL_MODEL", model: "mistral-small-latest",
    make: (k, m, f) => openAICompatProvider("mistral", "https://api.mistral.ai/v1", k, m, f) },
};

/** Kette aus der Umgebung: AI_PROVIDERS=gemini,groq,mistral. Anbieter ohne Schlüssel fallen weg. */
export function providersFromEnv(env: Record<string, string | undefined>, fetchImpl: Fetch = fetch): AIProvider[] {
  const order = (env.AI_PROVIDERS ?? "gemini,groq,mistral").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  return order.flatMap((name) => {
    const known = KNOWN[name];
    const key = known && env[known.keyVar];
    return known && key ? [known.make(key, env[known.modelVar] || known.model, fetchImpl)] : [];
  });
}

/** Probiert die Anbieter der Reihe nach. Nicht wiederholbare Fehler brechen sofort ab. */
export async function generateWithFallback(providers: AIProvider[], messages: AIMessage[], options?: AIOptions) {
  const attempts: ProviderError[] = [];
  for (const provider of providers) {
    try {
      return { result: await provider.generate(messages, options), attempts };
    } catch (err) {
      const error = err instanceof ProviderError ? err : new ProviderError(provider.name, 0, `${provider.name}: unbekannter Fehler`, true);
      attempts.push(error);
      if (!error.retryable) break;
    }
  }
  throw new AllProvidersBusy(attempts);
}
