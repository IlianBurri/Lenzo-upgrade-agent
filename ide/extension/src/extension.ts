// Lenzo in Lenzo IDE (Phase 0): eine Ansicht in der Aktivitätsleiste und eine breite Agentenansicht im Editor.
// Beide zeigen dieselbe React-Oberfläche (webview/main.tsx) und reden über Nachrichten mit der Erweiterung.
import * as vscode from "vscode";
import { helperPath, listTools } from "./helper";

type FromView = { type: "ping" } | { type: "ready" };

function html(webview: vscode.Webview, root: vscode.Uri, mode: "seite" | "breit"): string {
  const script = webview.asWebviewUri(vscode.Uri.joinPath(root, "out", "view.js"));
  const nonce = Math.random().toString(36).slice(2);
  return `<!doctype html><html lang="de"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body data-mode="${mode}"><div id="root"></div><script nonce="${nonce}" src="${script}"></script></body></html>`;
}

function wire(webview: vscode.Webview, root: vscode.Uri, mode: "seite" | "breit") {
  webview.options = { enableScripts: true, localResourceRoots: [vscode.Uri.joinPath(root, "out")] };
  webview.html = html(webview, root, mode);
  webview.onDidReceiveMessage(async (m: FromView) => {
    if (m.type === "ready") void webview.postMessage({ type: "info", helper: helperPath(), version: vscode.version, app: vscode.env.appName });
    if (m.type === "ping") {
      try { void webview.postMessage({ type: "pong", ...(await listTools("wissen")) }); }
      catch (e) { void webview.postMessage({ type: "error", text: String(e instanceof Error ? e.message : e) }); }
    }
  });
}

export function activate(ctx: vscode.ExtensionContext) {
  ctx.subscriptions.push(
    vscode.window.registerWebviewViewProvider("lenzo.agent", { resolveWebviewView: (view) => wire(view.webview, ctx.extensionUri, "seite") }),
    vscode.commands.registerCommand("lenzo.openAgentView", () => {
      const panel = vscode.window.createWebviewPanel("lenzo.agentView", "Lenzo Agent", vscode.ViewColumn.Active, { retainContextWhenHidden: true });
      wire(panel.webview, ctx.extensionUri, "breit");
    }),
    vscode.commands.registerCommand("lenzo.pingHelper", async () => {
      try { const r = await listTools("wissen"); void vscode.window.showInformationMessage(`${r.server}: ${r.tools.join(", ")}`); }
      catch (e) { void vscode.window.showErrorMessage(String(e instanceof Error ? e.message : e)); }
    }),
  );
}

export function deactivate() {}
