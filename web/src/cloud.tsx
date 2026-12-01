// Anmeldung für den Betrieb auf Vercel. Wird nur geladen, wenn
// VITE_CLERK_PUBLISHABLE_KEY gesetzt ist, die lokale Oberfläche braucht Clerk nicht.
import { useEffect, useState, type ReactNode } from "react";
import { ClerkProvider, SignIn, UserButton, useAuth, useClerk } from "@clerk/react";
import { api, setAuthToken } from "./api";
import { clearDraft, readDraft } from "./draft";
import { t } from "./i18n";
import { Mascot, Mesh, ThemeButton, Wordmark } from "./landing/art";
import { useLocalTheme } from "./theme";
import { Loader } from "./Loader";
import { Onboarding } from "./Onboarding";
import "./landing.css";

/** Clerk-Box in den Farben der Startseite, hell oder dunkel */
const appearance = (dark: boolean) => ({
  variables: {
    colorPrimary: dark ? "#5b8ff0" : "#2b63ca",
    colorText: dark ? "#f5f5f7" : "#1c1f26",
    colorTextSecondary: dark ? "#a1a1aa" : "#595b67",
    colorBackground: dark ? "#2c2c2e" : "#ffffff",
    colorInputBackground: dark ? "#1c1c1e" : "#ffffff",
    colorInputText: dark ? "#f5f5f7" : "#1c1f26",
    colorNeutral: dark ? "#ffffff" : "#000000",
    borderRadius: "12px",
    fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, "Segoe UI", Roboto, sans-serif',
  },
  elements: {
    cardBox: { borderRadius: "24px", boxShadow: "0 14px 38px rgba(37, 60, 89, 0.16), 0 0 0 1px rgba(11, 18, 32, 0.06)" },
    headerTitle: { fontWeight: 600, letterSpacing: "-0.42px", fontSize: "21px" },
    formButtonPrimary: {
      background: dark ? "#d9a866" : "#8a5a14", color: dark ? "#0a0b0f" : "#ffffff",
      borderRadius: "999px", boxShadow: "none", textTransform: "none", fontWeight: 600,
    },
    socialButtonsBlockButton: { borderRadius: "999px" },
  },
});

/** Fliessender Hintergrund und Maskottchen wie im Hero der Startseite, darin die Anmeldung */
function AuthScene({ children }: { children: (dark: boolean) => ReactNode }) {
  const theme = useLocalTheme();
  return (
    <div className="lp lp-auth">
      <Mesh />
      <ThemeButton resolved={theme.resolved} onToggle={theme.toggle} className="lp-theme lp-auth__theme" />
      <main className="lp-auth__inner">
        <a href="/" className="lp-auth__brand" aria-label="Lenzo, Startseite"><Wordmark /></a>
        <Mascot />
        {children(theme.resolved === "dark")}
      </main>
    </div>
  );
}

function Gate({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const { signOut } = useClerk();
  const [state, setState] = useState<"checking" | "onboarding" | "ok" | "waitlist" | "denied">("checking");
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (!isSignedIn) return;
    setAuthToken(() => getToken());
    // Zuerst einmal das Profil einrichten (neue Konten), dann: Zugang oder Warteliste
    const access = () => api.get("/api/status").then(() => setState("ok"), () =>
      // Nicht zugelassene Konten kommen samt Auftrag auf die Warteliste
      api.post<{ waitlist?: boolean }>("/api/waitlist", { task: readDraft() ?? "" })
        .then((r) => { if (r.waitlist) { clearDraft(); setState("waitlist"); } else setState("denied"); }, () => setState("denied")));
    api.get<{ onboardedAt?: string }>("/api/profile").then((p) => (p.onboardedAt ? access() : setState("onboarding")), () => access());
    const onLogout = () => setState("denied");
    window.addEventListener("relvo:logout", onLogout);
    return () => window.removeEventListener("relvo:logout", onLogout);
  }, [isSignedIn, getToken, round]);

  if (!isLoaded) return <Loader label={t("Anmeldung wird geprüft …")} />;
  if (!isSignedIn) return <AuthScene>{(dark) => <SignIn routing="hash" appearance={appearance(dark)} />}</AuthScene>;
  if (state === "checking") return <Loader label={t("Dein Dashboard wird geöffnet …")} />;
  if (state === "onboarding") return <AuthScene>{() => <Onboarding onDone={() => { setState("checking"); setRound((r) => r + 1); }} />}</AuthScene>;
  if (state === "waitlist" || state === "denied") {
    const waitlist = state === "waitlist";
    return (
      <AuthScene>{() => (
        <div className="lp-auth__card">
          <h1>{waitlist ? t("Du stehst auf der Warteliste") : t("Kein Zugriff")}</h1>
          <p>{waitlist
            ? t("Lenzo ist gerade nur auf Einladung offen. Dein Konto und deine Idee sind gespeichert. Sobald du freigeschaltet bist, kommst du mit derselben Anmeldung direkt zu deinem Bauplan.")
            : t("Dieses Konto darf Lenzo nicht benutzen. Melde dich mit dem GitHub-Konto an, das als Besitzer eingetragen ist.")}</p>
          <button className="lp-btn lp-btn--secondary" onClick={() => signOut()}>{t("Abmelden")}</button>
        </div>
      )}</AuthScene>
    );
  }
  return <>{children}</>;
}

