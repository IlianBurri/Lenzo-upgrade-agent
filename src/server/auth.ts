// Anmeldung für das Dashboard, sobald es nicht nur auf localhost läuft
// (eigener Server, Tailscale). Ein Passwort aus LENZO_PASSWORD, Sitzungen als
// HttpOnly-Cookie. Gespeichert wird nur der Hash eines Sitzungs-Tokens.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import type http from "node:http";

const COOKIE = "lenzo_session";
const SESSION_DAYS = 30;
const MAX_FAILS = 10;
const FAIL_WINDOW_MS = 15 * 60_000;

const sha256 = (s: string) => createHash("sha256").update(s).digest();

export class Auth {
  /** Token-Hash (hex) → Ablaufzeit (ms) */
  private sessions = new Map<string, number>();
  private fails = new Map<string, { count: number; since: number }>();
  private file: string;

  constructor(home: string, private password: string | undefined, private trustProxy: boolean) {
    this.file = path.join(home, "sessions.json");
    try {
      const saved = JSON.parse(readFileSync(this.file, "utf8")) as Record<string, number>;
      for (const [k, v] of Object.entries(saved)) if (v > Date.now()) this.sessions.set(k, v);
    } catch { /* keine gespeicherten Sitzungen */ }
  }

  get enabled() { return !!this.password; }

  private save() {
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify(Object.fromEntries(this.sessions)), { mode: 0o600 });
    renameSync(tmp, this.file);
  }

  clientIp(req: http.IncomingMessage) {
    const fwd = this.trustProxy ? String(req.headers["x-forwarded-for"] ?? "").split(",")[0].trim() : "";
    return fwd || req.socket.remoteAddress || "?";
  }

  private isHttps(req: http.IncomingMessage) {
    return (this.trustProxy && req.headers["x-forwarded-proto"] === "https") || (req.socket as { encrypted?: boolean }).encrypted === true;
  }

  private token(req: http.IncomingMessage) {
    const m = String(req.headers.cookie ?? "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]+)`));
    return m?.[1];
  }

  isAuthenticated(req: http.IncomingMessage): boolean {
    if (!this.enabled) return true;
    const t = this.token(req);
    if (!t) return false;
    const key = sha256(t).toString("hex");
    const exp = this.sessions.get(key);
    if (!exp || exp < Date.now()) { this.sessions.delete(key); return false; }
    return true;
  }

  /** Prüft das Passwort. Gibt den Set-Cookie-Header zurück oder wirft mit Grund. */
  login(req: http.IncomingMessage, attempt: unknown): string {
    const ip = this.clientIp(req);
    const f = this.fails.get(ip);
    if (f && Date.now() - f.since < FAIL_WINDOW_MS && f.count >= MAX_FAILS) {
      throw Object.assign(new Error("Zu viele Fehlversuche. Bitte in 15 Minuten nochmal."), { status: 429 });
    }
    // Vergleich über Hashes gleicher Länge, in konstanter Zeit
    const ok = typeof attempt === "string" && !!this.password && timingSafeEqual(sha256(attempt), sha256(this.password));
    if (!ok) {
      const cur = f && Date.now() - f.since < FAIL_WINDOW_MS ? f : { count: 0, since: Date.now() };
      cur.count++;
      this.fails.set(ip, cur);
      throw Object.assign(new Error("Falsches Passwort."), { status: 401 });
    }
    this.fails.delete(ip);
    const t = randomBytes(32).toString("base64url");
    this.sessions.set(sha256(t).toString("hex"), Date.now() + SESSION_DAYS * 86_400_000);
    this.save();
    return this.cookie(req, t, SESSION_DAYS * 86_400);
  }

  logout(req: http.IncomingMessage): string {
    const t = this.token(req);
    if (t) { this.sessions.delete(sha256(t).toString("hex")); this.save(); }
    return this.cookie(req, "", 0);
  }

  private cookie(req: http.IncomingMessage, value: string, maxAge: number) {
    return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${this.isHttps(req) ? "; Secure" : ""}`;
  }
}
