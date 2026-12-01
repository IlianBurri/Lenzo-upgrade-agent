// «Im Container starten»: Formular für die Vorgaben (.lenzo/container.json), daraus Dockerfile und compose.yaml in
// .lenzo/, dann Start mit Docker oder Podman in einem Terminal von Lenzo (Logs sichtbar, Strg+C stoppt). Sobald der
// Port antwortet, bietet Lenzo «Im Browser öffnen» und «Aufs Handy» an. Knopf «Container» unten in der Statusleiste.
import * as net from "node:net";
import { promises as fs } from "node:fs";
import * as path from "node:path";
import * as vscode from "vscode";
import { findRuntime, render, suggest, validate, type ContainerSpec } from "./container-core";
import type { Strings } from "./i18n";

const SPEC = ".lenzo/container.json";

const portOpen = (port: number) => new Promise<boolean>((ok) => {
  const s = net.connect({ port, host: "127.0.0.1", timeout: 500 });
  const done = (v: boolean) => { s.destroy(); ok(v); };
  s.once("connect", () => done(true)).once("error", () => done(false)).once("timeout", () => done(false));
});

export class ContainerRunner implements vscode.Disposable {
  private readonly item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 98);
  private panel: vscode.WebviewPanel | null = null;
  private terminal: vscode.Terminal | null = null;

  constructor(ctx: vscode.ExtensionContext, private readonly t: Strings) {
    this.item.text = `$(package) ${t.containerShort}`;
    this.item.tooltip = t.containerTip;
    this.item.command = "lenzo.container";
    this.item.show();
    ctx.subscriptions.push(this, vscode.commands.registerCommand("lenzo.container", () => void this.open()),
      vscode.window.onDidCloseTerminal((x) => { if (x === this.terminal) this.terminal = null; }));
  }

  private root() { return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? null; }

  /** Formular öffnen: gespeicherte Vorgaben, sonst Vorschlag aus dem Projekt */
  private async open() {
    const root = this.root();
    if (!root) { void vscode.window.showWarningMessage(this.t.containerNoFolder); return; }
    let spec: ContainerSpec;
    let kind = "";
    try { spec = JSON.parse(await fs.readFile(path.join(root, SPEC), "utf8")); } catch { ({ spec, kind } = await suggest(root)); }
    if (this.panel) this.panel.dispose();
    this.panel = vscode.window.createWebviewPanel("lenzo.container", this.t.containerTitle, vscode.ViewColumn.Active, { enableScripts: true, localResourceRoots: [] });
    this.panel.onDidDispose(() => { this.panel = null; });
    this.panel.webview.onDidReceiveMessage(async (m: { type: "start" | "save"; spec: ContainerSpec }) => {
      const bad = validate(m.spec);
      if (bad) { void vscode.window.showErrorMessage(this.t.containerInvalid(bad)); return; }
      await this.write(root, m.spec);
      if (m.type === "start") await this.start(root, m.spec);
      else void vscode.window.showInformationMessage(this.t.containerSaved);
    });
    this.panel.webview.html = this.form(spec, kind);
  }

  private async write(root: string, spec: ContainerSpec) {
    const dir = path.join(root, ".lenzo");
    await fs.mkdir(dir, { recursive: true });
    const { dockerfile, compose, ignore } = render(spec);
    await fs.writeFile(path.join(root, SPEC), JSON.stringify(spec, null, 2) + "\n");
    await fs.writeFile(path.join(dir, "Dockerfile"), dockerfile);
    // BuildKit liest die Ausschlüsse neben dem Dockerfile; shortcut: ältere Podman-Versionen kennen das nicht und kopieren alles
    await fs.writeFile(path.join(dir, "Dockerfile.dockerignore"), ignore);
    await fs.writeFile(path.join(dir, "compose.yaml"), compose);
  }

  private async start(root: string, spec: ContainerSpec) {
    const rt = await findRuntime();
    if (!rt) {
      const pick = await vscode.window.showErrorMessage(this.t.containerNoRuntime, this.t.containerInstallDocker, this.t.containerInstallPodman);
      if (pick) void vscode.env.openExternal(vscode.Uri.parse(pick === this.t.containerInstallDocker ? "https://docs.docker.com/get-started/get-docker/" : "https://podman.io/docs/installation"));
      return;
    }
    if (!rt.running) { void vscode.window.showWarningMessage(this.t.containerNotRunning(rt.cli === "docker" ? "Docker Desktop" : "podman machine start")); return; }
    this.terminal?.dispose();
    this.terminal = vscode.window.createTerminal({ name: this.t.containerShort, cwd: root });
    this.terminal.show();
    this.terminal.sendText(`${rt.cli} compose -f .lenzo/compose.yaml up --build`);
    this.panel?.dispose();
    // Warten, bis die App antwortet (Bauen und Installieren dauert beim ersten Mal), höchstens 10 Minuten
    const url = `http://localhost:${spec.port}/`;
    for (let i = 0; i < 300 && this.terminal; i++) {
      if (await portOpen(spec.port)) {
        const pick = await vscode.window.showInformationMessage(this.t.containerRunning(url), this.t.containerOpen, this.t.containerPhone);
        if (pick === this.t.containerOpen) void vscode.env.openExternal(vscode.Uri.parse(url));
        if (pick === this.t.containerPhone) void vscode.commands.executeCommand("lenzo.phonePreview");
        return;
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
  }

  private form(spec: ContainerSpec, kind: string) {
    const t = this.t;
    const nonce = Array.from({ length: 24 }, () => "abcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(Math.random() * 36)]).join("");
    const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
    const env = Object.entries(spec.env).map(([k, v]) => `${k}=${v}`).join("\n");
    const field = (id: string, label: string, value: string, hint = "") => `<label>${esc(label)}<input id="${id}" value="${esc(value)}">${hint ? `<small>${esc(hint)}</small>` : ""}</label>`;
    return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<style>
body { font-family: var(--vscode-font-family); color: var(--vscode-foreground); background: var(--vscode-editor-background); }
.wrap { max-width: 640px; margin: 0 auto; padding: 40px 24px; }
h1 { font-size: 28px; font-weight: 800; letter-spacing: -0.02em; margin: 0 0 6px; }
p { color: var(--vscode-descriptionForeground); margin: 0 0 24px; }
label { display: grid; gap: 4px; margin-bottom: 16px; font-weight: 600; font-size: 13px; }
input, textarea { font: inherit; font-weight: 400; padding: 8px 10px; color: var(--vscode-input-foreground); background: var(--vscode-input-background); border: 1px solid var(--vscode-input-border, var(--vscode-panel-border)); }
textarea { min-height: 72px; font-family: var(--vscode-editor-font-family); }
small { font-weight: 400; color: var(--vscode-descriptionForeground); }
.check { display: flex; gap: 8px; align-items: center; font-weight: 400; }
.row { display: flex; gap: 10px; margin-top: 8px; }
button { font: inherit; font-weight: 600; padding: 8px 16px; cursor: pointer; border: 1px solid var(--vscode-panel-border); background: transparent; color: var(--vscode-foreground); }
button.primary { background: var(--vscode-button-background); color: var(--vscode-button-foreground); border-color: var(--vscode-button-background); }
:focus-visible { outline: 2px solid var(--vscode-focusBorder); outline-offset: 2px; }
</style></head><body><div class="wrap">
<h1>${esc(t.containerTitle)}</h1>
<p>${esc(kind ? t.containerDetected(kind) : t.containerSavedLead)}</p>
${field("image", t.containerImage, spec.image, t.containerImageHint)}
${field("port", t.containerPort, String(spec.port))}
${field("install", t.containerInstall, spec.install)}
${field("command", t.containerCommand, spec.command, t.containerCommandHint)}
<label>${esc(t.containerEnv)}<textarea id="env" placeholder="NODE_ENV=development">${esc(env)}</textarea><small>${esc(t.containerEnvHint)}</small></label>
<label class="check"><input type="checkbox" id="envfile" ${spec.useEnvFile ? "checked" : ""}> ${esc(t.containerEnvFile)}</label>
${field("keep", t.containerKeep, spec.keep.join(", "), t.containerKeepHint)}
<div class="row"><button class="primary" id="start">${esc(t.containerStart)}</button><button id="save">${esc(t.containerSave)}</button></div>
</div>
<script nonce="${nonce}">
const vs = acquireVsCodeApi();
const v = (id) => document.getElementById(id).value.trim();
const spec = () => ({
  image: v("image"), port: Number(v("port")), install: v("install"), command: v("command"),
  env: Object.fromEntries(v("env").split("\\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#") && l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()])),
  useEnvFile: document.getElementById("envfile").checked,
  keep: v("keep").split(",").map((x) => x.trim()).filter(Boolean),
});
document.getElementById("start").onclick = () => vs.postMessage({ type: "start", spec: spec() });
document.getElementById("save").onclick = () => vs.postMessage({ type: "save", spec: spec() });
</script></body></html>`;
  }

  dispose() { this.item.dispose(); }
}
