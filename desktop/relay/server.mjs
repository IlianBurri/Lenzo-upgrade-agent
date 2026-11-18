// Lenzo-Relay: leitet Nachrichten zwischen den Mitgliedern eines Live-Teams weiter. Mehr nicht.
// Die Inhalte sind auf den Rechnern der Mitglieder verschlüsselt (desktop/src/liveTeam.ts); hier kommt nur
// unlesbarer Text an. Nichts wird gespeichert: ein Raum lebt, solange jemand verbunden ist.
//
// Verbindung: ws(s)://<host>/r/<raum>   Raum = zufällige ID aus dem Einladungslink (16–64 Zeichen, a-z A-Z 0-9 _ -)
import { createServer } from "node:http";
import { WebSocketServer } from "ws";

const ROOM = /^\/r\/([A-Za-z0-9_-]{16,64})$/;
export const LIMITS = { maxMessage: 256 * 1024, maxPerRoom: 32, perSecond: 60, rooms: 5000 };

export function start(port = Number(process.env.PORT ?? 8787), host = process.env.HOST ?? "0.0.0.0") {
  /** @type {Map<string, Set<import("ws").WebSocket>>} */
  const rooms = new Map();
  const http = createServer((req, res) => {
    res.writeHead(req.url === "/" ? 200 : 404, { "content-type": "text/plain; charset=utf-8" });
    res.end(req.url === "/" ? "lenzo-relay ok\n" : "nicht gefunden\n");
  });
  const wss = new WebSocketServer({ noServer: true, maxPayload: LIMITS.maxMessage });

  http.on("upgrade", (req, socket, head) => {
    const m = ROOM.exec(new URL(req.url ?? "", "http://x").pathname);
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
    let alive = true, count = 0, window = Date.now();
    ws.on("pong", () => { alive = true; });
    ws.on("message", (data, binary) => {
      // Einfache Bremse gegen Fluten: höchstens `perSecond` Nachrichten pro Sekunde und Verbindung
      const now = Date.now();
      if (now - window > 1000) { window = now; count = 0; }
      if (++count > LIMITS.perSecond || binary) return;
      for (const peer of room) if (peer !== ws && peer.readyState === 1) peer.send(data.toString());
    });
    ws.on("close", () => {
      room.delete(ws);
      if (room.size === 0) rooms.delete(id);
    });
    ws.on("error", () => ws.terminate());
    // Tote Verbindungen alle 30 Sekunden aufräumen
    const beat = setInterval(() => {
      if (!alive) { clearInterval(beat); ws.terminate(); return; }
      alive = false;
      ws.ping();
    }, 30_000);
    ws.on("close", () => clearInterval(beat));
  }

  return new Promise((resolve) => http.listen(port, host, () => {
    const addr = http.address();
    resolve({
      port: typeof addr === "object" && addr ? addr.port : port,
      rooms,
      close: () => new Promise((done) => { for (const c of wss.clients) c.terminate(); wss.close(); http.close(() => done()); }),
    });
  }));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  start().then(({ port }) => console.log(`lenzo-relay läuft auf Port ${port}`));
}
