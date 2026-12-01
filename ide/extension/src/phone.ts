// «Auf dem Handy öffnen»: Lenzo leitet einen lokalen Dev-Server (oder den Projektordner) ins WLAN weiter und zeigt
// einen QR-Code. Am Dev-Server muss man nichts umstellen (kein --host): Lenzo hört auf allen Netzwerkkarten und gibt
// Anfragen mit Host «localhost» weiter, auch WebSockets für Live-Reload. Ein Klick auf den Knopf unten schaltet es ab.
import * as http from "node:http";
import * as net from "node:net";
import * as os from "node:os";
import { promises as fs } from "node:fs";
import * as path from "node:path";
import qrcode from "qrcode-generator";
import * as vscode from "vscode";
import type { Strings } from "./i18n";

const PORTS = [5173, 5174, 3000, 3001, 4321, 4200, 8080, 8000, 5000, 8888];
const MIME: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".ico": "image/x-icon", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8" };

type Target = { port: number; host: string } | { folder: string };

/** Läuft auf diesem Port etwas? Prüft IPv4 und IPv6, weil Vite & Co. oft nur auf ::1 hören */
const probe = (port: number, host: string) => new Promise<boolean>((ok) => {
  const s = net.connect({ port, host, timeout: 300 });
  const done = (v: boolean) => { s.destroy(); ok(v); };
  s.once("connect", () => done(true)).once("error", () => done(false)).once("timeout", () => done(false));
});

async function findServers(): Promise<{ port: number; host: string }[]> {
  const found = await Promise.all(PORTS.map(async (port) => (await probe(port, "127.0.0.1")) ? { port, host: "127.0.0.1" } : (await probe(port, "::1")) ? { port, host: "::1" } : null));
  return found.filter((x): x is { port: number; host: string } => !!x);
}

/** IPv4-Adresse im WLAN/LAN, virtuelle Karten (WSL, Docker, VMs) zuletzt */
export function lanAddress(nets = os.networkInterfaces()): string | undefined {
  const all = Object.entries(nets).flatMap(([name, list]) => (list ?? []).filter((a) => a.family === "IPv4" && !a.internal).map((a) => ({ name, ip: a.address })));
  const virtual = /vEthernet|WSL|docker|VirtualBox|VMware|Hyper-V|vboxnet|br-|veth|tailscale|zerotier/i;
  const isPrivate = (ip: string) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
  return (all.find((a) => isPrivate(a.ip) && !virtual.test(a.name)) ?? all.find((a) => isPrivate(a.ip)) ?? all[0])?.ip;
}

/** Datei im Ordner, nie ausserhalb (../ wird abgewiesen) */
export function safeJoin(root: string, urlPath: string): string | null {
  const rel = decodeURIComponent(urlPath.split("?")[0]).replace(/^\/+/, "");
  const full = path.resolve(root, rel);
  return full === path.resolve(root) || full.startsWith(path.resolve(root) + path.sep) ? full : null;
}

