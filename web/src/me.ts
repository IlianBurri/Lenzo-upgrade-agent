// Wer ist angemeldet, und ist es der Admin? Nur in der Cloud, einmal pro Seitenaufruf geladen.
import { useEffect, useState } from "react";
import { api, CLOUD } from "./api";

export interface Me {
  userId: string; login: string; admin: boolean;
  /** Grenzen für eingeladene Konten, beim Admin null (siehe src/cloud/limits.ts) */
  limits: { repos: number; jobs: number; runsPerDay: number; maxParallel: number } | null;
}

let cached: Promise<Me | null> | null = null;
const load = () => (cached ??= CLOUD ? api.get<Me>("/api/me").catch(() => null) : Promise.resolve(null));

export function useMe() {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => { void load().then(setMe); }, []);
  return me;
}

/**
 * GitHub mit dem Clerk-Konto verbinden, z. B. nach einer Anmeldung mit Google. Leitet zu GitHub
 * und danach hierher zurück. Klappt das nicht, öffnet sich Clerks Kontoseite mit «Verbundene Konten».
 */
export async function connectGithub() {
  const clerk = (window as unknown as { Clerk?: any }).Clerk;
  if (!clerk?.user) return;
  try {
    const account = await clerk.user.createExternalAccount({ strategy: "oauth_github", redirectUrl: window.location.href });
    const url = account?.verification?.externalVerificationRedirectURL;
    if (url) { window.location.href = String(url); return; }
  } catch { /* z. B. schon verbunden oder nicht erlaubt: dann die Kontoseite */ }
  clerk.openUserProfile?.();
}
