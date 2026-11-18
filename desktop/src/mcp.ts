// MCP-Server (gespeichert im Rust-Teil, mcp.rs). Der Katalog zum Anklicken steht in connectors.ts.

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
  /** Schlüssel einer anderen Anmeldung benutzen, zurzeit nur "github" */
  tokenFrom?: string;
}

export const OWN_CHAT = "own";

export const emptyServer = (): McpServer => ({ name: "", kind: "stdio", command: "", args: [], url: "", env: {}, headers: {}, enabled: true, agents: [], oauth: false });


/** Namen der eingeschalteten Server, die für diesen Agenten gelten ("" = dein eigener Chat) */
export function serversFor(list: McpServer[], agentId: string): string[] {
  const id = agentId || OWN_CHAT;
  return list.filter((s) => s.enabled && (s.agents.length === 0 || s.agents.includes(id))).map((s) => s.name);
}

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
