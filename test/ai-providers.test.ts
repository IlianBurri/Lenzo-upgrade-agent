// KI-Anbieter ohne Netz: fetch ist ersetzt, geprüft werden Anfrageformat und Ersatz-Kette.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AllProvidersBusy, generateWithFallback, geminiProvider, openAICompatProvider, providersFromEnv,
  ProviderError, type AIProvider,
} from "../src/ai/providers.js";

const MESSAGES = [{ role: "system" as const, content: "Sei kurz." }, { role: "user" as const, content: "Hallo" }];

function fakeFetch(status: number, body: unknown, seen: { url: string; init: RequestInit }[] = []) {
  return (async (url: string, init: RequestInit) => {
    seen.push({ url, init });
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
}

const stub = (name: string, outcome: "ok" | number): AIProvider & { calls: number } => {
  const p = {
    name, model: `${name}-model`, calls: 0,
    async generate() {
      p.calls++;
      if (outcome === "ok") return { text: `von ${name}`, provider: name, model: p.model, tokensIn: 3, tokensOut: 2 };
      throw new ProviderError(name, outcome, `${name}: HTTP ${outcome}`, outcome === 429 || outcome >= 500);
    },
  };
  return p;
};

test("Gemini: Systemtext getrennt, Schlüssel im Header, Tokens aus usageMetadata", async () => {
  const seen: { url: string; init: RequestInit }[] = [];
  const gemini = geminiProvider("g-key", "gemini-3.6-flash", fakeFetch(200, {
    candidates: [{ content: { parts: [{ text: "Antwort" }] } }],
    usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 4 },
  }, seen));
  const r = await gemini.generate(MESSAGES);
  assert.deepEqual(r, { text: "Antwort", provider: "gemini", model: "gemini-3.6-flash", tokensIn: 12, tokensOut: 4 });
  assert.match(seen[0].url, /models\/gemini-3\.6-flash:generateContent$/);
  assert.equal((seen[0].init.headers as Record<string, string>)["x-goog-api-key"], "g-key");
  assert.ok(!seen[0].url.includes("g-key"), "Schlüssel nie in der URL");
  const body = JSON.parse(String(seen[0].init.body));
  assert.equal(body.systemInstruction.parts[0].text, "Sei kurz.");
  assert.deepEqual(body.contents, [{ role: "user", parts: [{ text: "Hallo" }] }]);
});

test("OpenAI-kompatibel: Bearer-Schlüssel, Tokens aus usage", async () => {
  const seen: { url: string; init: RequestInit }[] = [];
  const groq = openAICompatProvider("groq", "https://api.groq.com/openai/v1", "q-key", "llama-3.3-70b-versatile", fakeFetch(200, {
    choices: [{ message: { content: " Antwort " } }], usage: { prompt_tokens: 9, completion_tokens: 3 },
  }, seen));
  const r = await groq.generate(MESSAGES);
  assert.equal(r.text, "Antwort");
  assert.equal(r.tokensIn, 9);
  assert.equal(seen[0].url, "https://api.groq.com/openai/v1/chat/completions");
  assert.equal((seen[0].init.headers as Record<string, string>).Authorization, "Bearer q-key");
});

test("Statuscodes: 429 und 5xx sind wiederholbar, 400 nicht, leere Antwort schon", async () => {
  const make = (status: number, body: unknown = {}) => openAICompatProvider("m", "https://x", "k", "m", fakeFetch(status, body));
  for (const [status, retryable] of [[429, true], [503, true], [400, false]] as const) {
    await assert.rejects(make(status).generate(MESSAGES), (e: ProviderError) => e.status === status && e.retryable === retryable);
  }
  await assert.rejects(make(200, { choices: [] }).generate(MESSAGES), (e: ProviderError) => e.retryable);
});

test("Ersatz-Kette: bei 429 und 5xx kommt der nächste Anbieter dran", async () => {
  const a = stub("gemini", 429), b = stub("groq", 503), c = stub("mistral", "ok");
  const { result, attempts } = await generateWithFallback([a, b, c], MESSAGES);
  assert.equal(result.provider, "mistral");
  assert.deepEqual(attempts.map((x) => x.provider), ["gemini", "groq"]);
  assert.deepEqual([a.calls, b.calls, c.calls], [1, 1, 1]);
});

test("Ersatz-Kette: erster Anbieter klappt, die anderen werden nicht gefragt", async () => {
  const a = stub("gemini", "ok"), b = stub("groq", "ok");
  const { result } = await generateWithFallback([a, b], MESSAGES);
  assert.equal(result.provider, "gemini");
  assert.equal(b.calls, 0);
});

test("Ersatz-Kette: alle ausgefallen gibt AllProvidersBusy mit freundlicher Meldung", async () => {
  await assert.rejects(generateWithFallback([stub("gemini", 429), stub("groq", 500)], MESSAGES), (e: AllProvidersBusy) =>
    e instanceof AllProvidersBusy && e.attempts.length === 2 && /ausgelastet/.test(e.message));
  await assert.rejects(generateWithFallback([], MESSAGES), AllProvidersBusy);
});

test("Ersatz-Kette: nicht wiederholbarer Fehler bricht ab", async () => {
  const b = stub("groq", "ok");
  await assert.rejects(generateWithFallback([stub("gemini", 400), b], MESSAGES), AllProvidersBusy);
  assert.equal(b.calls, 0);
});

test("Umgebung: Reihenfolge aus AI_PROVIDERS, ohne Schlüssel kein Anbieter, Modell überschreibbar", () => {
  const list = providersFromEnv({
    AI_PROVIDERS: "mistral, gemini,unbekannt,groq", GEMINI_API_KEY: "g", MISTRAL_API_KEY: "m", MISTRAL_MODEL: "mistral-medium-latest",
  });
  assert.deepEqual(list.map((p) => `${p.name}:${p.model}`), ["mistral:mistral-medium-latest", "gemini:gemini-3.6-flash"]);
  assert.deepEqual(providersFromEnv({}).length, 0);
});
