// Schlüssel und Passwörter schwärzen, bevor sie irgendwo landen, wo man sie nicht haben will: im Verlauf, im Protokoll,
// in Ergebnissen, die ein Agent an einen anderen weitergibt, in Skills und im Gedächtnis. Feste Regeln, kein Modell:
// ein Prompt kann sie nicht überreden. Desktop-App und Terminal benutzen dieselbe Datei.
//
// Grenze: Claude Code und Codex führen ihre Werkzeuge selbst aus. Was ein Agent in seiner eigenen Sitzung liest,
// sieht sein Modell. Lenzo schwärzt, was es anzeigt, speichert und weitergibt.

export type SecretKind =
  | "privater Schlüssel" | "Anthropic-Schlüssel" | "OpenAI-Schlüssel" | "GitHub-Token" | "AWS-Schlüssel" | "Google-Schlüssel"
  | "Slack-Token" | "Stripe-Schlüssel" | "JWT" | "Bearer-Token" | "Zugangsdaten in Adresse" | "Passwort oder Schlüssel";

const hide = (kind: SecretKind) => `[verborgen: ${kind}]`;

/** Schlüssel mit eigenem, eindeutigem Aussehen */
const TOKENS: [SecretKind, RegExp][] = [
  ["privater Schlüssel", /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g],
  ["Anthropic-Schlüssel", /\bsk-ant-[A-Za-z0-9_-]{20,}/g],
  ["OpenAI-Schlüssel", /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{32,}/g],
  ["GitHub-Token", /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b/g],
  ["GitHub-Token", /\bgithub_pat_[A-Za-z0-9_]{40,}\b/g],
  ["AWS-Schlüssel", /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g],
  ["Google-Schlüssel", /\bAIza[0-9A-Za-z_-]{35}\b/g],
  ["Slack-Token", /\bxox[abprs]-[A-Za-z0-9-]{10,}/g],
  ["Stripe-Schlüssel", /\b[rs]k_live_[A-Za-z0-9]{16,}\b/g],
  ["JWT", /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g],
];

/** Namen, hinter denen ein Wert ein Geheimnis ist: API_KEY=..., "password": "...", client_secret: ... Der Wert endet auch vor einem
    eingebetteten \n, \r oder \t (Text, der als JSON ankommt). */
const ASSIGN = /\b([A-Za-z0-9_.-]*(?:api[_-]?key|secret|token|passw(?:or)?d|pwd|private[_-]?key|access[_-]?key|credential)[A-Za-z0-9_.-]*)(\s*["']?\s*[:=]\s*["']?)((?:(?!\\[nrt])[^\s"'`,;)}\]]){8,})/gi;

const PLACEHOLDER = /^(?:your|<|\$\{|\$\(|\{\{|x{3,}|\*{3,}|\.{3}|…|example|changeme|placeholder|dummy|test|none|null|undefined|process\.env|os\.environ|env\.|\[verborgen)/i;
const IDENT_PATH = /^[A-Za-z_][\w]*(?:\.[A-Za-z_]\w*)+$/;

/** Sieht der Wert nach einem echten Geheimnis aus und nicht nach Platzhalter oder Code? */
function looksSecret(v: string): boolean {
  if (PLACEHOLDER.test(v) || IDENT_PATH.test(v) || /[()]/.test(v)) return false;
  if (/^(.)\1+$/.test(v)) return false;
  return /\d/.test(v) || /[-_!@#$%^&*+/=~]/.test(v) || v.length >= 24;
}

/** Alle Arten von Geheimnissen, die im Text stehen (ohne sie zu verraten) */
export function findSecrets(text: string): SecretKind[] {
  const found = new Set<SecretKind>();
  redact(text, (k) => found.add(k));
  return [...found];
}

/** Text mit geschwärzten Geheimnissen. `onFound` bekommt die Art jedes Treffers. */
export function redact(text: string, onFound?: (kind: SecretKind) => void): string {
  if (!text) return text;
  let out = text;
  const mark = (kind: SecretKind) => { onFound?.(kind); return hide(kind); };
  for (const [kind, re] of TOKENS) out = out.replace(re, () => mark(kind));
  out = out.replace(/\b(Bearer\s+)(?!\[verborgen)[A-Za-z0-9._~+/=-]{20,}/gi, (_m, p: string) => p + mark("Bearer-Token"));
  out = out.replace(/\b([a-z][a-z0-9+.-]*:\/\/[^\s:@/]+:)([^\s@/]{3,})(@)/gi, (m, a: string, pw: string, b: string) => (PLACEHOLDER.test(pw) ? m : a + mark("Zugangsdaten in Adresse") + b));
  out = out.replace(ASSIGN, (m, name: string, sep: string, value: string) => (looksSecret(value) ? name + sep + mark("Passwort oder Schlüssel") : m));
  return out;
}
