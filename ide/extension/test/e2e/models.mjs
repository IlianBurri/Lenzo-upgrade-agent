// Prüft die Modellwahl in Lenzo IDE über den Debug-Port (start.sh muss laufen):
// Claude Standard → Sonnet (Verlauf bleibt: --resume) → Codex (neues Gespräch, Sandbox ohne Netz)
// → zweite Codex-Nachricht (resume thread) → Opus (neues Gespräch). Prüft die Argumente in .e2e/agents.log.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const E = join(dirname(fileURLToPath(import.meta.url)), ".e2e");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const targets = async () => (await fetch("http://127.0.0.1:9333/json")).json();
async function connect(url) {
  const ws = new WebSocket(url);
  await new Promise((r) => ws.addEventListener("open", r));
  let id = 0;
  const waits = new Map();
  ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); waits.get(m.id)?.(m); });
  return { ws, send: (method, params = {}) => new Promise((r) => { const i = ++id; waits.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); }) };
}

const page = await connect((await targets()).find((t) => t.type === "page" && t.url.includes("workbench")).webSocketDebuggerUrl);
const evaluate = async (expression) => (await page.send("Runtime.evaluate", { expression, returnByValue: true })).result.result?.value;
async function key(k, modifiers = 0) {
  const code = k === "Enter" || k === "Escape" ? k : `Key${k.toUpperCase()}`;
  const vk = k === "Enter" ? 13 : k === "Escape" ? 27 : k.toUpperCase().charCodeAt(0);
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", modifiers, key: k, code, windowsVirtualKeyCode: vk, ...(k === "Enter" ? { text: "\r" } : {}) });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, key: k, code, windowsVirtualKeyCode: vk });
}
const type = (text) => page.send("Input.insertText", { text });

/** Befehl über die Palette, aber nur ausführen, wenn oben genau dieser Befehl steht */
async function command(title) {
  // Kurz nach dem Start reagiert das Fenster manchmal noch nicht: bis zu drei Versuche
  for (let attempt = 1; attempt <= 3; attempt++) {
    await key("p", 10); // Strg+Umschalt+P
    await sleep(800);
    await type(title);
    await sleep(1000);
    const first = await evaluate("document.querySelector('.quick-input-list .monaco-list-row')?.textContent ?? ''");
    if (first.includes(title.replace(/^Lenzo: /, ""))) { await key("Enter"); await sleep(1500); return; }
    await key("Escape");
    await sleep(2000);
    if (attempt === 3) throw new Error(`Palette zeigt nicht «${title}», sondern «${first}»`);
  }
}

/** JS in der Webview, die `marker` enthält (eigene Ziele, darin ein inneres iframe) */
async function inView(marker, body) {
  for (const t of (await targets()).filter((t) => t.type === "iframe")) {
    const c = await connect(t.webSocketDebuggerUrl);
    const expr = `(() => { const docs = [document]; const walk = (d) => { for (const f of d.querySelectorAll("iframe")) { try { if (f.contentDocument) { docs.push(f.contentDocument); walk(f.contentDocument); } } catch {} } }; walk(document); const doc = docs.find((d) => d.querySelector(${JSON.stringify(marker)})); return doc ? (${body})(doc) : undefined; })()`;
    const r = await c.send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
    c.ws.close();
    if (r.result?.result?.value !== undefined) return r.result.result.value;
  }
  throw new Error(`Ansicht mit ${marker} nicht gefunden`);
}

