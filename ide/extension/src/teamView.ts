// Team-Ansicht: zeigt die Buddies aus BuddyStore, legt neue an (Vorlagen aus buddies.ts), speichert und löscht.
// Löschen fragt in einem Dialog von VS Code nach. Projekt-Buddies landen dabei im Papierkorb, nicht endgültig weg.
import * as vscode from "vscode";
import { COLORS, TEMPLATES, newId, type Buddy, type BuddyStore, type Scope } from "./buddies";
import { STRINGS, langOf } from "./i18n";
import type { Perms } from "../../../desktop/src/permissions";

export interface TemplateView { id: string; personal?: boolean; color: string; perms: Perms; name: string; title: string; hint: string; role: string }

export type ToTeam =
  | { type: "state"; buddies: Buddy[]; hasFolder: boolean; templates: TemplateView[]; colors: string[] }
  | { type: "new" };

export type FromTeam =
  | { type: "ready" }
  | { type: "save"; buddy: Omit<Buddy, "scope">; scope: Scope }
  | { type: "remove"; id: string; scope: Scope; name: string }
  | { type: "chat"; id: string };

export class TeamView {
  private view: vscode.WebviewView | null = null;
  private wantsNew = false;
  private lang = langOf(vscode.env.language);
  private t = STRINGS[this.lang];

  constructor(private store: BuddyStore, private chatWith: (id: string) => void) {
    store.onChange(() => this.push());
  }

  attach(view: vscode.WebviewView) {
    this.view = view;
    view.onDidDispose(() => { this.view = null; });
    view.webview.onDidReceiveMessage((m: FromTeam) => this.handle(m));
  }

  /** «Neuer Buddy» aus dem Chat: Ansicht zeigen und gleich den Assistenten öffnen */
  openNew() {
    this.wantsNew = true;
    void vscode.commands.executeCommand("lenzo.team.focus").then(() => this.flushNew());
    this.flushNew();
  }

  private flushNew() {
    if (this.view && this.wantsNew) { this.wantsNew = false; void this.view.webview.postMessage({ type: "new" } satisfies ToTeam); }
  }

  private push() {
    if (!this.view) return;
    const templates = TEMPLATES.map((x) => ({ id: x.id, personal: x.personal, color: x.color, perms: x.perms, ...x.text[this.lang] }));
    void this.view.webview.postMessage({ type: "state", buddies: this.store.all(), hasFolder: this.store.hasProject, templates, colors: COLORS } satisfies ToTeam);
  }

  private async handle(m: FromTeam) {
    switch (m.type) {
      case "ready": this.push(); this.flushNew(); break;
      case "save":
        try { await this.store.save({ ...m.buddy, id: m.buddy.id || newId() }, m.scope); }
        catch (e) { void vscode.window.showErrorMessage(String(e instanceof Error ? e.message : e)); }
        break;
      case "remove": {
        const ok = this.t.remove;
        const answer = await vscode.window.showWarningMessage(this.t.removeConfirm(m.name), { modal: true }, ok);
        if (answer === ok) await this.store.remove(m.id, m.scope);
        break;
      }
      case "chat": this.chatWith(m.id); break;
    }
  }
}
