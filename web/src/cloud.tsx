// Anmeldung für den Betrieb auf Vercel. Wird nur geladen, wenn
// VITE_CLERK_PUBLISHABLE_KEY gesetzt ist, die lokale Oberfläche braucht Clerk nicht.
import { useEffect, useState, type ReactNode } from "react";
import { ClerkProvider, SignIn, UserButton, useAuth, useClerk } from "@clerk/react";
import { api, setAuthToken } from "./api";
import { clearDraft, readDraft } from "./draft";
import { t } from "./i18n";
import { Clouds, Mascot, Wordmark } from "./landing/art";
import "./landing.css";

/** Clerk-Box in den Farben der Startseite */
const APPEARANCE = {
  variables: {
    colorPrimary: "#2b63ca",
    colorText: "#1c1f26",
    colorTextSecondary: "#595b67",
    colorBackground: "#ffffff",
    colorInputBackground: "#ffffff",
    borderRadius: "12px",
    fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, "Segoe UI", Roboto, sans-serif',
  },
  elements: {
    cardBox: { borderRadius: "24px", boxShadow: "0 14px 38px rgba(37, 60, 89, 0.16), 0 0 0 1px rgba(11, 18, 32, 0.06)" },
    headerTitle: { fontWeight: 600, letterSpacing: "-0.42px", fontSize: "21px" },
    formButtonPrimary: { background: "#0b1220", borderRadius: "999px", boxShadow: "none", textTransform: "none", fontWeight: 600 },
    socialButtonsBlockButton: { borderRadius: "999px" },
  },
};

/** Himmel, Wolken und Maskottchen wie im Hero der Startseite, darin die Anmeldung */
function AuthScene({ children }: { children: ReactNode }) {
  return (
    <div className="lp lp-auth">
      <Clouds />
      <main className="lp-auth__inner">
        <a href="/" className="lp-auth__brand" aria-label="Relvo, Startseite"><Wordmark /></a>
        <Mascot />
        {children}
      </main>
    </div>
  );
}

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
  if (!isSignedIn) return <AuthScene><SignIn routing="hash" appearance={APPEARANCE} /></AuthScene>;
  if (state === "checking") return null;
  if (state === "waitlist" || state === "denied") {
    const waitlist = state === "waitlist";
    return (
      <AuthScene>
        <div className="lp-auth__card">
          <h1>{waitlist ? t("Du stehst auf der Warteliste") : t("Kein Zugriff")}</h1>
          <p>{waitlist
            ? t("Relvo ist gerade nur auf Einladung offen. Dein Konto und dein Auftrag sind gespeichert. Sobald du freigeschaltet bist, bekommst du Bescheid.")
            : t("Dieses Konto darf Relvo nicht benutzen. Melde dich mit dem GitHub-Konto an, das als Besitzer eingetragen ist.")}</p>
          <button className="lp-btn lp-btn--secondary" onClick={() => signOut()}>{t("Abmelden")}</button>
        </div>
      </AuthScene>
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
