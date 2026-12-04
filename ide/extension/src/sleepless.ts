// Sleepless wie in der Desktop-App (desktop/src-tauri/src/power.rs): Solange der Schalter an ist und Lenzo IDE läuft,
// schläft der Rechner weder im Leerlauf noch beim Zuklappen. Schalter unten in der Statusleiste.
// Windows: ein Hilfsprozess meldet «System wird gebraucht», und «Zuklappen» wird auf «Nichts unternehmen» gestellt.
//          Der alte Wert liegt in globalStorage und wird beim Ausschalten, Beenden oder nächsten Start zurückgestellt.
// Linux: systemd-inhibit sperrt Schlaf und Zuklappen, solange der Prozess läuft. macOS: caffeinate (nur Leerlauf).
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { promises as fs } from "node:fs";
import * as vscode from "vscode";
import type { Strings } from "./i18n";

const SUB_BUTTONS = "4f971e89-eebd-4455-a8de-9e59040e7347";
const LIDACTION = "5ca83367-6e45-459f-a27b-476b1d01c936";
const KEY = "lenzo.sleepless";
const KEEP_AWAKE_PS = `Add-Type -Name P -Namespace L -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);'; [L.P]::SetThreadExecutionState([uint32]"0x80000001") | Out-Null; while ($true) { Start-Sleep 60 }`;

const run = (cmd: string, args: string[]) => new Promise<string>((ok, fail) =>
  execFile(cmd, args, { windowsHide: true }, (e, out) => (e ? fail(new Error(`${cmd}: ${String(out || e.message).trim()}`)) : ok(out))));

/** «    ACSettingIndex    REG_DWORD    0x1» → 1 */
export const parseRegDword = (out: string): number | undefined => {
  const w = out.split(/\s+/);
  const hex = w[w.indexOf("REG_DWORD") + 1];
  return w.includes("REG_DWORD") && hex ? parseInt(hex, 16) : undefined;
};

async function currentLid(): Promise<[number, number]> {
  const scheme = (await run("powercfg", ["/getactivescheme"])).match(/[0-9a-f]{8}-[0-9a-f-]{27}/i)?.[0];
  const read = async (name: string) => {
    if (!scheme) return 1;
    const key = `HKLM\\SYSTEM\\CurrentControlSet\\Control\\Power\\User\\PowerSchemes\\${scheme}\\${SUB_BUTTONS}\\${LIDACTION}`;
    return parseRegDword(await run("reg", ["query", key, "/v", name]).catch(() => "")) ?? 1; // fehlt der Wert, gilt «Energie sparen»
  };
  return [await read("ACSettingIndex"), await read("DCSettingIndex")];
}

async function setLid(ac: number, dc: number) {
  await run("powercfg", ["/setacvalueindex", "SCHEME_CURRENT", SUB_BUTTONS, LIDACTION, String(ac)]);
  await run("powercfg", ["/setdcvalueindex", "SCHEME_CURRENT", SUB_BUTTONS, LIDACTION, String(dc)]);
  await run("powercfg", ["/setactive", "SCHEME_CURRENT"]);
}

export class Sleepless implements vscode.Disposable {
  private holder: ChildProcess | null = null;
  private readonly item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  private readonly backup: vscode.Uri;

  constructor(private readonly ctx: vscode.ExtensionContext, private readonly t: Strings) {
    this.backup = vscode.Uri.joinPath(ctx.globalStorageUri, "sleepless-backup.txt");
    this.item.command = "lenzo.toggleSleepless";
    ctx.subscriptions.push(this, vscode.commands.registerCommand("lenzo.toggleSleepless", () => this.set(!this.on)));
    void this.restore().then(async () => { if (this.on) await this.set(true); }).finally(() => this.show());
  }

  get on() { return this.ctx.globalState.get<boolean>(KEY, false); }

  async set(on: boolean) {
    try {
      if (on) await this.start(); else await this.stop();
      await this.ctx.globalState.update(KEY, on);
    } catch (e) {
      await this.stop().catch(() => {});
      await this.ctx.globalState.update(KEY, false);
      void vscode.window.showErrorMessage(this.t.sleeplessFailed(String((e as Error).message ?? e)));
    }
    this.show();
  }

  private show() {
    this.item.text = this.on ? "$(eye) Sleepless" : "$(eye-closed) Sleepless";
    this.item.tooltip = this.on ? this.t.sleeplessOn : this.t.sleeplessOff;
    this.item.backgroundColor = this.on ? new vscode.ThemeColor("statusBarItem.warningBackground") : undefined;
    this.item.show();
  }

  private async start() {
    if (process.platform === "win32") {
      try { await fs.access(this.backup.fsPath); } catch {
        const [ac, dc] = await currentLid();
        await fs.mkdir(this.ctx.globalStorageUri.fsPath, { recursive: true });
        await fs.writeFile(this.backup.fsPath, `${ac} ${dc}`);
      }
      await setLid(0, 0);
    }
    if (this.holder) return;
    const [cmd, args] = process.platform === "win32" ? ["powershell", ["-NoProfile", "-NonInteractive", "-Command", KEEP_AWAKE_PS]]
      : process.platform === "darwin" ? ["caffeinate", ["-is"]]
      : ["systemd-inhibit", ["--what=idle:sleep:handle-lid-switch", "--who=Lenzo IDE", "--why=Sleepless", "sleep", "infinity"]];
    const child = spawn(cmd, args, { stdio: "ignore", windowsHide: true });
    await new Promise<void>((ok, fail) => { child.once("spawn", ok); child.once("error", fail); });
    child.once("exit", () => { if (this.holder === child) this.holder = null; });
    this.holder = child;
  }

  private async stop() {
    this.holder?.kill();
    this.holder = null;
    await this.restore();
  }

  /** Zuklappen-Wert zurückstellen, falls Lenzo ihn geändert hat (auch nach einem Absturz beim nächsten Start) */
  private async restore() {
    if (process.platform !== "win32") return;
    let saved: string;
    try { saved = await fs.readFile(this.backup.fsPath, "utf8"); } catch { return; }
    const [ac, dc] = saved.split(/\s+/).map(Number);
    if (Number.isFinite(ac) && Number.isFinite(dc)) await setLid(ac, dc);
    await fs.rm(this.backup.fsPath, { force: true });
  }

  dispose() {
    this.holder?.kill();
    this.item.dispose();
    void this.restore(); // shortcut: beim Beenden bleibt kaum Zeit; klappt es nicht, stellt der nächste Start zurück
  }
}
