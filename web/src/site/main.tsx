// Einstieg der Startseite: vorgerendert (scripts/prerender.mjs), hier nur noch lebendig gemacht.
// Englisch unter /, Deutsch unter /de, Chinesisch unter /zh. Das Dashboard hat app.html.
import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./site.css";
import type { Lang } from "./copy";
import { Site } from "./Site";

const first = window.location.pathname.split("/")[1];
const lang: Lang = first === "de" || first === "zh" ? first : "en";
// Beim Build setzt das Prerender-Skript lang; im Entwicklungsserver passiert es hier.
document.documentElement.lang = lang;

const root = document.getElementById("root")!;
const app = <StrictMode><Site lang={lang} /></StrictMode>;
if (root.hasChildNodes()) hydrateRoot(root, app);
else createRoot(root).render(app);