/** Eigene Titel in Clerks Masken. Sonst setzt Clerk den Anwendungsnamen aus seinem Dashboard ein. */
const LOCALIZATION = {
  signIn: { start: { title: "Sign in to Lenzo", subtitle: "Welcome back! Please sign in to continue" } },
  signUp: { start: { title: "Create your Lenzo account", subtitle: "Welcome! Please fill in the details to get started." } },
};

/** redirect: wohin es nach der Anmeldung geht, Standard ist das Dashboard (für Lenzo IDE: zurück auf /app/ide-login) */
export function CloudRoot({ children, redirect = "/app" }: { children: ReactNode; redirect?: string }) {
  return (
    <ClerkProvider publishableKey={import.meta.env.VITE_CLERK_PUBLISHABLE_KEY} localization={LOCALIZATION} signInForceRedirectUrl={redirect} signUpForceRedirectUrl={redirect}>
      <Gate>{children}</Gate>
    </ClerkProvider>
  );
}

export { UserButton };

const menuIcon = (d: string) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);

/**
 * Startseite, angemeldet: Profilbild statt «Kostenlos starten». Das Menü führt ins Dashboard, in den Builder
 * und zu den Einstellungen; «Konto verwalten» und «Abmelden» bringt Clerk selbst mit.
 */
function AuthProbe({ onSignedIn }: { onSignedIn: () => void }) {
  const { isLoaded, isSignedIn } = useAuth();
  useEffect(() => { if (isLoaded && isSignedIn) onSignedIn(); }, [isLoaded, isSignedIn, onSignedIn]);
  return null;
}

/** Startseite: Fragt Clerk selbst, ob jemand angemeldet ist, wenn das Cookie allein es noch nicht zeigt */
export function LandingAuthProbe({ onSignedIn }: { onSignedIn: () => void }) {
  return (
    <ClerkProvider publishableKey={import.meta.env.VITE_CLERK_PUBLISHABLE_KEY} localization={LOCALIZATION}>
      <AuthProbe onSignedIn={onSignedIn} />
    </ClerkProvider>
  );
}

export function LandingAccount({ dark }: { dark: boolean }) {
  return (
    <ClerkProvider publishableKey={import.meta.env.VITE_CLERK_PUBLISHABLE_KEY} localization={LOCALIZATION} afterSignOutUrl="/">
      <UserButton appearance={{ ...appearance(dark), elements: { ...appearance(dark).elements, avatarBox: { width: "36px", height: "36px" } } }}>
        <UserButton.MenuItems>
          <UserButton.Link label={t("Zum Dashboard")} href="/app" labelIcon={menuIcon("M3 12l9-8 9 8M5 10v10h14V10")} />
          <UserButton.Link label={t("Builder")} href="/app#/builder" labelIcon={menuIcon("M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z")} />
          <UserButton.Link label={t("Einstellungen")} href="/app#/settings" labelIcon={menuIcon("M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z")} />
        </UserButton.MenuItems>
      </UserButton>
    </ClerkProvider>
  );
}
