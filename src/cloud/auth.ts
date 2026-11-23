// Anmeldung über Clerk. Clerk prüft nur, wer jemand ist. Wer Lenzo benutzen darf,
// entscheidet LENZO_OWNER_GITHUB: ohne diese Grenze könnte jeder, der sich
// registriert, Agents auf deine Kosten starten. Fehlt der Wert, kommt niemand rein.
import { createClerkClient, verifyToken } from "@clerk/backend";

export interface Identity { userId: string; login: string; admin?: boolean }

const clerk = () => createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });

/** GitHub-Benutzername eines Clerk-Kontos. Stammt aus der OAuth-Verknüpfung, ist also bestätigt. */
async function githubLogin(userId: string): Promise<string | undefined> {
  const user = await clerk().users.getUser(userId);
  const account = user.externalAccounts.find((a) => a.provider === "oauth_github" || a.provider === "github");
  return account?.username ?? undefined;
}

/** Websites, für die ein Clerk-Token ausgestellt sein darf (Feld azp). Ein Token einer fremden Seite zählt nicht. */
export function authorizedParties(env: Record<string, string | undefined> = process.env): string[] {
  const hosts = [env.VERCEL_PROJECT_PRODUCTION_URL, env.VERCEL_URL, env.VERCEL_BRANCH_URL].filter(Boolean).map((h) => `https://${h}`);
  const local = env.VERCEL_ENV === "production" ? [] : ["http://localhost:5173", "http://localhost:5174"];
  return [...new Set(["https://lenzo.fun", "https://www.lenzo.fun", env.RELVO_PUBLIC_URL, ...hosts, ...local].filter((u): u is string => !!u).map((u) => u.replace(/\/+$/, "")))];
}
const verify = (token: string) => verifyToken(token, { secretKey: process.env.CLERK_SECRET_KEY, authorizedParties: authorizedParties() });

export async function verifyOwner(authorization: string | undefined): Promise<Identity | null> {
  // In Vercel heisst die Variable seit der Umbenennung LENZO_OWNER_GITHUB, der alte Name gilt weiter
  const owner = (process.env.LENZO_OWNER_GITHUB || process.env.RELVO_OWNER_GITHUB)?.trim().toLowerCase();
  const token = authorization?.match(/^Bearer (.+)$/)?.[1];
  if (!owner || !token) return null;
  let userId: string;
  try {
    userId = (await verify(token)).sub;
  } catch {
    return null;
  }
  const login = await githubLogin(userId);
  return login?.toLowerCase() === owner ? { userId, login } : null;
}

export interface SignedIn { userId: string; email: string }

/** Irgendein angemeldetes Konto, ohne Besitzer-Prüfung. Nur für die Warteliste. */
export async function identifyUser(authorization: string | undefined): Promise<SignedIn | null> {
  const token = authorization?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return null;
  try {
    const userId = (await verify(token)).sub;
    const user = await clerk().users.getUser(userId);
    return { userId, email: user.primaryEmailAddress?.emailAddress ?? "" };
  } catch {
    return null;
  }
}

/** GitHub-Token des Kontos, von Clerk verwaltet. Der Agent in der Sandbox bekommt es nie. */
export async function githubToken(userId: string): Promise<string> {
  const { data } = await clerk().users.getUserOauthAccessToken(userId, "github");
  const token = data[0]?.token;
  if (!token) throw new Error("Clerk hat kein GitHub-Token. Bitte einmal ab- und wieder anmelden.");
  return token;
}
