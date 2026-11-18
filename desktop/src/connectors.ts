// Katalog der Verbindungen. Alle Adressen am 18.11.2026 geprüft:
// «klick» = Anmeldung im Browser mit Registrierung per Klick (oauth.rs), «offen» = ohne Anmeldung,
// «github» = nutzt deine GitHub-Anmeldung (Einstellungen → GitHub), «lokal» = Programm auf deinem Rechner.
// Nicht drin, weil keine Anmeldung per Klick: Slack, Discord, HubSpot, Box, Asana. Ohne MCP-Server: Shopify, Zoom, Calendly.
import type { McpServer } from "./mcp";

export type Category = "arbeit" | "entwicklung" | "business" | "design" | "wissen" | "werkzeuge";
export type Auth = "klick" | "offen" | "github" | "lokal";

export interface Connector {
  id: string;
  title: string;
  category: Category;
  auth: Auth;
  description: string;
  url?: string;
  /** Für «lokal»: Befehl und Argumente */
  command?: string;
  args?: string[];
  /** Hinweis, der beim Verbinden angezeigt wird */
  warning?: string;
}

export const CATEGORIES: [Category, string][] = [
  ["arbeit", "Arbeit und Notizen"], ["entwicklung", "Entwicklung"], ["business", "Business und Verkauf"],
  ["design", "Design und Medien"], ["wissen", "Wissen und Suche"], ["werkzeuge", "Werkzeuge"],
];

const k = (id: string, title: string, category: Category, url: string, description: string, warning?: string): Connector => ({ id, title, category, auth: "klick", url, description, warning });
const o = (id: string, title: string, category: Category, url: string, description: string): Connector => ({ id, title, category, auth: "offen", url, description });

