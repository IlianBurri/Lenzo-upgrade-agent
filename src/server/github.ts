// Anmeldung bei GitHub per Gerätecode (Device Flow) und Liste der eigenen Repos.
// Voraussetzung: eine OAuth-App mit aktiviertem «Device Flow», deren öffentliche
// Client-ID in LENZO_GITHUB_CLIENT_ID steht. Ohne Anmeldung wird GITHUB_TOKEN
// aus der Umgebung benutzt. Das Token sieht der Agent nie.
import { readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { env } from "../env.js";

const UA = { "User-Agent": "Lenzo", Accept: "application/json" };

interface Saved { token: string; login: string; scopes: string; savedAt: string }
interface Pending { deviceCode: string; interval: number; expiresAt: number }

export interface GithubRepo {
  fullName: string;
  name: string;
  private: boolean;
  description: string | null;
  defaultBranch: string;
  cloneUrl: string;
  pushedAt: string;
}

export class GitHub {
  private file: string;
  private saved: Saved | null = null;
  private pending = new Map<string, Pending>();

  constructor(home: string, private clientId = env("GITHUB_CLIENT_ID") || "") {
    this.file = path.join(home, "github.json");
    try { this.saved = JSON.parse(readFileSync(this.file, "utf8")); } catch { this.saved = null; }
  }

  /** Das Token für Klonen und API: Anmeldung vor Umgebungsvariable */
  token(): string | undefined {
    return this.saved?.token || process.env.GITHUB_TOKEN || undefined;
  }

  status() {
    return {
      configured: !!this.clientId,
      connected: !!this.saved,
      login: this.saved?.login ?? null,
      scopes: this.saved?.scopes ?? null,
      envToken: !!process.env.GITHUB_TOKEN,
    };
  }

  async startDeviceFlow() {
    if (!this.clientId) throw new Error("LENZO_GITHUB_CLIENT_ID ist nicht gesetzt.");
    const res = await fetch("https://github.com/login/device/code", {
      method: "POST",
      headers: { ...UA, "Content-Type": "application/json" },
      // «repo»: nötig, um private Repos zu lesen und später Branches zu pushen
      body: JSON.stringify({ client_id: this.clientId, scope: "repo read:user" }),
    });
    const j = await res.json() as Record<string, any>;
    if (!res.ok || j.error) throw new Error(j.error_description ?? j.error ?? `GitHub antwortete mit ${res.status}`);
    const id = Math.random().toString(36).slice(2);
    this.pending.set(id, { deviceCode: j.device_code, interval: j.interval ?? 5, expiresAt: Date.now() + (j.expires_in ?? 900) * 1000 });
    return { id, userCode: j.user_code as string, verificationUri: j.verification_uri as string, interval: j.interval ?? 5, expiresIn: j.expires_in ?? 900 };
  }

  /** Einmal nachfragen, ob die Anmeldung bestätigt wurde */
  async pollDeviceFlow(id: string): Promise<{ status: "pending" | "slow_down" | "done" | "expired" | "denied"; login?: string }> {
    const p = this.pending.get(id);
    if (!p || Date.now() > p.expiresAt) { this.pending.delete(id); return { status: "expired" }; }
    const res = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { ...UA, "Content-Type": "application/json" },
      body: JSON.stringify({ client_id: this.clientId, device_code: p.deviceCode, grant_type: "urn:ietf:params:oauth:grant-type:device_code" }),
    });
    const j = await res.json() as Record<string, any>;
    if (j.error === "authorization_pending") return { status: "pending" };
    if (j.error === "slow_down") { p.interval += 5; return { status: "slow_down" }; }
    if (j.error === "expired_token") { this.pending.delete(id); return { status: "expired" }; }
    if (j.error === "access_denied") { this.pending.delete(id); return { status: "denied" }; }
    if (j.error || !j.access_token) throw new Error(j.error_description ?? j.error ?? "Unbekannte Antwort von GitHub");

    this.pending.delete(id);
    const me = await this.api<{ login: string }>("/user", j.access_token);
    this.save({ token: j.access_token, login: me.login, scopes: j.scope ?? "", savedAt: new Date().toISOString() });
    return { status: "done", login: me.login };
  }

  logout() {
    this.saved = null;
    rmSync(this.file, { force: true });
  }

  /** Eigene Repos und solche aus Organisationen/Zusammenarbeit, zuletzt geänderte zuerst */
  async repos(): Promise<GithubRepo[]> {
    const token = this.token();
    if (!token) throw new Error("Nicht mit GitHub verbunden.");
    const out: GithubRepo[] = [];
    for (let page = 1; page <= 5; page++) {
      const list = await this.api<any[]>(`/user/repos?per_page=100&page=${page}&sort=pushed&affiliation=owner,collaborator,organization_member`, token);
      for (const r of list) {
        out.push({
          fullName: r.full_name, name: r.name, private: r.private, description: r.description,
          defaultBranch: r.default_branch, cloneUrl: r.clone_url, pushedAt: r.pushed_at,
        });
      }
      if (list.length < 100) break;
    }
    return out;
  }

  private async api<T>(p: string, token: string): Promise<T> {
    const res = await fetch(`https://api.github.com${p}`, {
      headers: { ...UA, Accept: "application/vnd.github+json", Authorization: `Bearer ${token}` },
    });
    if (res.status === 401) throw new Error("GitHub-Anmeldung ungültig oder widerrufen. Bitte neu anmelden.");
    if (!res.ok) throw new Error(`GitHub antwortete mit ${res.status}`);
    return res.json() as Promise<T>;
  }

  private save(s: Saved) {
    this.saved = s;
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify(s), { mode: 0o600 });
    renameSync(tmp, this.file);
  }
}
