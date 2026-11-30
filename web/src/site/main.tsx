// Einstieg der Startseite: vorgerendert (scripts/prerender.mjs), hier nur noch lebendig gemacht.
// Englisch unter /, Deutsch unter /de. Das Dashboard hat app.html.
import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import "@fontsource-variable/schibsted-grotesk";
import "@fontsource-variable/geist-mono";
import "./site.css";
import { Site } from "./Site";

const lang = window.location.pathname === "/de" || window.location.pathname.startsWith("/de/") ? "de" : "en";
// Beim Build setzt das Prerender-Skript lang; im Entwicklungsserver passiert es hier.
document.documentElement.lang = lang;

const root = document.getElementById("root")!;
const app = <StrictMode><Site lang={lang} /></StrictMode>;
if (root.hasChildNodes()) hydrateRoot(root, app);
else createRoot(root).render(app);
// Fehler-Überwachung (Sentry) erst, wenn der Browser Luft hat, damit die Startseite nicht wartet
(window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 2000)))(() => void import("../monitor").then((m) => m.startMonitoring()));