export class PhonePreview implements vscode.Disposable {
  private server: http.Server | null = null;
  private panel: vscode.WebviewPanel | null = null;
  private url = "";
  private readonly item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 99);

  constructor(ctx: vscode.ExtensionContext, private readonly t: Strings) {
    this.item.command = "lenzo.phonePreview";
    ctx.subscriptions.push(this, vscode.commands.registerCommand("lenzo.phonePreview", () => (this.server ? this.stop() : this.start())));
    this.show();
  }

  private show() {
    this.item.text = this.server ? `$(device-mobile) ${this.t.phoneOnShort}` : `$(device-mobile) ${this.t.phone}`;
    this.item.tooltip = this.server ? this.t.phoneOnTip(this.url) : this.t.phoneTip;
    this.item.backgroundColor = this.server ? new vscode.ThemeColor("statusBarItem.warningBackground") : undefined;
    this.item.show();
  }

  private async start() {
    const target = await this.pick();
    if (!target) return;
    const ip = lanAddress();
    if (!ip) { void vscode.window.showErrorMessage(this.t.phoneNoNetwork); return; }
    const server = "port" in target ? this.proxy(target) : this.files(target.folder);
    await new Promise<void>((ok, fail) => { server.once("error", fail); server.listen(0, "0.0.0.0", ok); });
    this.server = server;
    this.url = `http://${ip}:${(server.address() as net.AddressInfo).port}/`;
    this.show();
    this.qr();
  }

  private async pick(): Promise<Target | undefined> {
    const servers = await findServers();
    const folder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    const items: (vscode.QuickPickItem & { target: Target })[] = [
      ...servers.map((s) => ({ label: `localhost:${s.port}`, description: this.t.phoneServer, target: s as Target })),
      ...(folder ? [{ label: path.basename(folder), description: this.t.phoneFolder, target: { folder } as Target }] : []),
    ];
    if (items.length === 0) { void vscode.window.showWarningMessage(this.t.phoneNothing); return; }
    if (items.length === 1 && servers.length === 1) return items[0].target;
    return (await vscode.window.showQuickPick(items, { placeHolder: this.t.phonePick }))?.target;
  }

  /** Weiterleitung an den Dev-Server, mit Host «localhost:port», damit Vite & Co. die Anfrage annehmen */
  private proxy({ port, host }: { port: number; host: string }) {
    const headers = (h: http.IncomingHttpHeaders) => ({ ...h, host: `localhost:${port}` });
    const server = http.createServer((req, res) => {
      const up = http.request({ host, port, method: req.method, path: req.url, headers: headers(req.headers) }, (r) => { res.writeHead(r.statusCode ?? 502, r.headers); r.pipe(res); });
      up.on("error", () => { if (!res.headersSent) res.writeHead(502); res.end(this.t.phoneServerGone); });
      req.pipe(up);
    });
    server.on("upgrade", (req, socket, head) => {
      const up = net.connect({ port, host }, () => {
        const lines = [`${req.method} ${req.url} HTTP/${req.httpVersion}`, ...Object.entries(headers(req.headers)).flatMap(([k, v]) => (Array.isArray(v) ? v : [v]).map((x) => `${k}: ${x}`))];
        up.write(lines.join("\r\n") + "\r\n\r\n");
        if (head.length) up.write(head);
        socket.pipe(up).pipe(socket);
      });
      const close = () => { up.destroy(); socket.destroy(); };
      up.on("error", close); socket.on("error", close);
    });
    return server;
  }

  /** Projektordner als einfache Website, index.html als Startseite */
  private files(root: string) {
    return http.createServer(async (req, res) => {
      let file = safeJoin(root, req.url ?? "/");
      if (!file) { res.writeHead(403); res.end(); return; }
      try {
        if ((await fs.stat(file)).isDirectory()) file = path.join(file, "index.html");
        const body = await fs.readFile(file);
        res.writeHead(200, { "content-type": MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream", "cache-control": "no-store" });
        res.end(body);
      } catch { res.writeHead(404); res.end("404"); }
    });
  }

  private qr() {
    const code = qrcode(0, "M");
    code.addData(this.url);
    code.make();
    const svg = code.createSvgTag({ cellSize: 8, margin: 4, scalable: true });
    if (!this.panel) {
      this.panel = vscode.window.createWebviewPanel("lenzo.phone", this.t.phoneTitle, vscode.ViewColumn.Beside, {});
      this.panel.onDidDispose(() => { this.panel = null; });
    }
    this.panel.webview.html = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';"><style>
body{font-family:var(--vscode-font-family);color:var(--vscode-foreground);display:grid;place-items:center;min-height:90vh;text-align:center}
.qr{width:260px;height:260px;background:#fff;padding:8px;border-radius:8px}.qr svg{width:100%;height:100%}
code{font-size:15px;user-select:all}p{max-width:46ch;color:var(--vscode-descriptionForeground)}</style></head>
<body><div><div class="qr">${svg}</div><p><code>${this.url}</code></p><p>${this.t.phoneHint}</p></div></body></html>`;
    this.panel.reveal(vscode.ViewColumn.Beside, true);
  }

  private stop() {
    this.server?.close();
    this.server?.closeAllConnections();
    this.server = null;
    this.panel?.dispose();
    this.show();
  }

  dispose() { this.stop(); this.item.dispose(); }
}
