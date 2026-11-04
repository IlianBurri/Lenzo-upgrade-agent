// Smoke-Test für EMBERFALL: startet den Server, öffnet das Spiel in einem
// unsichtbaren Browser und schlägt fehl, wenn JavaScript-Fehler auftreten
// (z. B. weil eine Three.js-Funktion nach einem Update nicht mehr existiert).
//
// Einrichten (einmalig, im EMBERFALL-Ordner):
//   mkdir scripts && kopiere diese Datei nach scripts/smoke.mjs
//   npm install --save-dev playwright
//   npx playwright install chromium
// Ausführen:
//   node scripts/smoke.mjs
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const PORT = 3123;
const URL = `http://localhost:${PORT}`;
const WAIT_MS = 8000; // so lange "spielt" der Test nach dem Laden

const server = spawn(process.execPath, ["server/server.js", "--no-open", "--port", String(PORT)], {
  stdio: ["ignore", "pipe", "inherit"],
});

const stop = (code) => { server.kill(); process.exit(code); };

try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Server startet nicht")), 20000);
    server.stdout.on("data", (d) => { if (String(d).includes(`localhost:${PORT}`)) { clearTimeout(timer); resolve(); } });
    server.on("exit", (c) => reject(new Error(`Server beendet mit Code ${c}`)));
  });

  const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await browser.newPage();
  const errors = [];

  page.on("pageerror", (e) => errors.push(`Uncaught: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`console.error: ${m.text()}`);
    // Three.js meldet veraltete APIs als Warnung ("THREE.… has been deprecated") – die zählen auch.
    if (m.type() === "warning" && /THREE\..*(deprecat|removed|renamed)/i.test(m.text())) errors.push(`Three.js-Warnung: ${m.text()}`);
  });
  page.on("response", (r) => { if (r.status() >= 400 && r.url().includes("/vendor/")) errors.push(`${r.status()} ${r.url()}`); });

  await page.goto(URL, { waitUntil: "load" });
  await page.waitForTimeout(WAIT_MS);

  const loading = await page.locator("#loading").isVisible().catch(() => false);
  if (loading) errors.push("Ladebildschirm verschwindet nicht – das Spiel startet nicht.");

  await browser.close();

  if (errors.length) {
    console.error(`❌ ${errors.length} Problem(e):\n- ` + [...new Set(errors)].join("\n- "));
    stop(1);
  }
  console.log("✅ EMBERFALL lädt ohne Fehler.");
  stop(0);
} catch (err) {
  console.error("❌", err.message);
  stop(1);
}
