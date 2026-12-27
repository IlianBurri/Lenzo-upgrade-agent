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
const LIMITS = { maxMessage: 256 * 1024, maxPerRoom: 32, perSecond: 60, rooms: 5000 };

export function start(port = Number(process.env.PORT ?? 8787), host = process.env.HOST ?? "0.0.0.0", page = process.env.HANDY_DIR ?? fileURLToPath(new URL("../handy/dist", import.meta.url))) {
  /** @type {Map<string, Set<import("ws").WebSocket>>} */
  const rooms = new Map();
  const boxes = mailboxes(), files = pageFiles(page);
  const sweep = setInterval(() => boxes.sweep(), 600_000);
  sweep.unref();
  const http = createServer((req, res) => {
    if (servePage(files, req, res)) return;
    res.writeHead(req.url === "/" ? 200 : 404, { "content-type": "text/plain; charset=utf-8" });
    res.end(req.url === "/" ? "lenzo-relay ok\n" : "nicht gefunden\n");
  });
  const wss = new WebSocketServer({ noServer: true, maxPayload: LIMITS.maxMessage });

  http.on("upgrade", (req, socket, head) => {
    let path = "";
    try { path = new URL(req.url ?? "", "http://x").pathname; } catch { /* ungültig */ }
    const box = boxes.match(path);
    if (box) { wss.handleUpgrade(req, socket, head, (ws) => { const b = boxes.join(box, ws); wire(ws, b.message, b.close, 15_000); }); return; }
    const m = ROOM.exec(path);
    const room = m && rooms.get(m[1]);
    if (!m || (room && room.size >= LIMITS.maxPerRoom) || (!room && rooms.size >= LIMITS.rooms)) {
      socket.end("HTTP/1.1 400 Bad Request\r\n\r\n");
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => join(m[1], ws));
  });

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
      if (!alive) { clearInterval(beat); ws.terminate(); return; }
      alive = false;
      ws.ping();
    }, every);
    ws.on("close", () => { clearInterval(beat); onClose(); });
  }

  return new Promise((resolve) => http.listen(port, host, () => {
    const addr = http.address();
    resolve({
      port: typeof addr === "object" && addr ? addr.port : port,
      rooms, boxes,
      close: () => new Promise((done) => { clearInterval(sweep); for (const c of wss.clients) c.terminate(); wss.close(); http.close(() => done()); }),
    });
  }));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  start().then(({ port }) => console.log(`lenzo-relay läuft auf Port ${port}`));
}
