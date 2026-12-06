// Baukasten für die Welt: einfache Formen mit Farbe sammeln und zu einem einzigen Netz verschmelzen. So braucht eine
// ganze Insel nur ein bis zwei Zeichenaufrufe. Keine fremden Modelle oder Texturen.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export type V3 = [number, number, number];
export interface Put { at?: V3; rot?: V3; scale?: V3 | number; glow?: boolean }

const solidMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true });

export class Kit {
  private solid: THREE.BufferGeometry[] = [];
  private glow: THREE.BufferGeometry[] = [];
  private base = new THREE.Matrix4();

  /** Alles in `fn` liegt relativ zu dieser Stelle (Drehung um die Hochachse) */
  in(at: V3, ry: number, fn: () => void, scale = 1) {
    const old = this.base;
    this.base = old.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(scale, scale, scale)));
    fn();
    this.base = old;
  }
  add(source: THREE.BufferGeometry, color: string, p: Put = {}) {
    const g = source.index ? source.toNonIndexed() : source.clone();
    source.dispose();
    for (const name of Object.keys(g.attributes)) if (name !== "position") g.deleteAttribute(name);
    const s = p.scale ?? 1;
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...(p.at ?? [0, 0, 0])), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(p.rot ?? [0, 0, 0]))), typeof s === "number" ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s)));
    g.applyMatrix4(this.base);
    g.computeVertexNormals();
    const c = new THREE.Color(color), n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(col, i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    (p.glow ? this.glow : this.solid).push(g);
    return this;
  }
  box(w: number, h: number, d: number, color: string, p?: Put) { return this.add(new THREE.BoxGeometry(w, h, d), color, p); }
  cyl(top: number, bottom: number, h: number, sides: number, color: string, p?: Put) { return this.add(new THREE.CylinderGeometry(top, bottom, h, sides), color, p); }
  ball(r: number, color: string, p?: Put, detail = 1) { return this.add(new THREE.IcosahedronGeometry(r, detail), color, p); }
  /** Satteldach: First entlang x, Breite w, Tiefe d, Unterkante bei y = 0 */
  roof(w: number, h: number, d: number, color: string, p?: Put) {
    const s = new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(0, h)]);
    const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false });
    g.translate(0, 0, -w / 2).rotateY(Math.PI / 2);
    return this.add(g, color, p);
  }

  build(shadow = true): THREE.Group {
    const out = new THREE.Group();
    for (const [list, mat] of [[this.solid, solidMat], [this.glow, glowMat]] as const) {
      if (!list.length) continue;
      const mesh = new THREE.Mesh(mergeGeometries(list), mat);
      mesh.castShadow = shadow && mat === solidMat;
      mesh.receiveShadow = mat === solidMat;
      out.add(mesh);
      for (const g of list) g.dispose();
    }
    this.solid = []; this.glow = [];
    return out;
  }
}

/** Geometrien einer Gruppe freigeben (die Materialien teilen sich alle) */
export const disposeTree = (o: THREE.Object3D) => o.traverse((x) => { if (x instanceof THREE.Mesh) x.geometry.dispose(); });
