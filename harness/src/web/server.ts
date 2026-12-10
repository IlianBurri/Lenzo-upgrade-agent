// «lenzo web»: dieselben Agenten wie im Terminal, bedient im Browser. Der Server hört nur auf 127.0.0.1 und lässt
// nur herein, wer den Link aus dem Terminal hat (Schlüssel pro Start, danach als Cookie). Nichts geht ins Internet.
// Die Oberfläche (ui/) liest den Zustand über /api/events (Server-Sent Events) und ruft die Befehle des Hubs auf.
import { spawn } from "node:child_process";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Hub } from "../core/hub";

// Beim Bündeln gesetzt (scripts/release.mjs), sonst baut der Server die Oberfläche beim Start selbst
declare const LENZO_WEB_JS: string | undefined;
declare const LENZO_WEB_CSS: string | undefined;

const COOKIE = "lenzo_web";
const MAX_BODY = 1_000_000;

export interface WebOptions { hub: Hub; cwd: string; port?: number; token?: string; /** Agenten laufen im Container (--sandbox) */ sandbox?: boolean }

/** Die Oberfläche als JS und CSS: aus dem Bündel oder frisch mit esbuild (Entwicklung) */
export async function uiAssets(): Promise<{ js: string; css: string }> {
  if (typeof LENZO_WEB_JS === "string") return { js: LENZO_WEB_JS, css: typeof LENZO_WEB_CSS === "string" ? LENZO_WEB_CSS : "" };
  const { build } = await import("esbuild");
  const here = path.dirname(fileURLToPath(import.meta.url));
  const r = await build({
    entryPoints: [path.join(here, "ui", "main.tsx")], bundle: true, write: false, outdir: "out", format: "iife",
    jsx: "automatic", target: "es2022", define: { "process.env.NODE_ENV": '"development"' }, logLevel: "silent",
  });
  const pick = (ext: string) => r.outputFiles.find((f) => f.path.endsWith(ext))?.text ?? "";
  return { js: pick(".js"), css: pick(".css") };
}

const page = (css: string) => `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer"><title>Lenzo</title><style>${css}</style></head>
<body><div id="root"></div><script src="/app.js"></script></body></html>`;

const home = os.homedir();
const tilde = (p: string) => (p.startsWith(home) ? `~${p.slice(home.length)}` : p);

function same(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function cookie(req: IncomingMessage): string {
  const m = (req.headers.cookie ?? "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  return m ? m[1] : "";
}

function send(res: ServerResponse, status: number, type: string, body: string, extra: Record<string, string> = {}) {
  res.writeHead(status, {
    "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff", "x-frame-options": "DENY",
    "content-security-policy": "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    ...extra,
  });
  res.end(body);
}

const json = (res: ServerResponse, status: number, data: unknown) => send(res, status, "application/json; charset=utf-8", JSON.stringify(data));

function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) { reject(new Error("zu gross")); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => {
      try {
        const v = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
        resolve(v && typeof v === "object" ? v : {});
      } catch { reject(new Error("kein JSON")); }
    });
    req.on("error", reject);
  });
}

