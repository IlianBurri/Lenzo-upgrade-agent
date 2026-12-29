// Gibt die gebaute Handy-Seite heraus (desktop/handy). Nur feste Dateien aus einem Ordner, mit strengen Regeln für den Browser.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative, sep } from "node:path";
import { gzipSync } from "node:zlib";

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
export const SECURITY = {
  "content-security-policy": "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' wss: ws://localhost:* ws://127.0.0.1:*; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cross-origin-opener-policy": "same-origin",
  "permissions-policy": "camera=(), microphone=(self), geolocation=()", "strict-transport-security": "max-age=31536000",
};

/** Alles beim Start lesen: so gibt es keinen Weg über die Adresse zu anderen Dateien */
export function pageFiles(dir) {
  const files = new Map();
  const walk = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else if (TYPES[extname(n)]) { const body = readFileSync(p); files.set(`/${relative(dir, p).split(sep).join("/")}`, { type: TYPES[extname(n)], body, small: /\.(html|js|css|svg|webmanifest)$/.test(n) ? gzipSync(body) : null }); } } };
  try { walk(dir); } catch { return files; }
  if (files.has("/index.html")) files.set("/", files.get("/index.html"));
  return files;
}
export function servePage(files, req, res) {
  const path = (req.url ?? "/").split(/[?#]/)[0], f = files.get(path);
  if (!f || (req.method !== "GET" && req.method !== "HEAD")) return false;
  const small = f.small && /\bgzip\b/.test(String(req.headers["accept-encoding"] ?? "")), body = small ? f.small : f.body;
  res.writeHead(200, { ...SECURITY, "content-type": f.type, "content-length": body.length, vary: "accept-encoding", ...(small ? { "content-encoding": "gzip" } : {}), "cache-control": path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache" });
  res.end(req.method === "HEAD" ? undefined : body);
  return true;
}