export const CONNECTORS: Connector[] = [
  // Arbeit und Notizen
  k("notion", "Notion", "arbeit", "https://mcp.notion.com/mcp", "Seiten und Datenbanken lesen und schreiben."),
  k("linear", "Linear", "arbeit", "https://mcp.linear.app/mcp", "Issues und Projekte anlegen und aktualisieren."),
  k("atlassian", "Jira und Confluence", "arbeit", "https://mcp.atlassian.com/v1/mcp", "Tickets in Jira, Seiten in Confluence."),
  k("monday", "monday.com", "arbeit", "https://mcp.monday.com/mcp", "Boards, Aufgaben und Updates."),
  k("clickup", "ClickUp", "arbeit", "https://mcp.clickup.com/mcp", "Aufgaben, Listen und Dokumente."),
  k("airtable", "Airtable", "arbeit", "https://mcp.airtable.com/mcp", "Tabellen und Datensätze."),
  k("todoist", "Todoist", "arbeit", "https://ai.todoist.net/mcp", "Aufgaben und Projekte."),
  k("dropbox", "Dropbox", "arbeit", "https://mcp.dropbox.com/mcp", "Dateien suchen und lesen."),
  k("miro", "Miro", "arbeit", "https://mcp.miro.com/", "Boards lesen und Inhalte anlegen."),
  k("granola", "Granola", "arbeit", "https://mcp.granola.ai/mcp", "Notizen aus deinen Meetings."),
  k("calcom", "Cal.com", "arbeit", "https://mcp.cal.com/mcp", "Termine und Buchungen."),
  k("supermemory", "Supermemory", "arbeit", "https://mcp.supermemory.ai/mcp", "Ein Gedächtnis, das über Apps hinweg mitwandert."),
  // Entwicklung
  { id: "github", title: "GitHub", category: "entwicklung", auth: "github", url: "https://api.githubcopilot.com/mcp/", description: "Issues, Pull Requests, Code und Actions. Nutzt deine GitHub-Anmeldung." },
  k("gitlab", "GitLab", "entwicklung", "https://gitlab.com/api/v4/mcp", "Issues, Merge Requests und Pipelines."),
  k("sentry", "Sentry", "entwicklung", "https://mcp.sentry.dev/mcp", "Fehler aus deiner App eingrenzen."),
  k("vercel", "Vercel", "entwicklung", "https://mcp.vercel.com", "Deployments, Logs und Projekte."),
  k("netlify", "Netlify", "entwicklung", "https://netlify-mcp.netlify.app/mcp", "Seiten, Deploys und Einstellungen."),
  k("cloudflare", "Cloudflare", "entwicklung", "https://bindings.mcp.cloudflare.com/mcp", "Workers, KV, R2 und D1."),
  k("cloudflare-logs", "Cloudflare Logs", "entwicklung", "https://observability.mcp.cloudflare.com/mcp", "Logs und Auswertungen deiner Workers."),
  k("supabase", "Supabase", "entwicklung", "https://mcp.supabase.com/mcp", "Datenbank, Tabellen und Funktionen."),
  k("neon", "Neon", "entwicklung", "https://mcp.neon.tech/mcp", "Postgres-Datenbanken und Branches."),
  k("prisma", "Prisma Postgres", "entwicklung", "https://mcp.prisma.io/mcp", "Datenbanken anlegen und verwalten."),
  k("posthog", "PostHog", "entwicklung", "https://mcp.posthog.com/mcp", "Analysen, Feature Flags, Fehler."),
  k("amplitude", "Amplitude", "entwicklung", "https://mcp.amplitude.com/mcp", "Nutzungsdaten und Diagramme."),
  k("launchdarkly", "LaunchDarkly", "entwicklung", "https://mcp.launchdarkly.com/mcp", "Feature Flags."),
  k("grafana", "Grafana", "entwicklung", "https://mcp.grafana.com/mcp", "Dashboards und Metriken."),
  k("honeycomb", "Honeycomb", "entwicklung", "https://mcp.honeycomb.io/mcp", "Traces und Abfragen."),
  k("semgrep", "Semgrep", "entwicklung", "https://mcp.semgrep.ai/mcp", "Code auf Sicherheitslücken prüfen."),
  k("jam", "Jam", "entwicklung", "https://mcp.jam.dev/mcp", "Fehlerberichte mit Video und Konsole."),
  k("stytch", "Stytch", "entwicklung", "https://mcp.stytch.dev/mcp", "Login und Benutzerverwaltung."),
  // Business und Verkauf
  k("stripe", "Stripe", "business", "https://mcp.stripe.com", "Zahlungen, Kunden und Produkte.", "Echtes Geld: lass «Verbundene Apps» bei den Agenten auf «Fragen»."),
  k("paypal", "PayPal", "business", "https://mcp.paypal.com/mcp", "Rechnungen, Zahlungen und Transaktionen.", "Echtes Geld: lass «Verbundene Apps» bei den Agenten auf «Fragen»."),
  k("square", "Square", "business", "https://mcp.squareup.com/mcp", "Kasse, Bestellungen und Katalog.", "Echtes Geld: lass «Verbundene Apps» bei den Agenten auf «Fragen»."),
  k("ramp", "Ramp", "business", "https://ramp-mcp-remote.ramp.com/mcp", "Ausgaben und Karten auswerten."),
  k("intercom", "Intercom", "business", "https://mcp.intercom.com/mcp", "Kundengespräche und Kontakte."),
  k("attio", "Attio", "business", "https://mcp.attio.com/mcp", "CRM: Firmen, Personen, Deals."),
  k("close", "Close", "business", "https://mcp.close.com/mcp", "CRM für den Verkauf."),
  k("webflow", "Webflow", "business", "https://mcp.webflow.com/mcp", "Websites und CMS-Inhalte."),
  k("wix", "Wix", "business", "https://mcp.wix.com/mcp", "Websites, Shop und Buchungen."),
  k("zapier", "Zapier", "business", "https://mcp.zapier.com/api/mcp/mcp", "Tausende Apps über deine Zaps."),
  k("make", "Make", "business", "https://mcp.make.com", "Szenarien und Automationen."),
  // Design und Medien
  k("figma", "Figma", "design", "https://mcp.figma.com/mcp", "Designs lesen, Komponenten und Variablen."),
  k("canva", "Canva", "design", "https://mcp.canva.com/mcp", "Designs suchen, anlegen und exportieren."),
  k("gamma", "Gamma", "design", "https://mcp.gamma.app/mcp", "Präsentationen und Dokumente erstellen."),
  k("vimeo", "Vimeo", "design", "https://mcp.vimeo.com/mcp", "Videos verwalten."),
  o("huggingface", "Hugging Face", "design", "https://huggingface.co/mcp", "Modelle, Datensätze und Spaces durchsuchen."),
  // Wissen und Suche
  o("context7", "Context7", "wissen", "https://mcp.context7.com/mcp", "Aktuelle Doku zu Libraries, ohne Anmeldung."),
  o("deepwiki", "DeepWiki", "wissen", "https://mcp.deepwiki.com/mcp", "Erklärungen zu öffentlichen GitHub-Repos."),
  o("cloudflare-docs", "Cloudflare Doku", "wissen", "https://docs.mcp.cloudflare.com/mcp", "Doku von Cloudflare durchsuchen."),
  o("exa", "Exa Websuche", "wissen", "https://mcp.exa.ai/mcp", "Websuche und Seiten lesen."),
  k("tavily", "Tavily", "wissen", "https://mcp.tavily.com/mcp", "Websuche für Agenten."),
  k("apify", "Apify", "wissen", "https://mcp.apify.com", "Fertige Scraper für viele Websites."),
  // Werkzeuge auf deinem Rechner
  { id: "playwright", title: "Browser (Playwright)", category: "werkzeuge", auth: "lokal", command: "npx", args: ["-y", "@playwright/mcp@latest"], description: "Der Agent steuert einen eigenen Browser: Seiten öffnen, klicken, testen." },
];

/** Als MCP-Server eintragen */
export function toServer(c: Connector, empty: McpServer): McpServer {
  if (c.auth === "lokal") return { ...empty, name: c.id, kind: "stdio", command: c.command ?? "", args: c.args ?? [] };
  return { ...empty, name: c.id, kind: "http", url: c.url ?? "", oauth: c.auth === "klick", tokenFrom: c.auth === "github" ? "github" : undefined };
}

/** Suche über Titel, Beschreibung und Kategorie */
export function filterConnectors(list: Connector[], query: string, category: Category | "alle"): Connector[] {
  const q = query.trim().toLowerCase();
  return list.filter((c) => (category === "alle" || c.category === category) && (!q || `${c.title} ${c.description} ${c.id}`.toLowerCase().includes(q)));
}
