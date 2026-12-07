// Die 3D-Szene: Inseln, Figuren, Kamera, Klicks. Sie bekommt nur den Stand der Projekte (model.ts) und meldet zurück,
// wohin geklickt wurde. Schilder und Sprechblasen sind HTML (WorldView.tsx), die Szene schiebt sie an die richtige Stelle.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Figure, type Pose } from "./figure";
import { disposeTree } from "./kit";
import { plan, type Plan } from "./ground";
import type { Look } from "./look";
import { VISIT_MS, goalOf, islandAt, placeOf, route, seeded, type Errand, type Goal, type Place, type Pt, type WorldPerson, type WorldProject } from "./model";

export interface Talk { key: string; town: string; who: string; to: string; kind: Errand["kind"] }
export interface SceneEvents {
  /** Kamera ist nah an dieser Insel (null = grosse Karte) */
  onNear: (town: string | null) => void;
  onPerson: (town: string, person: string) => void;
  onHover: (key: string | null) => void;
  onTalk: (talks: Talk[]) => void;
  onLost: () => void;
}
interface Fig {
  p: WorldPerson; place: Place; n: number; goal: Goal; body: Figure; hit: THREE.Mesh;
  x: number; z: number; face: number; path: Pt[]; speed: number;
  /** Wohin die Figur unterwegs ist oder wo sie steht */
  spot: string; atWork: boolean; pauseUntil: number; cheerUntil: number; holdUntil: number;
  errands: Errand[]; errand: { e: Errand; talking: boolean; since: number; until: number } | null; listens: boolean;
}
interface Town { data: WorldProject; at: Pt; plan: Plan; ground: THREE.Group; figs: Map<string, Fig>; beacon: THREE.Mesh; hit: THREE.Mesh; random: () => number; node: THREE.Group }

const NEAR = 40, TALK_S = 3.6;
/** Schon gezeigte Besuche, auch über das Schliessen der Welt hinweg */
const shown = new Set<number>();
const hidden = new THREE.MeshBasicMaterial({ visible: false });
export const townKey = (town: string) => `t:${town}`;
export const personKey = (town: string, person: string) => `p:${town}:${person}`;

