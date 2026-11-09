// Funktioniert-Beweis: Nach einem grünen Lauf die fertige Seite in einem echten Browser öffnen, die Links durchgehen,
// Fehler sammeln und Screenshots machen. Chrome ist auf den GitHub-Rechnern vorinstalliert, angesteuert wird er direkt
// über sein Debug-Protokoll, ohne zusätzliches Paket. Scheitert der Beweis, bleibt der Lauf trotzdem gültig.
import { spawn, type ChildProcess } from "node:child_process";
import { createReadStream, existsSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";

export interface Proof { shots: { label: "desktop" | "phone"; jpeg: string }[]; pages: number; problems: string[] }
export type ProofMode = "next" | "static";
type Log = (e: { kind: "step" | "warn"; text: string }) => void;

const SITE_PORT = 4173, CHROME_PORT = 9333, MAX_LINKS = 5, TOTAL_MS = 90_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function waitFor(url: string, ms: number) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { await fetch(url); return; } catch { await sleep(300); }
  }
  throw new Error(`${url} antwortet nicht`);
}

/** Fertige Web-Version ausliefern; unbekannte Pfade bekommen die Startseite (Single-Page-App) */
function serveStatic(dir: string, port: number): Promise<Server> {
  const types: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
  const server = createServer((req, res) => {
    const wanted = path.join(dir, path.normalize(decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname)));
    const file = wanted.startsWith(dir) && existsSync(wanted) && statSync(wanted).isFile() ? wanted : path.join(dir, "index.html");
    res.setHeader("Content-Type", types[path.extname(file)] ?? "application/octet-stream");
    createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(server)));
}

/** Kleiner Client fürs Chrome-Debug-Protokoll */
async function connect(wsUrl: string) {
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let nextId = 1;
  const waiting = new Map<number, (result: any) => void>();
  const listeners = new Map<string, ((params: any) => void)[]>();
  ws.onmessage = (event) => {
    const message = JSON.parse(String(event.data));
    if (message.id) { waiting.get(message.id)?.(message.result ?? {}); waiting.delete(message.id); }
    else listeners.get(message.method)?.forEach((fn) => fn(message.params));
  };
  return {
    send: (method: string, params: object = {}) => new Promise<any>((resolve) => { const id = nextId++; waiting.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); }),
    on: (method: string, fn: (params: any) => void) => listeners.set(method, [...(listeners.get(method) ?? []), fn]),
    close: () => ws.close(),
  };
}