async function say(text) {
  await inView(".composer", `(d) => { d.querySelector("textarea").focus(); return 1; }`);
  await sleep(300);
  await type(text);
  await sleep(200);
  await key("Enter");
  for (let i = 0; i < 20; i++) { await sleep(500); if (!(await inView(".composer", `(d) => !!d.querySelector(".working")`))) break; }
  await sleep(500);
}
const pick = (provider, label) => inView(".composer", `(d) => new Promise((ok) => {
  d.querySelector(".model-btn").click();
  setTimeout(() => {
    const g = [...d.querySelectorAll(".model-menu [role=group]")].find((x) => x.getAttribute("aria-label") === ${JSON.stringify(provider)});
    const b = [...(g?.querySelectorAll("button") ?? [])].find((x) => x.querySelector(".who")?.textContent.trim() === ${JSON.stringify(label)});
    if (!b) return ok(false);
    b.click(); ok(true);
  }, 300);
})`);
const label = () => inView(".composer", `(d) => d.querySelector(".model-btn .model-name")?.textContent.trim()`);
const hasLogo = () => inView(".composer", `(d) => !!d.querySelector(".model-btn .provider-logo")`);
const lastCall = () => readFileSync(join(E, "agents.log"), "utf8").trim().split("\n").filter(Boolean).at(-1) ?? "";
const argsOf = (line) => JSON.parse(line.slice(line.indexOf(" ") + 1));
const shot = async (name) => { const r = await page.send("Page.captureScreenshot", { format: "png" }); writeFileSync(join(E, `${name}.png`), Buffer.from(r.result.data, "base64")); };

await page.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await sleep(800);
await command("Lenzo: Open agent chat");
await sleep(1500);

assert.equal(await label(), "Claude Code · Default", "Start mit Claude Code, Standardmodell");
assert.ok(await hasLogo(), "Logo des Anbieters im Knopf");
await say("Hello in the default model");
let a = argsOf(lastCall());
assert.ok(lastCall().startsWith("claude") && !a.includes("--model") && !a.includes("--resume"), "1. Nachricht: Claude ohne Modell und ohne Resume");

assert.ok(await pick("Claude Code", "Sonnet"), "Sonnet wählbar");
await say("Now with Sonnet");
a = argsOf(lastCall());
assert.equal(a[a.indexOf("--model") + 1], "sonnet", "2. Nachricht: --model sonnet");
assert.equal(a[a.indexOf("--resume") + 1], "sess-claude-1", "2. Nachricht: Verlauf bleibt (--resume)");

assert.ok(await pick("Codex", "Default"), "Codex wählbar");
await shot("model-switch");
await say("Now with Codex");
a = argsOf(lastCall());
assert.ok(lastCall().startsWith("codex"), "3. Nachricht: Codex");
assert.equal(a[a.indexOf("-s") + 1], "workspace-write", "Codex nur im Projekt");
assert.ok(!a.includes("--dangerously-bypass-approvals-and-sandbox") && !a.includes("resume"), "Codex nie ohne Sandbox, neues Gespräch");

await say("Second Codex message");
a = argsOf(lastCall());
assert.deepEqual(a.slice(-2), ["resume", "thread-codex-1"], "4. Nachricht: Codex setzt den Faden fort");

assert.ok(await pick("Claude Code", "Opus"), "Opus wählbar");
await say("Back to Claude Opus");
a = argsOf(lastCall());
assert.ok(lastCall().startsWith("claude") && a[a.indexOf("--model") + 1] === "opus" && !a.includes("--resume"), "5. Nachricht: Opus, neues Gespräch");
assert.equal(await label(), "Claude Code · Opus");

const chat = await inView(".composer", `(d) => d.querySelector(".chat-log").innerText`);
for (const s of ["Claude: Hello", "Codex: Now with Codex", "Codex: Second", "Claude: Back"]) assert.ok(chat.includes(s), `Antwort im Chat: ${s}`);
await inView(".composer", `(d) => { d.querySelector(".model-btn").click(); return 1; }`);
await sleep(400);
await shot("model-menu");
await inView(".composer", `(d) => { d.querySelector(".model-btn").click(); return 1; }`);
await page.send("Emulation.clearDeviceMetricsOverride");
console.log("Modellwahl: alle Prüfungen bestanden");
process.exit(0);
