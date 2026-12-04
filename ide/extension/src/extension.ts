// Lenzo in Lenzo IDE: der Agent-Chat in der rechten Seitenleiste (wie Cursor), eine breite Agentenansicht im Editor
// für lange Aufträge, und in der Aktivitätsleiste vorerst eine Übersicht mit dem Test des Rust-Helfers.
import * as vscode from "vscode";
import { ChatController, type FromView } from "./chat";
import { BuddyStore } from "./buddies";
import { LenzoAuth } from "./account";
import { TeamView } from "./teamView";
import { helperPath, listTools } from "./helper";
import { STRINGS, langOf } from "./i18n";
import { Sleepless } from "./sleepless";
import { PhonePreview } from "./phone";
import { StartPage } from "./start";
import { ContainerRunner } from "./container";

function page(webview: vscode.Webview, root: vscode.Uri, script: string, style?: string, mode = ""): string {
  const js = webview.asWebviewUri(vscode.Uri.joinPath(root, "out", script));
  const css = style ? webview.asWebviewUri(vscode.Uri.joinPath(root, "out", style)) : null;
  const nonce = Array.from({ length: 24 }, () => "abcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(Math.random() * 36)]).join("");
  return `<!doctype html><html lang="${langOf(vscode.env.language)}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource} https: data:; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1">${css ? `<link rel="stylesheet" href="${css}">` : ""}</head>
<body data-mode="${mode}"><div id="root"></div><script nonce="${nonce}" src="${js}"></script></body></html>`;
}

/** Chat-Oberfläche an eine Sitzung hängen */
function chatInto(webview: vscode.Webview, root: vscode.Uri, store: BuddyStore, controller?: ChatController): ChatController {
  webview.options = { enableScripts: true, localResourceRoots: [vscode.Uri.joinPath(root, "out")] };
  webview.html = page(webview, root, "chat.js", "chat.css");
  const c = controller ?? new ChatController(webview, store);
  c.attach(webview);
  webview.onDidReceiveMessage((m: FromView) => c.handle(m));
  return c;
}

/** Was Git und die Lenzo-Agenten bei GitHub brauchen: Repos lesen und schreiben, Workflows, Name und E-Mail */
const GITHUB_SCOPES = ["repo", "workflow", "read:user", "user:email"];

export function activate(ctx: vscode.ExtensionContext) {
  // Ein Chat in der Seitenleiste; die Sitzung bleibt, auch wenn man die Leiste kurz schliesst
  let sideChat: ChatController | undefined;
  const store = new BuddyStore(ctx);
  // Aus der Team-Ansicht: Chat zeigen und den Buddy auswählen (die Ansicht kann noch zu sein)
  let wanted: string | null = null;
  const chatWith = (id: string) => {
    wanted = id;
    sideChat?.select(id);
    void vscode.commands.executeCommand("lenzo.chat.focus");
  };
  const team = new TeamView(store, chatWith);
  const lenzoAuth = new LenzoAuth(ctx.secrets);
  new Sleepless(ctx, STRINGS[langOf(vscode.env.language)]);
  new PhonePreview(ctx, STRINGS[langOf(vscode.env.language)]);
  new ContainerRunner(ctx, STRINGS[langOf(vscode.env.language)]);
  // Von der Startseite: Chat zeigen und den Auftrag an den Agenten schicken (die Chat-Ansicht kann noch zu sein)
  let wantedText: string | null = null;
  const askAgent = (text: string) => {
    if (sideChat) sideChat.handle({ type: "send", text });
    else wantedText = text;
    void vscode.commands.executeCommand("lenzo.chat.focus");
  };
  new StartPage(ctx, STRINGS[langOf(vscode.env.language)], askAgent);
  ctx.subscriptions.push(
    vscode.window.registerWebviewViewProvider("lenzo.chat", {
      resolveWebviewView: (view) => {
        sideChat = chatInto(view.webview, ctx.extensionUri, store, sideChat);
        if (wanted) { sideChat.select(wanted); wanted = null; }
        if (wantedText) { sideChat.handle({ type: "send", text: wantedText }); wantedText = null; }
      },
    }, { webviewOptions: { retainContextWhenHidden: true } }),
    vscode.window.registerWebviewViewProvider("lenzo.team", {
      resolveWebviewView: (view) => {
        view.webview.options = { enableScripts: true, localResourceRoots: [vscode.Uri.joinPath(ctx.extensionUri, "out")] };
        view.webview.html = page(view.webview, ctx.extensionUri, "team.js", "team.css");
        team.attach(view);
      },
    }),
    vscode.commands.registerCommand("lenzo.newBuddy", () => team.openNew()),
    // Lenzo-Konto (freiwillig): erscheint im Konto-Menü wie GitHub in VS Code
    vscode.authentication.registerAuthenticationProvider("lenzo", "Lenzo", lenzoAuth),
    vscode.commands.registerCommand("lenzo.signOut", () => lenzoAuth.removeSession()),
    // GitHub über die eingebaute Anmeldung (in Lenzo IDE über die GitHub-App von Lenzo). Damit laufen Push, Pull und PRs.
    vscode.commands.registerCommand("lenzo.signInGitHub", async () => {
      try {
        const s = await vscode.authentication.getSession("github", GITHUB_SCOPES, { createIfNone: true });
        void vscode.window.showInformationMessage(STRINGS[langOf(vscode.env.language)].signedInGitHub(s.account.label));
      } catch (e) { void vscode.window.showErrorMessage(String(e instanceof Error ? e.message : e)); }
    }),
    vscode.commands.registerCommand("lenzo.signIn", async () => {
      try {
        const s = await vscode.authentication.getSession("lenzo", [], { createIfNone: true });
        void vscode.window.showInformationMessage(STRINGS[langOf(vscode.env.language)].signedInAs(s.account.label));
      } catch (e) { void vscode.window.showErrorMessage(String(e instanceof Error ? e.message : e)); }
    }),
    { dispose: () => sideChat?.dispose() },
    vscode.workspace.onDidGrantWorkspaceTrust(() => sideChat?.refreshTrust()),
    vscode.commands.registerCommand("lenzo.openAgentView", () => {
      const panel = vscode.window.createWebviewPanel("lenzo.agentView", "Lenzo Agent", vscode.ViewColumn.Active, { retainContextWhenHidden: true });
      panel.iconPath = vscode.Uri.joinPath(ctx.extensionUri, "media", "lenzo.svg");
      const c = chatInto(panel.webview, ctx.extensionUri, store);
      panel.onDidDispose(() => c.dispose());
    }),
    vscode.commands.registerCommand("lenzo.focusChat", () => vscode.commands.executeCommand("lenzo.chat.focus")),
    vscode.window.registerWebviewViewProvider("lenzo.overview", {
      resolveWebviewView: (view) => {
        const w = view.webview;
        w.options = { enableScripts: true, localResourceRoots: [vscode.Uri.joinPath(ctx.extensionUri, "out")] };
        w.html = page(w, ctx.extensionUri, "view.js", undefined, "seite");
        w.onDidReceiveMessage(async (m: { type: string }) => {
          if (m.type === "ready") void w.postMessage({ type: "info", helper: helperPath(), version: vscode.version, app: vscode.env.appName });
          if (m.type === "ping") {
            try { void w.postMessage({ type: "pong", ...(await listTools("wissen")) }); }
            catch (e) { void w.postMessage({ type: "error", text: String(e instanceof Error ? e.message : e) }); }
          }
        });
      },
    }),
    vscode.commands.registerCommand("lenzo.pingHelper", async () => {
      try { const r = await listTools("wissen"); void vscode.window.showInformationMessage(`${r.server}: ${r.tools.join(", ")}`); }
      catch (e) { void vscode.window.showErrorMessage(String(e instanceof Error ? e.message : e)); }
    }),
  );
  // Abgemeldet: «Bei Lenzo anmelden» als Eintrag im Konto-Menü. Ohne Dialog; VS Code merkt sich die Anfrage im Menü.
  void vscode.authentication.getSession("lenzo", [], { createIfNone: false }).then(undefined, () => undefined);
  void vscode.authentication.getSession("github", GITHUB_SCOPES, { createIfNone: false }).then(undefined, () => undefined);
}

export function deactivate() {}
