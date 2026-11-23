// Einstieg der Startseite: vorgerendert (scripts/prerender.mjs), hier nur noch lebendig gemacht. Das Dashboard hat app.html.
import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "@fontsource/instrument-serif/400-italic.css";
import "./tokens.css";
import { addDict, setLang } from "./i18n";
import { landingEn } from "./locales/landing-en";
import { Landing } from "./Landing";

addDict("en", landingEn);
if (location.pathname.startsWith("/en")) setLang("en");

const root = document.getElementById("root")!;
const app = <StrictMode><Landing /></StrictMode>;
// Im Entwicklungsserver gibt es kein vorgerendertes HTML
if (root.hasChildNodes()) hydrateRoot(root, app);
else createRoot(root).render(app);
// Erst wenn der Browser Luft hat, damit die Startseite nicht wartet
(window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 2000)))(() => void import("./monitor").then((m) => m.startMonitoring()));