/** Prüft eine laufende Seite. Eigene Funktion, damit sie sich ohne Next-Server testen lässt. */
export async function checkSite(base: string, chromePath: string): Promise<Proof> {
  const profile = mkdtempSync(path.join(tmpdir(), "proof-"));
  const chrome = spawn(chromePath, ["--headless=new", "--no-sandbox", "--disable-gpu", `--remote-debugging-port=${CHROME_PORT}`, `--user-data-dir=${profile}`, "about:blank"], { stdio: "ignore" });
  let failedToStart = false;
  chrome.on("error", () => { failedToStart = true; });
  let page: Awaited<ReturnType<typeof connect>> | undefined;
  try {
    await waitFor(`http://127.0.0.1:${CHROME_PORT}/json/version`, 10_000);
    if (failedToStart) throw new Error("Chrome startet nicht");
    const target = await (await fetch(`http://127.0.0.1:${CHROME_PORT}/json/new?about:blank`, { method: "PUT" })).json() as { webSocketDebuggerUrl: string };
    page = await connect(target.webSocketDebuggerUrl);
    const browser = page;
    await Promise.all(["Page.enable", "Runtime.enable", "Network.enable"].map((m) => browser.send(m)));

    const problems = new Set<string>();
    let current = "/";
    browser.on("Runtime.exceptionThrown", (p) => problems.add(`Fehler auf ${current}: ${String(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text).split("\n")[0].slice(0, 160)}`));
    browser.on("Network.responseReceived", (p) => {
      const url: string = p.response.url;
      if (p.response.status >= 400 && url.startsWith(base) && !url.endsWith("/favicon.ico")) problems.add(`${url.slice(base.length) || "/"} antwortet mit ${p.response.status}`);
    });
    const visit = async (href: string) => {
      current = href;
      const loaded = new Promise<void>((resolve) => { browser.on("Page.loadEventFired", () => resolve()); setTimeout(resolve, 15_000); });
      await browser.send("Page.navigate", { url: base + href });
      await loaded;
      await sleep(1200);
    };
    const run = async <T>(expression: string): Promise<T> => (await browser.send("Runtime.evaluate", { expression, returnByValue: true })).result?.value;
    const shot = async (label: Proof["shots"][number]["label"]) => ({ label, jpeg: (await browser.send("Page.captureScreenshot", { format: "jpeg", quality: 55 })).data as string });

    await browser.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await visit("/");
    const shots = [await shot("desktop")];
    // Knöpfe und Links ohne Ziel sind der klassische Fall von «sieht fertig aus, geht aber nicht»
    const found = await run<{ links: string[]; dead: string[] }>(`(() => {
      const all = [...document.querySelectorAll("a")];
      const dead = all.filter((a) => ["", "#", "javascript:void(0)"].includes(a.getAttribute("href") ?? "")).map((a) => a.textContent.trim().slice(0, 40) || "ohne Text");
      const links = [...new Set(all.map((a) => a.getAttribute("href") ?? "").filter((h) => h.startsWith("/") && !h.startsWith("//")).map((h) => h.split("#")[0]))].filter((h) => h && h !== "/");
      return { links, dead };
    })()`);
    for (const text of found.dead.slice(0, 5)) problems.add(`Link ohne Ziel: «${text}»`);
    const links = found.links.slice(0, MAX_LINKS);
    for (const href of links) await visit(href);

    await browser.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await visit("/");
    if (await run<boolean>("document.documentElement.scrollWidth > 391")) problems.add("Auf dem Handy ist die Seite breiter als der Bildschirm");
    shots.push(await shot("phone"));
    return { shots, pages: links.length + 1, problems: [...problems].slice(0, 10) };
  } finally {
    page?.close();
    chrome.kill();
    await sleep(300);
    rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
  }
}

export async function captureProof(root: string, mode: ProofMode, log: Log): Promise<Proof | undefined> {
  log({ kind: "step", text: "Prüft die Seite im Browser" });
  let site: ChildProcess | undefined, server: Server | undefined;
  let timer: NodeJS.Timeout | undefined;
  try {
    const work = (async () => {
      if (mode === "static") server = await serveStatic(path.resolve(root, "dist"), SITE_PORT);
      // Nur das Nötigste mitgeben: Der Code der Seite soll keine Zugangsdaten des Laufs sehen
      else site = spawn("npx", ["next", "start", "-p", String(SITE_PORT)], { cwd: root, stdio: "ignore", env: { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: "production" } as NodeJS.ProcessEnv });
      await waitFor(`http://127.0.0.1:${SITE_PORT}/`, 30_000);
      return checkSite(`http://127.0.0.1:${SITE_PORT}`, process.env.CHROME_PATH || "google-chrome");
    })();
    return await Promise.race([work, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("Zeitlimit")), TOTAL_MS); })]);
  } catch (err) {
    log({ kind: "warn", text: `Browser-Prüfung nicht möglich: ${(err as Error).message}` });
    return undefined;
  } finally {
    clearTimeout(timer);
    site?.kill();
    server?.close();
  }
}

/** Prüft, was vom Lauf zurückkommt: Die Screenshots werden gespeichert und im Dashboard angezeigt. */
export function cleanProof(p: any): Proof | undefined {
  if (!p || !Array.isArray(p.shots) || !Array.isArray(p.problems)) return undefined;
  const shots = p.shots.slice(0, 2).filter((s: any) => (s?.label === "desktop" || s?.label === "phone") && typeof s.jpeg === "string" && s.jpeg.length < 800_000 && /^[A-Za-z0-9+/=]+$/.test(s.jpeg));
  return { shots, pages: Math.min(Number(p.pages) || 0, 50), problems: p.problems.slice(0, 10).filter((x: unknown) => typeof x === "string").map((x: string) => x.slice(0, 200)) };
}
