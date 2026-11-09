// Live mitschauen: Während der Agent arbeitet, läuft die Seite im Entwicklungsmodus und ist über einen vorübergehenden
// Cloudflare-Tunnel erreichbar (gratis, ohne Konto). Nur Projekte, deren next.config.mjs dafür vorbereitet ist (eigener
// Build-Ordner, sonst käme sich der Dev-Server mit den Checks in die Quere). Scheitert es, läuft der Auftrag normal weiter.
import { spawn, type ChildProcess } from "node:child_process";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { waitFor } from "./proof.js";

const PORT = 4174;
const CLOUDFLARED = "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64";

export interface Live { url: string; stop(): void }

/** Bereit für Live? Die Vorlage markiert das in next.config.mjs. */
export const liveReady = (root: string) => {
  const config = path.join(root, "next.config.mjs");
  return existsSync(config) && readFileSync(config, "utf8").includes("LENZO_LIVE");
};

export async function startLive(root: string, log: (e: { kind: "step" | "warn"; text: string }) => void): Promise<Live | undefined> {
  if (!liveReady(root) || process.platform !== "linux" || process.arch !== "x64") return undefined;
  const running: ChildProcess[] = [];
  // detached: eigene Prozessgruppe, damit beim Stoppen auch der Server hinter npx endet
  const stop = () => { for (const p of running) try { process.kill(-p.pid!); } catch { /* läuft schon nicht mehr */ } };
  try {
    log({ kind: "step", text: "Startet die Live-Vorschau" });
    // Der Link ist öffentlich: Der Server bekommt keine Zugangsdaten des Laufs
    running.push(spawn("npx", ["next", "dev", "-p", String(PORT)], { cwd: root, stdio: "ignore", detached: true, env: { PATH: process.env.PATH, HOME: process.env.HOME, LENZO_LIVE: "1" } as NodeJS.ProcessEnv }));
    await waitFor(`http://127.0.0.1:${PORT}/`, 40_000);

    const binary = path.join(tmpdir(), "cloudflared");
    if (!existsSync(binary)) {
      const res = await fetch(CLOUDFLARED, { signal: AbortSignal.timeout(30_000) });
      if (!res.ok) throw new Error(`Download antwortet ${res.status}`);
      writeFileSync(binary, Buffer.from(await res.arrayBuffer()));
      chmodSync(binary, 0o755);
    }
    const tunnel = spawn(binary, ["tunnel", "--no-autoupdate", "--url", `http://127.0.0.1:${PORT}`], { stdio: ["ignore", "ignore", "pipe"], detached: true, env: { PATH: process.env.PATH, HOME: process.env.HOME } as NodeJS.ProcessEnv });
    running.push(tunnel);
    const url = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Tunnel startet nicht")), 30_000);
      tunnel.stderr!.on("data", (chunk) => {
        const found = String(chunk).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
        if (found && !found[0].startsWith("https://api.")) { clearTimeout(timer); resolve(found[0]); }
      });
    });
    return { url, stop };
  } catch (err) {
    stop();
    log({ kind: "warn", text: `Live-Vorschau nicht möglich: ${(err as Error).message}` });
    return undefined;
  }
}
