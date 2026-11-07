// Anmeldung für den Betrieb auf Vercel. Wird nur geladen, wenn
// VITE_CLERK_PUBLISHABLE_KEY gesetzt ist, die lokale Oberfläche braucht Clerk nicht.
import { useEffect, useState, type ReactNode } from "react";
import { ClerkProvider, SignIn, UserButton, useAuth, useClerk } from "@clerk/react";
import { api, setAuthToken } from "./api";
import { clearDraft, readDraft } from "./draft";
import { t } from "./i18n";

function Gate({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const { signOut } = useClerk();
  const [state, setState] = useState<"checking" | "ok" | "waitlist" | "denied">("checking");

  useEffect(() => {
    if (!isSignedIn) return;
    setAuthToken(() => getToken());
    // Nicht zugelassene Konten kommen samt Auftrag auf die Warteliste
    api.get("/api/status").then(() => setState("ok"), () =>
      api.post<{ waitlist?: boolean }>("/api/waitlist", { task: readDraft() ?? "" })
        .then((r) => { if (r.waitlist) { clearDraft(); setState("waitlist"); } else setState("denied"); }, () => setState("denied")));
    const onLogout = () => setState("denied");
    window.addEventListener("relvo:logout", onLogout);
    return () => window.removeEventListener("relvo:logout", onLogout);
  }, [isSignedIn, getToken]);

  if (!isLoaded) return null;
  if (!isSignedIn) return <div className="login"><SignIn routing="hash" /></div>;
  if (state === "checking") return null;
  if (state === "waitlist") {
    return (
      <div className="login">
        <div className="stack" style={{ gap: 12, maxWidth: 420 }}>
          <h1>{t("Du stehst auf der Warteliste")}</h1>
          <p className="muted">{t("Relvo ist gerade nur auf Einladung offen. Dein Konto und dein Auftrag sind gespeichert. Sobald du freigeschaltet bist, bekommst du Bescheid.")}</p>
          <button className="btn" onClick={() => signOut()}>{t("Abmelden")}</button>
        </div>
      </div>
    );
  }
  if (state === "denied") {
    return (
      <div className="login">
        <div className="stack" style={{ gap: 12, maxWidth: 360 }}>
          <h1>{t("Kein Zugriff")}</h1>
          <p className="muted">{t("Dieses Konto darf Relvo nicht benutzen. Melde dich mit dem GitHub-Konto an, das als Besitzer eingetragen ist.")}</p>
          <button className="btn" onClick={() => signOut()}>{t("Abmelden")}</button>
        </div>
      </div>
    );
  }
  return <>{children}</>;
}

export function CloudRoot({ children }: { children: ReactNode }) {
  return (
    <ClerkProvider publishableKey={import.meta.env.VITE_CLERK_PUBLISHABLE_KEY}>
      <Gate>{children}</Gate>
    </ClerkProvider>
  );
}

export { UserButton };
