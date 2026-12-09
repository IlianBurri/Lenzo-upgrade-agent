// Eigene Seite für Impressum und Datenschutz auf lenzo.fun (legal.html), unabhängig vom lokalen Dashboard
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/geist";
import "../tokens.css";
import "../styles.css";
import { Legal, type LegalPage } from "./Legal";

const page: LegalPage = window.location.pathname.replace(/\/$/, "") === "/datenschutz" ? "datenschutz" : "impressum";
createRoot(document.getElementById("root")!).render(<StrictMode><Legal page={page} /></StrictMode>);
