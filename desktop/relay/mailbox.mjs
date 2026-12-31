// Briefkasten zwischen einem Handy und seinem Laptop (desktop/src/phoneLine.ts). Beide sind oft nicht gleichzeitig da:
// der Laptop ohne Netz, die Seite auf dem Handy zu. Darum hebt der Vermittler hier etwas auf, anders als bei /r/.
//
// Verbindung: ws(s)://<host>/h/<raum>/l (Laptop) und /h/<raum>/h (Handy). Alle Inhalte (d) sind verschlüsselt.
// - Vom Laptop: benannte Fächer (s). Ein neuer Inhalt ersetzt den alten, das Handy bekommt beim Verbinden den letzten Stand.
// - Vom Handy: Aufträge (id). Sie bleiben liegen, bis der Laptop sie bestätigt.
// Alles nur im Speicher und begrenzt. Nach einem Neustart schickt das Handy Unbestätigtes nochmals, der Laptop seinen Stand.
export const BOX = { slots: 40, slotBytes: 1536 * 1024, cmds: 100, cmdBytes: 256 * 1024, phones: 4, rooms: 5000, allBytes: 256 * 1024 * 1024, /** Je Internetadresse, die einen Raum aufgemacht hat */ ipRooms: 500, ipBytes: 96 * 1024 * 1024, ttl: 48 * 3600_000 };
const PATH = /^\/h\/([A-Za-z0-9_-]{16,64})\/([lh])$/, NAME = /^[\w:.-]{1,80}$/;

export function mailboxes(limits = BOX, now = Date.now) {
  /** @type {Map<string, any>} */
  const rooms = new Map();
  let bytes = 0;
  /** Räume und Bytes je Adresse, damit niemand allein den ganzen Speicher füllt */
  const owners = new Map();
  const owner = (ip) => { let o = owners.get(ip); if (!o) owners.set(ip, o = { rooms: 0, bytes: 0 }); return o; };
  const gone = (room, r) => { rooms.delete(room); if (--r.owner.rooms <= 0) owners.delete(r.ip); };
  const tell = (ws, m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
  const all = (r, m) => { for (const h of r.phones) tell(h, m); };
  const put = (r, map, key, d) => { cut(r, map, key); map.set(key, d); bytes += d.length; r.owner.bytes += d.length; };
  const cut = (r, map, key) => { const old = map.get(key); if (old !== undefined) { bytes -= old.length; r.owner.bytes -= old.length; map.delete(key); } return old !== undefined; };
  const tight = (r, more) => bytes + more > limits.allBytes || r.owner.bytes + more > (limits.ipBytes ?? Infinity);
  const size = (map) => { let n = 0; for (const d of map.values()) n += d.length; return n; };
  const empty = (r) => { for (const m of [r.slots, r.cmds]) for (const k of [...m.keys()]) cut(r, m, k); };

  function fromLaptop(r, m) {
    if (m.t === "ack" && typeof m.id === "string") cut(r, r.cmds, m.id);
    else if (m.t === "drop" && typeof m.s === "string") { if (cut(r, r.slots, m.s)) all(r, { t: "drop", s: m.s }); }
    else if (m.t === "slot" && NAME.test(m.s) && typeof m.d === "string") {
      const have = r.slots.get(m.s)?.length ?? 0;
      if ((!r.slots.has(m.s) && r.slots.size >= limits.slots) || size(r.slots) - have + m.d.length > limits.slotBytes || tight(r, m.d.length - have)) { tell(r.laptop, { t: "full", s: m.s }); return; }
      put(r, r.slots, m.s, m.d);
      all(r, { t: "slot", s: m.s, d: m.d });
    }
    // Getrennt: alles weg, nur der Abschied bleibt für das Handy liegen
    else if (m.t === "end" && typeof m.d === "string" && m.d.length < 4096) { empty(r); put(r, r.slots, "ende", m.d); all(r, { t: "slot", s: "ende", d: m.d }); }
  }
  function fromPhone(r, ws, m) {
    // Nur für den Moment (was das Handy gerade anschaut): wird nicht aufgehoben
    if (m.t === "hey" && typeof m.d === "string" && m.d.length < 4096) { tell(r.laptop, { t: "hey", d: m.d }); return; }
    if (m.t !== "cmd" || !NAME.test(m.id) || typeof m.d !== "string") return;
    if (!r.cmds.has(m.id)) {
      if (r.cmds.size >= limits.cmds || size(r.cmds) + m.d.length > limits.cmdBytes || tight(r, m.d.length)) { tell(ws, { t: "full", id: m.id }); return; }
      put(r, r.cmds, m.id, m.d);
    }
    tell(r.laptop, { t: "cmd", id: m.id, d: m.d });
    tell(ws, { t: "got", id: m.id });
  }

  return {
    rooms,
    bytes: () => bytes,
    /** Darf diese Adresse hinein? null, wenn nicht. */
    match(path, ip = "") {
      const m = PATH.exec(path);
      if (!m) return null;
      const r = rooms.get(m[1]);
      if (!r && (rooms.size >= limits.rooms || (owners.get(ip)?.rooms ?? 0) >= (limits.ipRooms ?? Infinity))) return null;
      if (m[2] === "h" && r && r.phones.size >= limits.phones) return null;
      return { room: m[1], laptop: m[2] === "l", ip };
    },
    join({ room, laptop, ip = "" }, ws) {
      let r = rooms.get(room);
      if (!r) { r = { slots: new Map(), cmds: new Map(), phones: new Set(), laptop: null, seen: 0, at: now(), ip, owner: owner(ip) }; r.owner.rooms++; rooms.set(room, r); }
      if (laptop) {
        // Nach einem Netzwechsel hängt die alte Leitung manchmal noch: die neue gilt
        const old = r.laptop;
        r.laptop = ws;
        old?.terminate();
        r.seen = now();
        all(r, { t: "peer", on: true, at: r.seen });
        tell(ws, { t: "peer", on: r.phones.size > 0, at: now() });
        tell(ws, { t: "have", list: [...r.slots.keys()] });
        for (const [id, d] of r.cmds) tell(ws, { t: "cmd", id, d });
      } else {
        r.phones.add(ws);
        tell(ws, { t: "peer", on: !!r.laptop, at: r.seen });
        for (const [s, d] of r.slots) tell(ws, { t: "slot", s, d });
        tell(r.laptop, { t: "peer", on: true, at: now() });
      }
      return {
        message(text) {
          let m;
          try { m = JSON.parse(text); } catch { return; }
          if (!m || typeof m !== "object") return;
          r.at = now();
          // Lebenszeichen: im Browser merkt man sonst lange nicht, dass die Leitung tot ist
          if (m.t === "ping") { tell(ws, { t: "pong" }); return; }
          if (laptop) { if (r.laptop === ws) fromLaptop(r, m); } else fromPhone(r, ws, m);
        },
        close() {
          r.at = now();
          if (laptop) {
            if (r.laptop !== ws) return;
            r.laptop = null; r.seen = now();
            all(r, { t: "peer", on: false, at: r.seen });
          } else { r.phones.delete(ws); if (!r.phones.size) tell(r.laptop, { t: "peer", on: false, at: now() }); }
          if (!r.laptop && !r.phones.size && !r.slots.size && !r.cmds.size && rooms.get(room) === r) gone(room, r);
        },
      };
    },
    /** Vergessenes wegräumen: niemand verbunden und lange nichts mehr passiert */
    sweep() { for (const [id, r] of rooms) if (!r.laptop && !r.phones.size && now() - r.at > limits.ttl) { empty(r); gone(id, r); } },
  };
}
