// Eine Figur: Rumpf in der Farbe des Profilbilds, Kopf, Arme und Beine. Kleidung und Werkzeug kommen vom Look.
// Haut, Haare und Frisur hängen nur am Namen, damit dieselbe Person überall gleich aussieht.
import * as THREE from "three";
import { Kit, disposeTree } from "./kit";
import type { Look, Motion } from "./look";
import { seeded, type Place } from "./model";

export type Pose = "steht" | "geht" | "arbeitet" | "winkt" | "jubelt" | "ratlos" | "redet" | "hört zu";
const SKIN = ["#f3cfb0", "#e2ac86", "#c68a5f", "#9a6240", "#6d4530"];
const HAIR = ["#2b2320", "#5a3a26", "#8c5a33", "#c99a55", "#a84f32", "#8b8b90"];

export class Figure {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  private head: THREE.Group;
  private arms: [THREE.Group, THREE.Group];
  private legs: [THREE.Group, THREE.Group];
  private phase: number;
  private motion: Motion;

  constructor(name: string, color: string, place: Place, look: Look) {
    this.motion = look.motion[place];
    const random = seeded(`figur:${name}`), pick = (list: string[]) => list[Math.floor(random() * list.length)];
    const skin = pick(SKIN), hair = pick(HAIR), style = Math.floor(random() * 3), trousers = pick(["#3d4658", "#5b4a3e", "#4a5a4c", "#6a5b70"]);
    this.phase = random() * 10;
    const part = (y: number, x: number, fn: (k: Kit) => void) => { const k = new Kit(); fn(k); const g = k.build(); g.position.set(x, y, 0); this.body.add(g); return g; };

    part(0.83, 0, (k) => { k.cyl(0.2, 0.27, 0.66, 8, color); look.dress(place, "rumpf", k); });
    this.head = part(1.4, 0, (k) => {
      k.ball(0.28, skin, { scale: [1, 1.04, 0.96] });
      for (const x of [-0.1, 0.1]) k.box(0.05, 0.07, 0.03, "#25211f", { at: [x, 0.0, 0.265] });
      k.ball(look.helmet ? 0.26 : 0.3, hair, { at: [0, 0.07, -0.05], scale: [1, 0.92, 0.96] });
      if (look.helmet) { look.dress(place, "kopf", k); return; }
      if (style === 1) k.ball(0.14, hair, { at: [0, 0.28, -0.2] });
      if (style === 2) k.box(0.46, 0.42, 0.14, hair, { at: [0, -0.14, -0.2] });
      look.dress(place, "kopf", k);
    });
    const arm = (side: number, hand: boolean) => part(1.08, side * 0.27, (k) => { k.cyl(0.075, 0.07, 0.42, 6, color, { at: [side * 0.04, -0.19, 0] }); k.ball(0.085, skin, { at: [side * 0.05, -0.44, 0] }); if (hand) k.in([side * 0.05, -0.44, 0.02], 0, () => look.dress(place, "hand", k)); });
    this.arms = [arm(-1, false), arm(1, true)];
    const leg = (side: number) => part(0.5, side * 0.12, (k) => { k.cyl(0.095, 0.085, 0.42, 6, trousers, { at: [0, -0.22, 0] }); k.box(0.17, 0.1, 0.27, "#33292a", { at: [0, -0.45, 0.04] }); });
    this.legs = [leg(-1), leg(1)];
    this.root.add(this.body);
  }

  /** Haltung zum Zeitpunkt t (Sekunden). Ohne Bewegung: t bleibt stehen, die Haltung ist trotzdem erkennbar. */
  pose(p: Pose, t: number, dt: number) {
    t += this.phase;
    let armL = 0, armR = 0, outL = 0.08, outR = 0.08, leg = 0, y = 0, nod = 0, turn = 0, lean = 0;
    const s = Math.sin;
    if (p === "geht") { leg = s(t * 9) * 0.65; armL = -leg * 0.8; armR = leg * 0.6 - 0.1; y = Math.abs(s(t * 9)) * 0.05; }
    else if (p === "winkt") { armR = -2.75; outR = 0.25 + s(t * 7) * 0.35; y = Math.max(0, s(t * 3.5)) * 0.06; nod = -0.12; }
    else if (p === "jubelt") { armL = -2.7; armR = -2.7; outL = outR = 0.3; y = Math.abs(s(t * 6)) * 0.28; }
    else if (p === "ratlos") { armR = -2.2; outR = -0.35; turn = s(t * 1.4) * 0.35; nod = 0.18; }
    else if (p === "redet") { armL = -0.75 + s(t * 4.2) * 0.35; armR = -0.6 + s(t * 3.1 + 1) * 0.35; nod = s(t * 5) * 0.07; }
    else if (p === "hört zu") { nod = Math.max(0, s(t * 3)) * 0.16; armL = armR = -0.12; }
    else if (p === "arbeitet") {
      nod = 0.2; lean = 0.08;
      if (this.motion === "hämmern") { const h = (t * 1.5) % 1; armR = h < 0.6 ? -0.9 - h * 2.4 : -2.34 + ((h - 0.6) / 0.4) * 1.5; armL = -0.8; }
      else if (this.motion === "malen") { armR = -1.35 + s(t * 2.2) * 0.25; outR = s(t * 3.4) * 0.3; nod = 0.05; armL = -0.3; }
      else if (this.motion === "lesen") { armL = armR = -1.15; nod = 0.32; turn = s(t * 1.1) * 0.16; }
      else if (this.motion === "prüfen") { armR = -1.5 + s(t * 5) * 0.16; armL = -0.9; turn = s(t * 0.8) * 0.2; }
      else if (this.motion === "schreiben") { armR = -1 + s(t * 6) * 0.08; armL = -0.9 + s(t * 1.2) * 0.2; turn = s(t * 0.7) * 0.25; }
      else if (this.motion === "tippen") { armL = -1.1 + Math.max(0, s(t * 13)) * 0.14; armR = -1.1 + Math.max(0, s(t * 13 + 2.4)) * 0.14; nod = 0.12 + s(t * 0.9) * 0.05; turn = s(t * 0.6) * 0.12; }
      else { armR = -1 + s(t * 5.5) * 0.4; armL = -0.95; }
    } else { armL = s(t * 1.3) * 0.05; armR = -armL; turn = s(t * 0.5) * 0.3; y = s(t * 1.8) * 0.008; }
    const k = Math.min(1, dt * 14);
    const to = (o: THREE.Object3D, x: number, yy: number, z: number) => { o.rotation.x += (x - o.rotation.x) * k; o.rotation.y += (yy - o.rotation.y) * k; o.rotation.z += (z - o.rotation.z) * k; };
    to(this.arms[0], armL, 0, -outL); to(this.arms[1], armR, 0, outR);
    to(this.legs[0], leg, 0, 0); to(this.legs[1], -leg, 0, 0);
    to(this.head, nod, turn, 0); to(this.body, lean, 0, 0);
    this.body.position.y += (y - this.body.position.y) * k;
  }
  dispose() { this.root.removeFromParent(); disposeTree(this.root); }
}
