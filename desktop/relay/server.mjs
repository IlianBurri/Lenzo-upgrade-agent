// Lenzo-Relay: leitet Nachrichten zwischen den Mitgliedern eines Live-Teams weiter. Mehr nicht.
// Die Inhalte sind auf den Rechnern der Mitglieder verschlüsselt (desktop/src/liveTeam.ts); hier kommt nur
// unlesbarer Text an. Nichts wird gespeichert: ein Raum lebt, solange jemand verbunden ist.
// Für das Handy gibt es daneben einen Briefkasten (/h/, mailbox.mjs) und die Seite selbst (page.mjs).
//
// Verbindung: ws(s)://<host>/r/<raum>   Raum = zufällige ID aus dem Einladungslink (16–64 Zeichen, a-z A-Z 0-9 _ -)
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";
import { mailboxes } from "./mailbox.mjs";
import { pageFiles, servePage } from "./page.mjs";

const ROOM = /^\/r\/([A-Za-z0-9_-]{16,64})$/;
const LIMITS = { maxMessage: 256 * 1024, maxPerRoom: 32, perSecond: 60, rooms: 5000, backlog: 8 * 1024 * 1024,
  /** Pro Internetadresse. Eine ganze Schule teilt sich oft eine einzige, darum grosszügig. */ perIp: 600, joinsPerMinute: 1200 };

/** Internetadresse der Gegenseite. Hinter einem Anbieter steht sie in einem Kopfeintrag (CLIENT_IP_HEADER), den er selbst
 *  setzt. Ohne diese Einstellung zählt nur die echte Verbindung: sonst könnte jeder eine beliebige Adresse behaupten. */
export function clientIp(req, header = "") {
  const v = header ? String(req.headers[header.toLowerCase()] ?? "") : "";
  // Der Anbieter hängt hinten an, davor kann alles stehen
  const ip = (v.split(",").pop().trim() || req.socket.remoteAddress || "?").toLowerCase().replace(/^::ffff:(?=\d+\.)/, "");
  if (!ip.includes(":")) return ip;
  // IPv6: ein Anschluss hat Milliarden Adressen, gemeinsam ist ihnen die vordere Hälfte
  const [head, tail] = ip.split("::"), front = head.split(":").filter(Boolean), back = (tail ?? "").split(":").filter(Boolean);
  return (tail === undefined ? front : [...front, ...Array(Math.max(0, 8 - front.length - back.length)).fill("0"), ...back]).slice(0, 4).join(":");
}

export function start(port = Number(process.env.PORT ?? 8787), host = process.env.HOST ?? "0.0.0.0", page = process.env.HANDY_DIR ?? fileURLToPath(new URL("../handy/dist", import.meta.url)), { header = process.env.CLIENT_IP_HEADER ?? "", limits = LIMITS, box: boxLimits = undefined } = {}) {
  /** @type {Map<string, Set<import("ws").WebSocket>>} */
  const rooms = new Map();
  const boxes = mailboxes(boxLimits), files = pageFiles(page);
  const sweep = setInterval(() => boxes.sweep(), 600_000);
  sweep.unref();
  /** Offene Verbindungen und neue pro Minute, je Internetadresse. Nur Zahlen, nur im Speicher. */
  const open = new Map();
  let joins = new Map(), minute = Date.now();
  const allowed = (ip) => {
    if (Date.now() - minute > 60_000) { minute = Date.now(); joins = new Map(); }
    const n = (joins.get(ip) ?? 0) + 1;
    joins.set(ip, n);
    return n <= limits.joinsPerMinute && (open.get(ip) ?? 0) < limits.perIp;
  };
  const refuse = (socket, line) => { socket.on("error", () => {}); socket.end(`HTTP/1.1 ${line}\r\nConnection: close\r\n\r\n`); };
  const http = createServer((req, res) => {
    // Für den Anbieter: läuft der Dienst?
    if (req.url === "/health") { res.writeHead(200, { "content-type": "text/plain", "cache-control": "no-store" }); res.end("ok\n"); return; }
    if (servePage(files, req, res)) return;
    res.writeHead(req.url === "/" ? 200 : 404, { "content-type": "text/plain; charset=utf-8" });
    res.end(req.url === "/" ? "lenzo-relay ok\n" : "nicht gefunden\n");
  });
  const wss = new WebSocketServer({ noServer: true, maxPayload: LIMITS.maxMessage });

  http.on("upgrade", (req, socket, head) => {
    let path = "";
    try { path = new URL(req.url ?? "", "http://x").pathname; } catch { /* ungültig */ }
    const ip = clientIp(req, header);
    if (!allowed(ip)) { refuse(socket, "429 Too Many Requests"); return; }
    const box = boxes.match(path, ip);
    if (box) { wss.handleUpgrade(req, socket, head, (ws) => { count(ip, ws); const b = boxes.join(box, ws); wire(ws, b.message, b.close, 15_000); }); return; }
    const m = ROOM.exec(path);
    const room = m && rooms.get(m[1]);
    if (!m || (room && room.size >= LIMITS.maxPerRoom) || (!room && rooms.size >= LIMITS.rooms)) {
      refuse(socket, "400 Bad Request");
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => { count(ip, ws); join(m[1], ws); });
  });

  function count(ip, ws) {
    open.set(ip, (open.get(ip) ?? 0) + 1);
    ws.on("close", () => { const n = (open.get(ip) ?? 1) - 1; if (n > 0) open.set(ip, n); else open.delete(ip); });
  }

  function join(id, ws) {
    const room = rooms.get(id) ?? new Set();
    rooms.set(id, room);
    room.add(ws);
    wire(ws, (text) => { for (const peer of room) if (peer !== ws && peer.readyState === 1) peer.send(text); }, () => {
      room.delete(ws);
      if (room.size === 0) rooms.delete(id);
    });
  }

  /** Bremse, Lebenszeichen und Aufräumen für jede Verbindung */
  function wire(ws, onText, onClose, every = 30_000) {
    let alive = true, count = 0, window = Date.now();
    ws.on("pong", () => { alive = true; });
    ws.on("message", (data, binary) => {
      // Einfache Bremse gegen Fluten: höchstens `perSecond` Nachrichten pro Sekunde und Verbindung
      const now = Date.now();
      if (now - window > 1000) { window = now; count = 0; }
      if (++count > LIMITS.perSecond || binary) return;
      onText(data.toString());
    });
    ws.on("error", () => ws.terminate());
    // Tote Verbindungen aufräumen
    const beat = setInterval(() => {
      // Tot, oder so langsam, dass sich hier alles staut
      if (!alive || ws.bufferedAmount > LIMITS.backlog) { clearInterval(beat); ws.terminate(); return; }
      alive = false;
      ws.ping();
    }, every);
    ws.on("close", () => { clearInterval(beat); onClose(); });
  }

  return new Promise((resolve) => http.listen(port, host, () => {
    const addr = http.address();
    resolve({
      port: typeof addr === "object" && addr ? addr.port : port,
      rooms, boxes, open,
      close: () => new Promise((done) => { clearInterval(sweep); for (const c of wss.clients) c.terminate(); wss.close(); http.close(() => done()); }),
    });
  }));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  start().then((relay) => {
    console.log(`lenzo-relay läuft auf Port ${relay.port}`);
    // Der Anbieter startet neu: sauber schliessen, Handys und Laptops verbinden sich von selbst wieder
    for (const s of ["SIGTERM", "SIGINT"]) process.once(s, () => { void relay.close().then(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); });
  });
}
