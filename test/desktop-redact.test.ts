// Schlüssel schwärzen: echte Formen werden erkannt, Platzhalter und normaler Code bleiben stehen.
// Die Testschlüssel werden zur Laufzeit zusammengesetzt, damit hier nichts steht, was wie ein echter Schlüssel aussieht.
import assert from "node:assert/strict";
import { test } from "node:test";
import { findSecrets, redact } from "../desktop/src/redact.ts";

const j = (...p: string[]) => p.join("");
const rnd = (n: number) => "aB3dE5gH7jK9mN1pQ2sT4vW6yZ8cF0".repeat(3).slice(0, n);

const SECRETS: [string, string][] = [
  ["Anthropic-Schlüssel", j("sk-", "ant-", "api03-", rnd(40))],
  ["OpenAI-Schlüssel", j("sk-", "proj-", rnd(40))],
  ["GitHub-Token", j("gh", "p_", rnd(36))],
  ["GitHub-Token", j("github", "_pat_", rnd(50))],
  ["AWS-Schlüssel", j("AK", "IA", "ABCDEFGHIJKLMNOP")],
  ["Google-Schlüssel", j("AI", "za", rnd(35))],
  ["Slack-Token", j("xo", "xb-", "123456789012-abcdefghij")],
  ["Stripe-Schlüssel", j("sk_", "live_", rnd(24))],
  ["JWT", j("ey", "J", "hbGciOiJIUzI1NiJ9.", "ey", "J", "zdWIiOiIxMjM0NTY3ODkwIn0.", "dBjftJeZ4CVPmB92K27uhbUJU1p1r")],
];

test("bekannte Schlüsselformen werden geschwärzt", () => {
  for (const [kind, secret] of SECRETS) {
    const out = redact(`Der Schlüssel ist ${secret} und das war es.`);
    assert.ok(!out.includes(secret), `${kind} blieb stehen`);
    assert.ok(out.includes(`[verborgen: ${kind}]`), `${kind}: ${out}`);
    assert.ok(out.startsWith("Der Schlüssel ist ") && out.endsWith(" und das war es."), "der Text drumherum bleibt");
  }
});

test("privater Schlüssel samt Inhalt, auch wenn das Ende fehlt", () => {
  const body = rnd(60);
  const full = redact(`${j("-----BEGIN ", "RSA PRIVATE KEY-----")}\n${body}\n${j("-----END ", "RSA PRIVATE KEY-----")}\nweiter`);
  assert.equal(full, "[verborgen: privater Schlüssel]\nweiter");
  assert.ok(!redact(`${j("-----BEGIN ", "PRIVATE KEY-----")}\n${body}`).includes(body));
});

test("Zuweisungen: Wert weg, Name bleibt", () => {
  assert.equal(redact("DATABASE_PASSWORD=hunter2hunter2"), "DATABASE_PASSWORD=[verborgen: Passwort oder Schlüssel]");
  assert.equal(redact('{"api_key": "abcd1234efgh5678"}'), '{"api_key": "[verborgen: Passwort oder Schlüssel]"}');
  assert.equal(redact("client_secret: s3cr3t-value-123"), "client_secret: [verborgen: Passwort oder Schlüssel]");
  assert.equal(redact("export STRIPE_TOKEN='tok_9f8e7d6c5b4a'"), "export STRIPE_TOKEN='[verborgen: Passwort oder Schlüssel]'");
});

test("als JSON verpackter Text: der Wert endet vor dem eingebetteten Zeilenumbruch", () => {
  assert.equal(redact('{"inhalt":"DB_PASSWORD=hunter2hunter2\\nnpm run deploy"}'), '{"inhalt":"DB_PASSWORD=[verborgen: Passwort oder Schlüssel]\\nnpm run deploy"}');
});

test("Adressen mit Zugangsdaten und Bearer-Header", () => {
  assert.equal(redact("postgres://admin:Sup3rGeheim@db.example.com:5432/app"), "postgres://admin:[verborgen: Zugangsdaten in Adresse]@db.example.com:5432/app");
  assert.match(redact(`Authorization: Bearer ${rnd(40)}`), /^Authorization: Bearer \[verborgen: Bearer-Token\]$/);
});

test("Platzhalter und normaler Code bleiben unangetastet", () => {
  const harmless = [
    "API_KEY=your-api-key-here", "token = getToken()", "const password = passwordInput;", "secret: options.secret",
    "api_key=${API_KEY}", 'password: "<dein Passwort>"', "TOKEN=xxxxxxxxxxxx", "process.env.API_KEY", "https://example.com/pfad?a=1",
    "git push origin main", "Der Token wird nach 10 Minuten ungültig.", "npm run build -- --token", "sk-learn ist ein Paket",
    "const apiKey = process.env.OPENAI_API_KEY;", "password: string;", "schluessel=changeme-bitte-aendern",
  ];
  for (const s of harmless) assert.equal(redact(s), s, `zu eifrig bei: ${s}`);
});

test("findSecrets nennt die Arten, ohne den Wert zu verraten", () => {
  const kinds = findSecrets(`${SECRETS[0][1]} und DB_PASSWORD=hunter2hunter2`);
  assert.deepEqual(kinds.sort(), ["Anthropic-Schlüssel", "Passwort oder Schlüssel"]);
  assert.deepEqual(findSecrets("nichts Geheimes hier"), []);
});

test("mehrfach schwärzen ändert nichts mehr, leerer Text bleibt leer", () => {
  const once = redact(`x ${SECRETS[2][1]} y`);
  assert.equal(redact(once), once);
  assert.equal(redact(""), "");
});

test("der gespeicherte Chat enthält weder den Rohtext noch Schlüssel aus Antworten", async () => {
  const { packItems } = await import("../desktop/src/chatStore.ts");
  const secret = ["sk", "ant", "api03"].join("-") + "-" + rnd(40);
  const packed = packItems([
    { kind: "user", text: `Mein Schlüssel ist ${secret}` },
    { kind: "assistant", text: `Dein Schlüssel ist ${secret}`, raw: `Dein Schlüssel ist ${secret}`, open: true },
  ]);
  assert.equal(packed[0].text, `Mein Schlüssel ist ${secret}`, "was du selbst schreibst, bleibt");
  assert.ok(!packed[1].text.includes(secret));
  assert.equal("raw" in packed[1], false);
  assert.equal("open" in packed[1], false);
});
