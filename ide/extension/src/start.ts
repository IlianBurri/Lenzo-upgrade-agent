// Lenzo-Startseite: erscheint, wenn die Lenzo IDE ohne offene Dateien startet (workbench.startupEditor ist «none»).
// Ein grosses Feld «Was soll ich bauen?» startet direkt den Agenten, dazu Ordner öffnen, klonen, letzte Projekte und
// die Wahl des Aussehens. Ohne Ordner merkt sich Lenzo den Auftrag und schickt ihn, sobald der Ordner offen ist.
import * as vscode from "vscode";
import type { Strings } from "./i18n";

const PENDING = "lenzo.pendingTask";
const THEMES = [["Lenzo Tinte", "light"], ["Lenzo Nacht", "dark"], ["Lenzo Papier", "paper"]] as const;

interface Recent { label: string; uri: string }

export class StartPage {
  private panel: vscode.WebviewPanel | null = null;

  constructor(private readonly ctx: vscode.ExtensionContext, private readonly t: Strings, private readonly askAgent: (text: string) => void) {
    ctx.subscriptions.push(vscode.commands.registerCommand("lenzo.start", () => void this.show()));
    // Von selbst nur in der Lenzo IDE; in Cursor & Co. bleibt es beim Befehl «Lenzo: Startseite»
    if (vscode.env.appName !== "Lenzo IDE") return;
    const folder = vscode.workspace.workspaceFolders?.length;
    const pending = ctx.globalState.get<string>(PENDING);
    if (folder && pending) {
      void ctx.globalState.update(PENDING, undefined);
      setTimeout(() => askAgent(pending), 800);
    } else if (!folder) void this.show();
    else setTimeout(() => { if (!vscode.window.visibleTextEditors.length && !vscode.window.tabGroups.all.some((g) => g.tabs.length)) void this.show(); }, 1200);
  }

  private async recent(): Promise<Recent[]> {
    try {
      const r = await vscode.commands.executeCommand<{ workspaces: { folderUri?: vscode.Uri; label?: string }[] }>("_workbench.getRecentlyOpened");
      return (r?.workspaces ?? []).filter((w) => w.folderUri).slice(0, 6).map((w) => ({ label: w.label ?? w.folderUri!.path.split("/").pop() ?? "", uri: w.folderUri!.toString() }));
    } catch { return []; }
  }

  async show() {
    if (this.panel) { this.panel.reveal(); return; }
    this.panel = vscode.window.createWebviewPanel("lenzo.start", "Lenzo", vscode.ViewColumn.Active, { enableScripts: true, localResourceRoots: [] });
    this.panel.iconPath = vscode.Uri.joinPath(this.ctx.extensionUri, "media", "lenzo.svg");
    this.panel.onDidDispose(() => { this.panel = null; });
    this.panel.webview.onDidReceiveMessage((m: { type: string; text?: string; uri?: string; theme?: string }) => void this.on(m));
    this.panel.webview.html = this.html(await this.recent());
  }

  private async on(m: { type: string; text?: string; uri?: string; theme?: string }) {
    switch (m.type) {
      case "ask": {
        const text = m.text?.trim();
        if (!text) return;
        if (vscode.workspace.workspaceFolders?.length) { this.panel?.dispose(); this.askAgent(text); return; }
        // Ohne Ordner arbeitet der Agent nicht: Auftrag merken, Ordner wählen lassen (das lädt das Fenster neu)
        await this.ctx.globalState.update(PENDING, text);
        await vscode.commands.executeCommand("vscode.openFolder");
        return;
      }
      case "open": return void vscode.commands.executeCommand("vscode.openFolder");
      case "clone": return void vscode.commands.executeCommand("git.clone");
      case "recent": if (m.uri) void vscode.commands.executeCommand("vscode.openFolder", vscode.Uri.parse(m.uri)); return;
      case "theme": {
        const cfg = vscode.workspace.getConfiguration();
        if (m.theme === "auto") { await cfg.update("window.autoDetectColorScheme", true, vscode.ConfigurationTarget.Global); return; }
        await cfg.update("window.autoDetectColorScheme", false, vscode.ConfigurationTarget.Global);
        await cfg.update("workbench.colorTheme", m.theme, vscode.ConfigurationTarget.Global);
        return;
      }
      case "themes": return void vscode.commands.executeCommand("workbench.action.selectTheme");
    }
  }

