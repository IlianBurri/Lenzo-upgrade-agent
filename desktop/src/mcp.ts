// Eigene MCP-Server (gespeichert im Rust-Teil, mcp.rs) und eine kleine Auswahl zum Hinzufügen per Klick.

export interface McpServer {
  name: string;
  kind: "stdio" | "http";
  command: string;
  args: string[];
  url: string;
  env: Record<string, string>;
  headers: Record<string, string>;
  enabled: boolean;
  /** Agenten-IDs, die den Server bekommen. Leer = alle. "own" steht für deinen eigenen Chat ohne Profil. */
  agents: string[];
  /** Anmeldung im Browser (oauth.rs), der Schlüssel liegt im Schlüsselbund */
  oauth?: boolean;
}

export const OWN_CHAT = "own";

export const emptyServer = (): McpServer => ({ name: "", kind: "stdio", command: "", args: [], url: "", env: {}, headers: {}, enabled: true, agents: [], oauth: false });

/** Dienste, die sich per Klick verbinden lassen (Anmeldung im Browser, MCP-Standard). Alle am 17.11.2026 geprüft. */
export const CONNECTORS: { id: string; title: string; description: string; url: string }[] = [
  { id: "notion", title: "Notion", description: "Seiten und Datenbanken lesen und schreiben, zum Beispiel Notizen, Pläne, Wikis.", url: "https://mcp.notion.com/mcp" },
  { id: "linear", title: "Linear", description: "Issues und Projekte anlegen, lesen und aktualisieren.", url: "https://mcp.linear.app/mcp" },
  { id: "atlassian", title: "Jira und Confluence", description: "Tickets in Jira und Seiten in Confluence (Atlassian).", url: "https://mcp.atlassian.com/v1/mcp" },
  { id: "sentry", title: "Sentry", description: "Fehler aus deiner App ansehen und eingrenzen.", url: "https://mcp.sentry.dev/mcp" },
  { id: "supabase", title: "Supabase", description: "Datenbank, Tabellen und Funktionen deiner Supabase-Projekte.", url: "https://mcp.supabase.com/mcp" },
  { id: "vercel", title: "Vercel", description: "Deployments, Logs und Projekte auf Vercel.", url: "https://mcp.vercel.com" },
  { id: "stripe", title: "Stripe", description: "Zahlungen, Kunden und Produkte. Vorsicht: echtes Geld, Freigaben bleiben an.", url: "https://mcp.stripe.com" },
];

/** Namen der eingeschalteten Server, die für diesen Agenten gelten ("" = dein eigener Chat) */
export function serversFor(list: McpServer[], agentId: string): string[] {
  const id = agentId || OWN_CHAT;
  return list.filter((s) => s.enabled && (s.agents.length === 0 || s.agents.includes(id))).map((s) => s.name);
}

export interface McpTemplate { id: string; title: string; description: string; server: McpServer; needs?: string }

/** Server, die ohne Anmeldung im Browser laufen. Was ein Token braucht, sagt `needs`. */
export const MCP_TEMPLATES: McpTemplate[] = [
  { id: "playwright", title: "Browser (Playwright)", description: "Der Agent steuert einen eigenen Browser: Seiten öffnen, klicken, Formulare testen.",
    server: { ...emptyServer(), name: "playwright", command: "npx", args: ["-y", "@playwright/mcp@latest"] } },
  { id: "context7", title: "Aktuelle Doku (Context7)", description: "Holt aktuelle Dokumentation zu Libraries, damit der Agent nicht mit alten Versionen arbeitet.",
    server: { ...emptyServer(), name: "context7", command: "npx", args: ["-y", "@upstash/context7-mcp"] } },
  { id: "github", title: "GitHub", description: "Issues, Pull Requests und Repos lesen und bearbeiten.", needs: "Ein GitHub-Token (Personal Access Token) im Header Authorization: Bearer …",
    server: { ...emptyServer(), name: "github", kind: "http", url: "https://api.githubcopilot.com/mcp/", headers: { Authorization: "Bearer " } } },
  { id: "filesystem", title: "Weitere Ordner", description: "Gibt dem Agenten Zugriff auf einen Ordner ausserhalb des Projekts.", needs: "Den Pfad des Ordners als letztes Argument.",
    server: { ...emptyServer(), name: "ordner", command: "npx", args: ["-y", "@modelcontextprotocol/server-filesystem", ""] } },
];

/** Prüft, was der Rust-Teil auch prüft, damit Fehler gleich beim Tippen erscheinen */
export function serverProblem(s: McpServer, others: McpServer[]): string {
  if (!/^[a-z0-9_-]{1,40}$/.test(s.name)) return "Name: nur Kleinbuchstaben, Ziffern, - und _.";
  if (s.name === "lenzo") return "«lenzo» ist reserviert.";
  if (others.some((o) => o !== s && o.name === s.name)) return "Diesen Namen gibt es schon.";
  if (s.kind === "stdio" && !s.command.trim()) return "Befehl fehlt.";
  if (s.kind === "stdio" && s.command.startsWith("-")) return "Der Befehl darf nicht mit - beginnen.";
  if (s.kind === "http" && !/^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1))/.test(s.url.trim())) return "Adresse muss mit https:// beginnen.";
  return "";
}