export class WorldScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(38, 1, 0.5, 900);
  private controls: OrbitControls;
  private sun = new THREE.DirectionalLight();
  private sky = new THREE.HemisphereLight();
  private lamp = new THREE.PointLight("#ffc57a", 0, 17, 1.3);
  private sea: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private stars: THREE.Points;
  private towns = new Map<string, Town>();
  private labels = new Map<string, HTMLElement>();
  private near: string | null = null;
  private hover: string | null = null;
  private flight: { from: THREE.Vector3; to: THREE.Vector3; fromT: THREE.Vector3; toT: THREE.Vector3; t: number } | null = null;
  private time = 0; private last = 0; private raf = 0; private tick = 0; private active = 0;
  private size = { w: 1, h: 1 };
  private placed = false;
  private bits: THREE.InstancedMesh; private bit: { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; size: number; fall: number }[] = []; private bitAt = 0;
  private talks: Talk[] = [];
  private drop: (() => void)[] = [];

  constructor(private canvas: HTMLCanvasElement, private look: Look, private night: boolean, private still: boolean, private ev: SceneEvents, embedded = false) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "low-power" });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.04;
    this.sea = new THREE.Mesh(new THREE.CircleGeometry(700, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial());
    this.sea.position.y = -0.92;
    this.bits = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), 140);
    this.bits.frustumCulled = false;
    for (let i = 0; i < 140; i++) { this.bit.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, size: 0, fall: 0 }); this.bits.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0)); this.bits.setColorAt(i, new THREE.Color("#fff")); }
    const random = seeded("sterne"), dots = new Float32Array(1100 * 3), v = new THREE.Vector3();
    for (let i = 0; i < 1100; i++) v.set(random() - 0.5, random() - 0.5, random() - 0.5).normalize().multiplyScalar(420 + random() * 60).toArray(dots, i * 3);
    this.stars = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(dots, 3)), new THREE.PointsMaterial({ color: "#dfe7ff", size: 2, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85, depthWrite: false }));
    this.stars.frustumCulled = false;
    this.scene.add(this.sun, this.sun.target, this.sky, this.lamp, this.sea, this.bits, this.stars);

    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, { enableDamping: !still, dampingFactor: 0.09, minDistance: 11, maxPolarAngle: 1.3, minPolarAngle: 0.25, zoomSpeed: 0.8, screenSpacePanning: false });
    // Auf einer Webseite gehören Mausrad und senkrechtes Wischen der Seite, gedreht wird nur durch Ziehen zur Seite
    if (embedded) { this.controls.enableZoom = false; this.controls.enablePan = false; canvas.style.touchAction = "pan-y"; }
    this.controls.addEventListener("start", () => { this.flight = null; });
    this.controls.addEventListener("change", () => { this.active = performance.now(); if (this.still) this.draw(); });
    this.camera.position.set(0, 40, 50);

    // Klick (nicht Ziehen) auf Figur oder Insel
    let down: { x: number; y: number } | null = null;
    this.on(canvas, "pointerdown", (e) => { down = { x: e.clientX, y: e.clientY }; });
    this.on(canvas, "pointerup", (e) => {
      const d = down; down = null;
      if (!d || e.button !== 0 || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) return;
      const hit = this.pick(e);
      if (hit?.person !== undefined) this.ev.onPerson(hit.town, hit.person);
      else if (hit && hit.town !== this.near) this.fly(hit.town);
    });
    this.on(canvas, "pointermove", (e) => {
      if (e.buttons) return;
      const hit = this.pick(e), key = !hit ? null : hit.person !== undefined ? personKey(hit.town, hit.person) : hit.town !== this.near ? townKey(hit.town) : null;
      if (key === this.hover) return;
      this.hover = key; canvas.style.cursor = key ? "pointer" : ""; this.ev.onHover(key);
    });
    this.on(canvas, "pointerleave", () => { if (this.hover) { this.hover = null; this.ev.onHover(null); } });
    const lost = (e: Event) => { e.preventDefault(); this.ev.onLost(); };
    canvas.addEventListener("webglcontextlost", lost); this.drop.push(() => canvas.removeEventListener("webglcontextlost", lost));
    this.light();
  }
  private on<K extends "pointerdown" | "pointerup" | "pointermove" | "pointerleave">(el: HTMLElement, type: K, fn: (e: PointerEvent) => void) { el.addEventListener(type, fn); this.drop.push(() => el.removeEventListener(type, fn)); }

  // ---------- Stand übernehmen ----------
  setProjects(list: WorldProject[]) {
    const ids = new Set(list.map((p) => p.id));
    for (const [id, t] of this.towns) if (!ids.has(id)) { this.remove(t); this.towns.delete(id); }
    let moved = false;
    list.forEach((data, i) => {
      const at = islandAt(i);
      let t = this.towns.get(data.id);
      if (!t) { t = this.build(data, at); this.towns.set(data.id, t); moved = true; }
      if (t.at.x !== at.x || t.at.z !== at.z) { t.at = at; t.node.position.set(at.x, 0, at.z); moved = true; }
      t.data = data;
      this.people(t);
    });
    if (moved) { this.limits(); if (!this.placed && this.size.w > 1) this.home(true); else if (this.near && !this.towns.has(this.near)) this.fly(null); }
    this.emitTalks();
    if (this.still) this.step(1);
  }
  private build(data: WorldProject, at: Pt): Town {
    const random = seeded(data.root), where = plan(seeded(`plan:${data.root}`)), ground = this.look.island(seeded(`${data.root}#${this.look.id}`), this.night, where), node = new THREE.Group();
    node.position.set(at.x, 0, at.z);
    // Lichtsäule: hier braucht dich jemand (auf der grossen Karte von weitem zu sehen)
    const column = new THREE.CylinderGeometry(1.5, 0.9, 13, 20, 1, true), n = column.attributes.position.count, rgba = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) rgba.set([1, 0.79, 0.3, column.attributes.position.getY(i) > 0 ? 0 : 1], i * 4);
    column.setAttribute("color", new THREE.BufferAttribute(rgba, 4));
    const beacon = new THREE.Mesh(column, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false, fog: false }));
    beacon.position.y = 6.5;
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 5, 12), hidden);
    hit.position.y = 1.5; hit.userData = { town: data.id };
    node.add(ground, beacon, hit);
    this.scene.add(node);
    return { data, at, plan: where, ground, figs: new Map(), beacon, hit, random, node };
  }
  private remove(t: Town) {
    for (const f of t.figs.values()) f.body.dispose();
    disposeTree(t.node); (t.beacon.material as THREE.Material).dispose(); t.node.removeFromParent();
  }
  private people(t: Town) {
    const asks = (id: string) => t.data.asks.filter((a) => a.agentId === id).length;
    const ids = new Set(t.data.people.map((p) => p.id));
    for (const [id, f] of t.figs) if (!ids.has(id)) { f.body.dispose(); t.figs.delete(id); }
    const used = new Map<Place, number>();
    t.data.people.forEach((p, i) => {
      const place = placeOf(p), n = used.get(place) ?? 0;
      used.set(place, n + 1);
      let f = t.figs.get(p.id);
      const goal = goalOf(p, asks(p.id));
      if (f && (f.place !== place || f.p.color !== p.color || f.p.name !== p.name)) { const pos = f; pos.body.dispose(); f.body = this.figure(t, p, place); f.hit = f.body.root.children[1] as THREE.Mesh; f.place = place; f.spot = ""; }
      if (!f) {
        const a = (i / Math.max(1, t.data.people.length)) * Math.PI * 2 + t.random(), body = this.figure(t, p, place);
        f = { p, place, n, goal, body, hit: body.root.children[1] as THREE.Mesh, x: Math.cos(a) * 3, z: Math.sin(a) * 3, face: a, path: [], speed: 1.5, spot: "", atWork: false, pauseUntil: this.time + t.random() * 4, cheerUntil: 0, holdUntil: 0, errands: [], errand: null, listens: false };
        t.figs.set(p.id, f);
        // Beim Öffnen stehen alle schon dort, wo sie hingehören
        const w = this.target(t, f);
        if (w) { f.x = w.x; f.z = w.z; f.face = w.face; f.spot = w.key; f.atWork = w.key.startsWith("arbeit"); }
        body.root.position.set(f.x, 0.06, f.z); body.root.rotation.y = f.face;
      } else {
        if (goal === "fertig" && f.goal !== "fertig") f.cheerUntil = this.time + 5;
        if (f.n !== n) f.spot = "";
        f.n = n; f.p = p; f.goal = goal;
      }
    });
    for (const v of t.data.visits) if (!shown.has(v.id) && Date.now() - v.at < VISIT_MS) { shown.add(v.id); t.figs.get(v.who)?.errands.push(v); }
  }
  private figure(t: Town, p: WorldPerson, place: Place) {
    const body = new Figure(p.name, p.color, place, this.look);
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 2.1, 8), hidden);
    hit.position.y = 1; hit.userData = { town: t.data.id, person: p.id };
    body.root.add(hit); body.root.scale.setScalar(1.12);
    t.node.add(body.root);
    return body;
  }
  setLook(look: Look, night: boolean) {
    if (look === this.look && night === this.night) return;
    const other = look !== this.look;
    this.look = look; this.night = night;
    this.light();
    for (const t of this.towns.values()) {
      disposeTree(t.ground); t.ground.removeFromParent();
      t.ground = look.island(seeded(`${t.data.root}#${look.id}`), night, t.plan); t.node.add(t.ground);
      if (other) for (const f of t.figs.values()) { f.body.dispose(); f.body = this.figure(t, f.p, f.place); f.hit = f.body.root.children[1] as THREE.Mesh; f.body.root.position.set(f.x, 0.06, f.z); f.body.root.rotation.y = f.face; }
    }
    if (this.still) this.step(1);
  }
  private light() {
    const s = this.look.sky(this.night);
    this.scene.background = new THREE.Color(s.background);
    this.scene.fog = new THREE.Fog(s.background, 80, 260);
    this.sea.visible = s.ground !== null; this.stars.visible = s.ground === null;
    if (s.ground) this.sea.material.color.set(s.ground);
    this.sun.color.set(s.sun); this.sun.intensity = s.sunPower;
    this.sky.color.set(s.up); this.sky.groundColor.set(s.down); this.sky.intensity = s.ambient;
    this.lamp.intensity = s.lamp; this.lamp.color.set(s.lampColor);
  }

  // ---------- Kamera ----------
  private limits() {
    const r = Math.max(0, ...[...this.towns.values()].map((t) => Math.hypot(t.at.x, t.at.z)));
    this.controls.maxDistance = Math.max(70, (r + 14) * 4);
    this.camera.far = Math.max(900, this.controls.maxDistance * 4); this.camera.updateProjectionMatrix();
  }
  /** Grosse Karte, bei einem einzigen Projekt gleich dessen Insel */
  home(jump = false) { this.placed = true; this.fly(this.towns.size === 1 ? [...this.towns.keys()][0] : null, jump); }
  fly(id: string | null, jump = false) {
    const t = id === null ? undefined : this.towns.get(id);
    const toT = new THREE.Vector3(), dir = new THREE.Vector3(0, 0.66, 1);
    let dist = 30;
    const aspect = Math.max(0.5, this.camera.aspect), narrow = Math.max(1, 1.45 / aspect);
    if (t) { toT.set(t.at.x, 1, t.at.z - 0.6); dist = Math.min(NEAR - 2, 25 * narrow); }
    else {
      const b = new THREE.Box3();
      for (const x of this.towns.values()) b.expandByPoint(new THREE.Vector3(x.at.x, 0, x.at.z));
      if (!b.isEmpty()) b.getCenter(toT);
      dir.set(0, 1, 0.95).normalize();
      // So weit weg, dass jede Insel samt Schild im Bild ist
      const cam = this.camera.clone(), p = new THREE.Vector3(), all = [...this.towns.values()].flatMap((x) => [[-13, 0, 0], [13, 0, 0], [0, 0, 13], [0, 14, -6]].map(([a, h, c]) => new THREE.Vector3(x.at.x + a, h, x.at.z + c)));
      for (dist = NEAR + 4; dist < this.controls.maxDistance; dist *= 1.05) {
        cam.position.copy(toT).addScaledVector(dir, dist); cam.lookAt(toT); cam.updateMatrixWorld();
        if (all.every((v) => { p.copy(v).project(cam); return Math.abs(p.x) < 0.96 && Math.abs(p.y) < 0.96; })) break;
      }
    }
    const to = toT.clone().addScaledVector(dir.normalize(), dist);
    if (jump || this.still) { this.camera.position.copy(to); this.controls.target.copy(toT); this.flight = null; this.controls.update(); if (this.still) this.draw(); }
    else this.flight = { from: this.camera.position.clone(), to, fromT: this.controls.target.clone(), toT, t: 0 };
  }
  private findNear() {
    const c = this.controls.target, d = this.camera.position.distanceTo(c);
    let best: string | null = null, min = 11;
    if (d < NEAR) for (const [id, t] of this.towns) { const x = Math.hypot(t.at.x - c.x, t.at.z - c.z); if (x < min) { min = x; best = id; } }
    if (best !== this.near) { this.near = best; this.ev.onNear(best); }
  }
  private pick(e: PointerEvent): { town: string; person?: string } | null {
    const r = this.canvas.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera);
    const t = this.near ? this.towns.get(this.near) : undefined;
    const person = t ? ray.intersectObjects([...t.figs.values()].map((f) => f.hit), false)[0] : undefined;
    const hit = person ?? ray.intersectObjects([...this.towns.values()].map((x) => x.hit), false)[0];
    return hit ? (hit.object.userData as { town: string; person?: string }) : null;
  }

  // ---------- Was die Figuren tun ----------
  private target(t: Town, f: Fig): { x: number; z: number; face: number; key: string; via?: Pt } | null {
    if (f.goal === "frage") {
      const n = [...t.figs.values()].filter((x) => x.goal === "frage").indexOf(f);
      return { ...t.plan.ask(Math.max(0, n)), key: `frage:${n}` };
    }
    if (f.goal === "frei" || (f.goal === "fertig" && this.time > f.cheerUntil)) return null;
    const w = t.plan.work(f.place, f.n);
    return { ...w.spot, via: w.via, key: `arbeit:${f.place}:${f.n}` };
  }
  private go(t: Town, f: Fig, to: Pt, speed: number, via?: Pt) {
    const start = { x: f.x, z: f.z };
    f.path = [];
    if (f.atWork) { const v = t.plan.work(f.place, f.n).via; f.path.push(v); start.x = v.x; start.z = v.z; f.atWork = false; }
    if (via) f.path.push(...route(start, via), to); else f.path.push(...route(start, to));
    f.speed = speed;
  }
  private walk(f: Fig, dt: number): boolean {
    let left = this.still ? Infinity : f.speed * dt;
    while (f.path.length) {
      const p = f.path[0], dx = p.x - f.x, dz = p.z - f.z, d = Math.hypot(dx, dz);
      if (d > 0.01) f.face = Math.atan2(dx, dz);
      if (d > left) { f.x += (dx / d) * left; f.z += (dz / d) * left; return false; }
      f.x = p.x; f.z = p.z; left -= d; f.path.shift();
    }
    return true;
  }
  private act(t: Town, f: Fig, dt: number): Pose {
    if (!f.errand && f.errands.length) {
      const e = f.errands.shift()!, host = t.figs.get(e.to);
      if (host) { f.errand = { e, talking: false, since: this.time, until: 0 }; f.path = []; f.spot = ""; }
    }
    if (f.errand) {
      const er = f.errand, host = t.figs.get(er.e.to);
      if (!host || this.time - er.since > 30) { this.endVisit(f, host); return "steht"; }
      if (er.talking) {
        if (this.time >= er.until) { this.endVisit(f, host); return "steht"; }
        f.face = Math.atan2(host.x - f.x, host.z - f.z); host.face = Math.atan2(f.x - host.x, f.z - host.z); host.listens = true;
        return "redet";
      }
      host.holdUntil = this.time + 1;
      if (!f.path.length) {
        const d = Math.hypot(f.x - host.x, f.z - host.z) || 1;
        const to = host.atWork ? t.plan.work(host.place, host.n).via : { x: host.x + ((f.x - host.x) / d) * 1.15, z: host.z + ((f.z - host.z) / d) * 1.15 };
        if (Math.hypot(f.x - to.x, f.z - to.z) < 0.35) { er.talking = true; er.until = this.time + TALK_S; this.emitTalks(); return "redet"; }
        this.go(t, f, to, 2.5);
      }
      this.walk(f, dt);
      return "geht";
    }
    if (f.listens) { f.listens = false; return "hört zu"; }
    const to = this.target(t, f);
    if (to) {
      if (f.spot !== to.key) { f.spot = to.key; this.go(t, f, to, f.goal === "frage" ? 2.4 : 1.9, to.via); }
      if (!this.walk(f, dt)) return "geht";
      f.face = to.face; f.atWork = to.key.startsWith("arbeit");
      return f.goal === "frage" ? "winkt" : f.goal === "fertig" ? "jubelt" : f.goal === "fehler" ? "ratlos" : f.goal === "wartet" ? "steht" : "arbeitet";
    }
    // Nichts zu tun: über den Platz spazieren, stehen bleiben, schauen. Wer Besuch bekommt, wartet.
    if (f.spot !== "frei") { f.spot = "frei"; f.path = []; f.pauseUntil = this.time + (f.atWork ? 0.5 : t.random() * 3); }
    if (this.time < f.holdUntil && !f.path.length) return "steht";
    if (f.path.length) { if (this.time < f.holdUntil) { f.path = []; return "steht"; } if (!this.walk(f, dt)) return "geht"; f.pauseUntil = this.time + 2.5 + t.random() * 7; }
    if (!this.still && this.time > f.pauseUntil) { const a = t.random() * Math.PI * 2, r = 2.5 + t.random() * 1.6; this.go(t, f, { x: Math.cos(a) * r, z: Math.sin(a) * r }, 1.1 + t.random() * 0.3); }
    return "steht";
  }
  private endVisit(f: Fig, host?: Fig) { f.errand = null; f.spot = ""; if (host) host.holdUntil = 0; this.emitTalks(); }
  private emitTalks() {
    const next: Talk[] = [];
    for (const [id, t] of this.towns) for (const f of t.figs.values()) if (f.errand?.talking) next.push({ key: personKey(id, f.p.id), town: id, who: f.p.id, to: f.errand.e.to, kind: f.errand.e.kind });
    if (JSON.stringify(next) !== JSON.stringify(this.talks)) { this.talks = next; this.ev.onTalk(next); }
  }

  // ---------- Teilchen am Arbeitsplatz ----------
  private sparks(dt: number) {
    const t = this.near ? this.towns.get(this.near) : undefined, m = new THREE.Matrix4(), c = new THREE.Color();
    if (t) for (const f of t.figs.values()) {
      if (!f.atWork || f.goal !== "arbeit" || f.errand) continue;
      const fx = this.look.fx[f.place];
      if (Math.random() > fx.rate * dt) continue;
      const b = this.bit[this.bitAt], r = () => (Math.random() - 0.5) * 2 * fx.spread;
      Object.assign(b, { x: t.at.x + f.x + Math.sin(f.face) * 0.75, y: 1.05, z: t.at.z + f.z + Math.cos(f.face) * 0.75, vx: r(), vy: fx.up * (0.7 + Math.random() * 0.6), vz: r(), life: 1.1, size: fx.size, fall: fx.fall });
      this.bits.setColorAt(this.bitAt, c.set(fx.colors[Math.floor(Math.random() * fx.colors.length)])); this.bits.instanceColor!.needsUpdate = true;
      this.bitAt = (this.bitAt + 1) % this.bit.length;
    }
    this.bit.forEach((b, i) => {
      if (b.life <= 0) return;
      b.life -= dt; b.vy -= b.fall * dt; b.x += b.vx * dt; b.y = Math.max(0.06, b.y + b.vy * dt); b.z += b.vz * dt;
      const s = b.life > 0 ? b.size * Math.min(1, b.life * 2.5) : 0;
      this.bits.setMatrixAt(i, m.makeRotationY(b.life * 5).scale(new THREE.Vector3(s, s, s)).setPosition(b.x, b.y, b.z));
      this.bits.instanceMatrix.needsUpdate = true;
    });
  }

  // ---------- Zeichnen ----------
  private step(dt: number) {
    this.time += dt;
    for (const t of this.towns.values()) {
      for (const f of t.figs.values()) {
        const pose = this.act(t, f, dt), r = f.body.root;
        r.position.set(f.x, 0.06, f.z);
        const turn = Math.atan2(Math.sin(f.face - r.rotation.y), Math.cos(f.face - r.rotation.y));
        r.rotation.y += turn * (this.still ? 1 : Math.min(1, dt * 10));
        f.body.pose(pose, this.still ? 0.2 : this.time, dt);
      }
      if (t.beacon.visible && !this.still) (t.beacon.material as THREE.MeshBasicMaterial).opacity = 0.45 + Math.sin(this.time * 2.6) * 0.2;
    }
    if (!this.still) this.sparks(dt);
    this.draw();
  }
  private draw() {
    this.findNear();
    const c = this.controls.target, d = this.camera.position.distanceTo(c), fog = this.scene.fog as THREE.Fog;
    fog.near = d + 50; fog.far = d + 260;
    // Schatten folgen der Kamera, damit sie nah scharf sind
    const half = this.near ? 17 : Math.min(90, d * 0.9), s = this.sun.shadow.camera;
    if (s.right !== half) { s.left = s.bottom = -half; s.right = s.top = half; s.near = 1; s.far = 260; s.updateProjectionMatrix(); }
    this.sun.target.position.set(c.x, 0, c.z); this.sun.position.set(c.x - 38, 70, c.z + 34);
    this.lamp.position.set(c.x, 3.6, c.z); this.stars.position.copy(this.camera.position);
    for (const t of this.towns.values()) t.beacon.visible = t.data.asks.length > 0 && t.data.id !== this.near;
    this.renderer.render(this.scene, this.camera);
    this.labelsNow();
  }
  private labelsNow() {
    const v = new THREE.Vector3();
    for (const [key, el] of this.labels) {
      const [kind, town, ...rest] = key.split(":"), t = this.towns.get(town), f = kind === "p" ? t?.figs.get(rest.join(":")) : undefined;
      if (!t || (kind === "p" && !f)) { el.style.visibility = "hidden"; continue; }
      if (f) v.set(t.at.x + f.x, 2.25, t.at.z + f.z); else v.set(t.at.x, 9.4, t.at.z - 6);
      v.project(this.camera);
      const on = v.z < 1 && Math.abs(v.x) < 1.15 && Math.abs(v.y) < 1.15;
      el.style.visibility = on ? "visible" : "hidden";
      if (on) { el.style.transform = `translate(${((v.x + 1) / 2) * this.size.w}px, ${((1 - v.y) / 2) * this.size.h}px)`; el.style.zIndex = String(Math.round((1 - v.z) * 10000)); }
    }
  }
  register(key: string, el: HTMLElement | null) { if (el) { this.labels.set(key, el); this.labelsNow(); } else this.labels.delete(key); }

  resize(w: number, h: number) {
    if (w < 2 || h < 2) return;
    this.size = { w, h };
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    if (!this.placed && this.towns.size) this.home(true);
    this.draw();
  }
  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    // Ohne Kamerabewegung reichen 30 Bilder pro Sekunde, das schont den Akku
    const busy = this.flight || now - this.active < 900;
    if (!busy && now - this.last < 31) return;
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (this.flight) {
      const f = this.flight; f.t = Math.min(1, f.t + dt / 1.1);
      const e = f.t < 0.5 ? 4 * f.t ** 3 : 1 - (-2 * f.t + 2) ** 3 / 2;
      this.camera.position.lerpVectors(f.from, f.to, e); this.controls.target.lerpVectors(f.fromT, f.toT, e);
      if (f.t >= 1) this.flight = null;
    }
    this.controls.update();
    this.step(dt);
  };
  /** Nur zeichnen, solange die Welt zu sehen ist. Bei reduzierter Bewegung ein Bild pro Sekunde, ohne Laufen. */
  setRunning(visible: boolean, still = this.still) {
    this.still = still; this.controls.enableDamping = !still;
    cancelAnimationFrame(this.raf); clearInterval(this.tick); this.raf = this.tick = 0;
    if (!visible) return;
    this.last = performance.now();
    if (still) { this.tick = window.setInterval(() => this.step(1), 1000); this.step(1); } else this.raf = requestAnimationFrame(this.frame);
  }
  dispose() {
    this.setRunning(false);
    for (const fn of this.drop) fn();
    this.controls.dispose();
    for (const t of this.towns.values()) this.remove(t);
    this.towns.clear(); this.labels.clear();
    this.stars.geometry.dispose(); (this.stars.material as THREE.Material).dispose(); this.sea.geometry.dispose(); this.sea.material.dispose(); this.bits.geometry.dispose(); (this.bits.material as THREE.Material).dispose(); this.bits.dispose();
    this.sun.dispose(); this.renderer.dispose();
  }
}