  private html(recent: Recent[]) {
    const t = this.t;
    const nonce = Array.from({ length: 24 }, () => "abcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(Math.random() * 36)]).join("");
    const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
    const hasFolder = !!vscode.workspace.workspaceFolders?.length;
    return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<style>
body { font-family: var(--vscode-font-family); color: var(--vscode-foreground); background: var(--vscode-editor-background); margin: 0; }
.wrap { max-width: 760px; margin: 0 auto; padding: 9vh 32px 48px; }
.brand { display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 15px; }
h1 { font-size: 44px; line-height: 1; letter-spacing: -0.03em; font-weight: 800; margin: 40px 0 8px; }
p.lead { color: var(--vscode-descriptionForeground); margin: 0 0 24px; font-size: 14px; }
textarea { width: 100%; box-sizing: border-box; min-height: 96px; resize: vertical; font: inherit; font-size: 15px; padding: 14px; color: var(--vscode-input-foreground); background: var(--vscode-input-background); border: 2px solid var(--vscode-focusBorder); outline: none; }
.row { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 12px; align-items: center; }
button { font: inherit; font-size: 13px; font-weight: 600; padding: 8px 14px; cursor: pointer; border: 1px solid var(--vscode-widget-border, var(--vscode-panel-border)); background: transparent; color: var(--vscode-foreground); }
button.primary { background: var(--vscode-button-background); color: var(--vscode-button-foreground); border-color: var(--vscode-button-background); }
button:focus-visible, textarea:focus-visible { outline: 2px solid var(--vscode-focusBorder); outline-offset: 2px; }
small { color: var(--vscode-descriptionForeground); }
h2 { font-size: 13px; font-weight: 700; margin: 44px 0 10px; color: var(--vscode-descriptionForeground); }
ul { list-style: none; padding: 0; margin: 0; border-top: 1px solid var(--vscode-panel-border); }
li button { width: 100%; text-align: left; border: 0; border-bottom: 1px solid var(--vscode-panel-border); padding: 10px 2px; font-weight: 500; }
li button:hover { background: var(--vscode-list-hoverBackground); }
.themes button[aria-pressed="true"] { border-color: var(--vscode-focusBorder); border-width: 2px; }
</style></head><body><div class="wrap">
<div class="brand"><svg width="22" height="22" viewBox="12 11 40 40" aria-hidden="true"><path d="M40.4 42A12 12 0 1 1 40.4 30V14M34.4 20l6-6 6 6" fill="none" stroke="currentColor" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M30 30.5c.6 3.6 1.9 4.9 5.5 5.5-3.6.6-4.9 1.9-5.5 5.5-.6-3.6-1.9-4.9-5.5-5.5 3.6-.6 4.9-1.9 5.5-5.5z" fill="#2f68cc"/></svg>Lenzo IDE</div>
<h1>${esc(t.startTitle)}</h1>
<p class="lead">${esc(hasFolder ? t.startLead : t.startLeadNoFolder)}</p>
<textarea id="task" placeholder="${esc(t.startPlaceholder)}" aria-label="${esc(t.startTitle)}"></textarea>
<div class="row"><button class="primary" id="ask">${esc(t.startAsk)}</button><small>${esc(t.startHint)}</small></div>
<div class="row"><button data-cmd="open">${esc(t.startOpen)}</button><button data-cmd="clone">${esc(t.startClone)}</button></div>
${recent.length ? `<h2>${esc(t.startRecent)}</h2><ul>${recent.map((r) => `<li><button data-recent="${esc(r.uri)}">${esc(r.label)}</button></li>`).join("")}</ul>` : ""}
<h2>${esc(t.startLook)}</h2>
<div class="row themes">${THEMES.map(([name, key]) => `<button data-theme="${name}">${esc(t.startTheme[key])}</button>`).join("")}<button data-theme="auto">${esc(t.startTheme.auto)}</button><button data-cmd="themes">${esc(t.startMoreThemes)}</button></div>
</div>
<script nonce="${nonce}">
const vs = acquireVsCodeApi();
const task = document.getElementById("task");
const ask = () => vs.postMessage({ type: "ask", text: task.value });
document.getElementById("ask").onclick = ask;
task.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) ask(); });
document.querySelectorAll("[data-cmd]").forEach((b) => b.onclick = () => vs.postMessage({ type: b.dataset.cmd }));
document.querySelectorAll("[data-recent]").forEach((b) => b.onclick = () => vs.postMessage({ type: "recent", uri: b.dataset.recent }));
document.querySelectorAll("[data-theme]").forEach((b) => b.onclick = () => { document.querySelectorAll("[data-theme]").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); vs.postMessage({ type: "theme", theme: b.dataset.theme }); });
task.focus();
</script></body></html>`;
  }
}
