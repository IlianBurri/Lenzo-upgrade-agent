// «Veröffentlichen»: der Befehl des Hosting-Anbieters aus dem Bauplan, ausgeführt im Terminal der App.
// Anmelden und das Projekt verknüpfen macht die Person beim ersten Mal selbst im Terminal. Lenzo speichert dafür nichts.

export interface Deploy { provider: string; command: string }

const PROVIDERS: [RegExp, Deploy][] = [
  [/vercel/i, { provider: "Vercel", command: "npx vercel@latest deploy --prod" }],
  [/netlify/i, { provider: "Netlify", command: "npx netlify-cli@latest deploy --prod" }],
];

/** Hosting aus dem Bauplan, z. B. «Vercel» oder «Vercel und Supabase». null, wenn es keinen passenden Befehl gibt. */
export function deployFor(hosting: string): Deploy | null {
  return PROVIDERS.find(([re]) => re.test(hosting))?.[1] ?? null;
}
