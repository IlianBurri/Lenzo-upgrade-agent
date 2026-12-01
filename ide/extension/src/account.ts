// Lenzo-Konto in Lenzo IDE, freiwillig: Ohne Konto läuft alles ausser den Planungs-Sachen (Bauplan, später Wissen
// und Tickets). Anmelden wie in VS Code über das Konto-Menü: Der Browser öffnet lenzo.fun/app/ide-login, man bestätigt
// dort, und der Code kommt an einen kurzlebigen Empfänger auf 127.0.0.1 zurück. Die IDE tauscht ihn mit ihrem
// Prüfwert (PKCE) gegen einen eigenen Geräte-Schlüssel, der nur im Schlüsselbund liegt (SecretStorage).
import * as vscode from "vscode";
import { createHash, randomBytes } from "node:crypto";
import { createServer, type Server } from "node:http";
import { hostname } from "node:os";
import { STRINGS, langOf } from "./i18n";

const SECRET = "lenzo.session";
const TIMEOUT = 5 * 60_000;

interface Stored { key: string; account: { id: string; label: string } }

export const serverUrl = () => (vscode.workspace.getConfiguration("lenzo").get<string>("serverUrl")?.trim() || "https://lenzo.fun").replace(/\/+$/, "");

const page = (title: string, text: string) => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>
<style>body{font:15px system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;margin:0;background:#0b0c0e;color:#eef0f5}
main{max-width:420px;padding:24px;text-align:center}p{color:#8b90a0}</style></head><body><main><h1>${title}</h1><p>${text}</p></main></body></html>`;

/** Wartet auf genau einen Rücksprung mit dem passenden state, dann ist der Empfänger wieder zu */
function listen(state: string, t: (typeof STRINGS)["en"]): Promise<{ port: number; code: Promise<string>; close: () => void }> {
  return new Promise((resolve, reject) => {
    let done: (code: string) => void = () => {};
    let fail: (e: Error) => void = () => {};
    const code = new Promise<string>((res, rej) => { done = res; fail = rej; });
    const server: Server = createServer((req, res) => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      if (url.pathname !== "/callback") { res.writeHead(404).end(); return; }
      const got = url.searchParams.get("code") ?? "";
      if (url.searchParams.get("state") !== state || !/^[\w-]{20,100}$/.test(got)) {
        res.writeHead(400, { "content-type": "text/html; charset=utf-8" }).end(page(t.signInFailed, t.signInRetry));
        return;
      }
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(page(t.signedInTitle, t.signedInText));
      done(got);
    });
    server.on("error", reject);
    // Nur auf dem eigenen Rechner erreichbar, Port vom System
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (!addr || typeof addr === "string") { reject(new Error("no port")); return; }
      resolve({ port: addr.port, code, close: () => { server.close(); fail(new Error("closed")); } });
    });
  });
}

export class LenzoAuth implements vscode.AuthenticationProvider {
  private emitter = new vscode.EventEmitter<vscode.AuthenticationProviderAuthenticationSessionsChangeEvent>();
  readonly onDidChangeSessions = this.emitter.event;
  private t = STRINGS[langOf(vscode.env.language)];

  constructor(private secrets: vscode.SecretStorage) {
    secrets.onDidChange((e) => { if (e.key === SECRET) void this.fire(); });
  }

  private async read(): Promise<Stored | null> {
    try {
      const raw = await this.secrets.get(SECRET);
      const s = raw ? JSON.parse(raw) as Stored : null;
      return s && typeof s.key === "string" && s.account?.id ? s : null;
    } catch { return null; }
  }

  private toSession(s: Stored): vscode.AuthenticationSession {
    return { id: s.account.id, accessToken: s.key, account: { id: s.account.id, label: s.account.label }, scopes: [] };
  }

  private async fire() {
    const s = await this.read();
    this.emitter.fire({ added: s ? [this.toSession(s)] : [], removed: [], changed: [] });
  }

  async getSessions(): Promise<vscode.AuthenticationSession[]> {
    const s = await this.read();
    return s ? [this.toSession(s)] : [];
  }

  async createSession(): Promise<vscode.AuthenticationSession> {
    const t = this.t;
    const verifier = randomBytes(32).toString("base64url");
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    const state = randomBytes(24).toString("base64url");
    const receiver = await listen(state, t);
    try {
      const url = new URL(`${serverUrl()}/app/ide-login`);
      url.search = new URLSearchParams({ challenge, port: String(receiver.port), state, device: hostname().slice(0, 60) }).toString();
      const code = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: t.signingIn, cancellable: true }, async (_, cancel) => {
        await vscode.env.openExternal(vscode.Uri.parse(url.toString()));
        return Promise.race([
          receiver.code,
          new Promise<never>((_, rej) => setTimeout(() => rej(new Error(t.signInTimeout)), TIMEOUT)),
          new Promise<never>((_, rej) => cancel.onCancellationRequested(() => rej(new Error(t.signInCancelled)))),
        ]);
      });
      const res = await fetch(`${serverUrl()}/api/ide/token`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code, verifier }) });
      const body = await res.json().catch(() => ({})) as Partial<Stored> & { error?: string };
      if (!res.ok || typeof body.key !== "string" || !body.account) throw new Error(body.error || t.signInFailed);
      const stored: Stored = { key: body.key, account: { id: String(body.account.id), label: String(body.account.label || "Lenzo") } };
      await this.secrets.store(SECRET, JSON.stringify(stored));
      const session = this.toSession(stored);
      this.emitter.fire({ added: [session], removed: [], changed: [] });
      return session;
    } finally {
      receiver.close();
    }
  }

  async removeSession(): Promise<void> {
    const s = await this.read();
    if (!s) return;
    // Schlüssel auf dem Server ungültig machen; klappt das nicht (offline), ist er trotzdem hier weg
    try { await fetch(`${serverUrl()}/api/ide/revoke`, { method: "POST", headers: { authorization: `Bearer ${s.key}` } }); } catch { /* offline */ }
    await this.secrets.delete(SECRET);
    this.emitter.fire({ added: [], removed: [this.toSession(s)], changed: [] });
  }
}
