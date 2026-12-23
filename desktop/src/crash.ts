// Absturzschutz: was in den Angaben zum Fehler steht, und ob ein Bereich gleich nochmals ausgefallen ist.
// Anzeige in Boundary.tsx. Lenzo sendet nichts, die Angaben gehen nur in die Zwischenablage, wenn man sie kopiert.

import { redact } from "./redact";

/** Fehlertexte können Inhalte aus Chats oder Dateien enthalten, auch ohne Anführungszeichen («Cannot use 'in' operator to search
 *  for 'a' in Mein Text»). Darum gibt es nur bekannte Sätze der Browser-Engines weiter, sonst nur die Art des Fehlers. */
const KNOWN: [RegExp, (m: RegExpExecArray) => string][] = [
  // Chromium (Windows)
  [/^Cannot (read|set) properties of (undefined|null) \((reading|setting) '([A-Za-z$_]{1,30})'\)$/, (m) => m[0]],
  [/^Cannot (read|set) properties of (undefined|null)/, (m) => m[0]],
  [/^([\w$]{1,40}) is not defined$/, (m) => m[0]],
  // WebKit (Linux): in «evaluating» steht eine Stelle aus Lenzos eigenem Code
  [/^(undefined|null) is not an object \(evaluating '[^'"`\n]{1,80}'\)$/, (m) => m[0]],
  [/^(undefined|null) is not an object/, (m) => m[0]],
  [/^Can't find variable: [\w$]{1,40}$/, (m) => m[0]],
  // Beide: davor kann ein Wert stehen, darum ohne ihn
  [/ is not (a function|iterable|a constructor)\b/, (m) => `… is not ${m[1]}`],
  [/^(Maximum call stack size exceeded|Invalid array length|Invalid time value|Invalid Date)/, (m) => m[0]],
  [/^(Minified React error #\d+|Maximum update depth exceeded|Objects are not valid as a React child|Rendered (?:more|fewer) hooks than)/, (m) => m[0]],
];
export function safeMessage(e: unknown): string {
  if (!(e instanceof Error)) return "Unbekannter Fehler";
  const name = /^\w{1,40}$/.test(e.name) ? e.name : "Error";
  for (const [re, say] of KNOWN) { const m = re.exec(e.message); if (m) return redact(`${name}: ${say(m)}`); }
  return name;
}

/** Namen der Bauteile (von innen nach aussen) und Stellen im Programm, ohne Pfade */
export function places(componentStack: string, stack = ""): string[] {
  const names = componentStack.split("\n").map((l) => /^\s*(?:at\s+)?([A-Z][\w$]*)(?=[\s@(]|$)/.exec(l)?.[1]).filter((n): n is string => !!n && n !== "Boundary").slice(0, 6);
  const spots = [...stack.matchAll(/([\w.-]+\.(?:js|tsx?))(?:\?[^:\s]*)?:(\d+):(\d+)/g)].slice(0, 3).map((m) => `${m[1]}:${m[2]}:${m[3]}`);
  return [names.join(", "), spots.join(", ")].filter(Boolean);
}

export const systemOf = (ua: string) => (/Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "");

export const report = (version: string, ua: string, part: string, e: unknown, componentStack: string) => [
  [`Lenzo ${version}`.trim(), systemOf(ua)].filter(Boolean).join(", "),
  part,
  safeMessage(e),
  ...places(componentStack, e instanceof Error ? e.stack : ""),
].join("\n");

const AGAIN_MS = 60_000;
const last = new Map<string, number>();
/** Ist derselbe Bereich vor weniger als einer Minute schon einmal ausgefallen? Merkt sich den neuen Ausfall. */
export function crashedAgain(part: string, now = Date.now()): boolean {
  const before = last.get(part);
  last.set(part, now);
  return before !== undefined && now - before < AGAIN_MS;
}