/** Startet den Server und gibt die Adresse mit Schlüssel zurück */
export async function startWeb({ hub, cwd, port = 4317, token = randomBytes(24).toString("base64url"), sandbox = false }: WebOptions) {
  const { js, css } = await uiAssets();
  const html = page(css);
  const project = path.basename(cwd);

  const state = () => ({
    project, dir: tilde(cwd), git: !!hub.root, sandbox, personal: hub.personal?.id ?? "",
    agents: hub.snapshot(),
    skills: hub.skills().map((s) => ({ name: s.name, description: s.description })),
  });

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const addr = server.address();
    const p = typeof addr === "object" && addr ? addr.port : port;
    // Nur unter der eigenen Adresse (schützt vor DNS-Rebinding), nur mit Schlüssel
    const host = req.headers.host ?? "";
    if (host !== `127.0.0.1:${p}` && host !== `localhost:${p}`) return send(res, 421, "text/plain", "Falsche Adresse");
    const key = url.searchParams.get("t");
    if (req.method === "GET" && url.pathname === "/" && key && same(key, token)) {
      return send(res, 302, "text/plain", "", { location: "/", "set-cookie": `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/` });
    }
    if (!same(cookie(req), token)) return send(res, 401, "text/plain; charset=utf-8", "Öffne Lenzo über den Link, den «lenzo web» im Terminal zeigt.");

    if (req.method === "GET") {
      if (url.pathname === "/") return send(res, 200, "text/html; charset=utf-8", html);
      if (url.pathname === "/app.js") return send(res, 200, "text/javascript; charset=utf-8", js);
      if (url.pathname === "/api/state") return json(res, 200, state());
      if (url.pathname === "/api/events") {
        res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
        const write = () => res.write(`data: ${JSON.stringify(state())}\n\n`);
        let timer: NodeJS.Timeout | null = null;
        const on = () => { timer ??= setTimeout(() => { timer = null; write(); }, 60); };
        const ping = setInterval(() => res.write(": ping\n\n"), 25_000);
        hub.on("change", on);
        write();
        req.on("close", () => { hub.off("change", on); clearInterval(ping); if (timer) clearTimeout(timer); });
        return;
      }
      return send(res, 404, "text/plain", "Nicht gefunden");
    }

    if (req.method !== "POST" || !url.pathname.startsWith("/api/")) return send(res, 405, "text/plain", "Nicht erlaubt");
    // Nur Anfragen der eigenen Seite: JSON und gleiche Herkunft
    const origin = req.headers.origin;
    if (origin && origin !== `http://${host}`) return send(res, 403, "text/plain", "Fremde Seite");
    if (!(req.headers["content-type"] ?? "").startsWith("application/json")) return send(res, 415, "text/plain", "Nur JSON");
    let body: Record<string, unknown>;
    try { body = await readBody(req); } catch { return json(res, 400, { error: "Ungültige Anfrage" }); }
    const id = typeof body.id === "string" ? body.id : "";
    if (!hub.buddies.some((b) => b.id === id)) return json(res, 404, { error: "Unbekannter Agent" });

    switch (url.pathname) {
      case "/api/send": {
        const text = typeof body.text === "string" ? body.text.trim() : "";
        if (!text) return json(res, 400, { error: "Leere Nachricht" });
        if (hub.find(id)?.personal) hub.resetRounds(id);
        hub.send(id, text.slice(0, 100_000));
        return json(res, 200, { ok: true });
      }
      case "/api/approve":
        hub.approve(id, String(body.approval ?? ""), body.allow === true, body.always === true);
        return json(res, 200, { ok: true });
      case "/api/stop": hub.stop(id); return json(res, 200, { ok: true });
      case "/api/reset": hub.reset(id); return json(res, 200, { ok: true });
      case "/api/diff": return json(res, 200, { ok: true, text: hub.diff(id) });
      case "/api/verify": return json(res, 200, hub.verify(id));
      case "/api/compact": return json(res, 200, hub.compact(id));
      case "/api/takeover": return json(res, 200, hub.takeOver(id));
      case "/api/cleanup": return json(res, 200, hub.cleanup(id));
    }
    return json(res, 404, { error: "Unbekannter Befehl" });
  });

  // Ist der Wunsch-Port belegt, nimmt Lenzo einen freien
  await new Promise<void>((resolve, reject) => {
    server.once("error", (e: NodeJS.ErrnoException) => {
      if (e.code !== "EADDRINUSE" || port === 0) return reject(e);
      server.listen(0, "127.0.0.1", resolve);
    });
    server.listen(port, "127.0.0.1", resolve);
  });
  const addr = server.address();
  const actual = typeof addr === "object" && addr ? addr.port : port;
  return { server, url: `http://127.0.0.1:${actual}/?t=${token}` };
}

/** Link im Standard-Browser öffnen, ohne zu warten; klappt es nicht, steht er ja im Terminal */
export function openBrowser(url: string) {
  const [cmd, args] = process.platform === "darwin" ? ["open", [url]]
    : process.platform === "win32" ? ["cmd", ["/c", "start", "", url.replace(/&/g, "^&")]]
    : ["xdg-open", [url]];
  try { spawn(cmd, args as string[], { stdio: "ignore", detached: true }).on("error", () => {}).unref(); } catch { /* egal */ }
}
