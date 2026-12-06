// Gemeinsamer Grundriss aller Looks: sechs Orte rund um einen Platz mit etwas Rundem in der Mitte. Dadurch laufen, arbeiten
// und fragen die Figuren überall gleich, und man kann den Look jederzeit wechseln.
import type { Spot, Work } from "./look";
import type { Place } from "./model";

export const RING = 7.3;
/** Lage der Orte in Grad, mit Blick zum Platz. Die Werkstatt steht vorne und schaut zur Kamera, sonst sähe man dort niemanden arbeiten. */
const ANGLE: Record<Place, number> = { leitung: -90, recherche: -43, backend: -137, tests: 3, design: 177, werkstatt: 43 };
const KEYS = Object.keys(ANGLE) as Place[];

export interface Plan {
  rad: (p: Place) => number;
  turn: (p: Place) => number;
  /** Orte, zu denen vom Platz ein gerader Weg führt */
  paths: Place[];
  places: Place[];
  /** Freie Stelle am Rand, gegenüber der Werkstatt (Steg, Parkplatz, Landeplatz) */
  dock: number;
  /** Ist in dieser Richtung nichts im Weg? */
  free: (angle: number, gap: number) => boolean;
  work: (place: Place, n: number) => Work;
  ask: (n: number) => Spot;
}

export function plan(random: () => number): Plan {
  const flip = random() < 0.5;
  const rad = (p: Place) => ((flip ? 180 - ANGLE[p] : ANGLE[p]) * Math.PI) / 180;
  const front = (p: Place) => p === "werkstatt";
  const turn = (p: Place) => (front(p) ? 0 : Math.atan2(-Math.cos(rad(p)), -Math.sin(rad(p))));
  const dock = ((flip ? 63 : 117) * Math.PI) / 180;
  const blocked = [...KEYS.map(rad), dock, Math.PI / 2];
  return {
    rad, turn, dock, places: KEYS, paths: KEYS.filter((p) => !front(p)),
    free: (a, gap) => blocked.every((b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) > gap),
    work(place, n) {
      const a = rad(place), ry = turn(place), inner = Math.cos(a) > 0 ? -1 : 1;
      const lx = n === 0 ? 0 : (n % 2 ? 1 : -1) * 1.55 * Math.ceil(n / 2);
      const out = (x: number, z: number) => ({ x: Math.cos(a) * RING + x * Math.cos(ry) + z * Math.sin(ry), z: Math.sin(a) * RING - x * Math.sin(ry) + z * Math.cos(ry) });
      return { spot: { ...out(lx, n === 0 ? 2.15 : 2.6), face: ry }, via: front(place) ? out(inner * 2.7, 2.2) : out(n === 0 ? 1.45 : lx, 3.25) };
    },
    ask(n) { const a = Math.PI / 2 + (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 0.48; return { x: Math.cos(a) * 3.1, z: Math.sin(a) * 3.1, face: 0 }; },
  };
}
