// Der Rust-Helfer (lenzo-desktop) als eigener Prozess: Lenzo IDE spricht mit ihm über JSON-RPC auf stdin/stdout,
// so wie Claude Code die MCP-Server von Lenzo startet («lenzo-desktop --mcp wissen»).
import { spawn } from "node:child_process";
import * as vscode from "vscode";

export function helperPath(): string {
  const set = vscode.workspace.getConfiguration("lenzo").get<string>("helperPath")?.trim();
  return set || process.env.LENZO_HELPER || "lenzo-desktop";
}

/** Startet den Helfer im Modus `mode`, fragt nach seinen Werkzeugen und beendet ihn wieder */
export function listTools(mode: string, timeoutMs = 8000): Promise<{ server: string; tools: string[] }> {
  return new Promise((resolve, reject) => {
    const child = spawn(helperPath(), ["--mcp", mode], { stdio: ["pipe", "pipe", "pipe"], env: { ...process.env, LENZO_WISSEN_ROOT: process.env.LENZO_WISSEN_ROOT ?? "" } });
    let buf = "", server = "";
    const done = (fn: () => void) => { clearTimeout(timer); child.kill(); fn(); };
    const timer = setTimeout(() => done(() => reject(new Error("Der Helfer hat nicht geantwortet."))), timeoutMs);
    child.on("error", (e) => done(() => reject(new Error(`Helfer nicht gefunden (${helperPath()}): ${e.message}`))));
    child.stdout.on("data", (d: Buffer) => {
      buf += d.toString();
      let nl: number;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl); buf = buf.slice(nl + 1);
        let msg: { id?: number; result?: { serverInfo?: { name?: string; version?: string }; tools?: { name: string }[] } };
        try { msg = JSON.parse(line); } catch { continue; }
        if (msg.id === 1) server = `${msg.result?.serverInfo?.name ?? "?"} ${msg.result?.serverInfo?.version ?? ""}`.trim();
        if (msg.id === 2) done(() => resolve({ server, tools: (msg.result?.tools ?? []).map((t) => t.name) }));
      }
    });
    const send = (m: object) => child.stdin.write(`${JSON.stringify(m)}\n`);
    send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
    send({ jsonrpc: "2.0", method: "notifications/initialized" });
    send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  });
}
