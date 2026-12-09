// Was ein Look liefern muss. Die Abläufe (model.ts, scene.ts) sind für alle gleich, ein Look bestimmt nur das Aussehen.
import type * as THREE from "three";
import type { Plan } from "./ground";
import type { Kit } from "./kit";
import type { Place, Pt } from "./model";

/** Stelle mit Blickrichtung (Drehung um die Hochachse, 0 = zur Kamera) */
export interface Spot extends Pt { face: number }
/** Arbeitsplatz: hinter dem Werkstück; `via` führt seitlich daran vorbei */
export interface Work { spot: Spot; via: Pt }

/** Art der Arbeit, bestimmt die Bewegung */
export type Motion = "hämmern" | "malen" | "lesen" | "prüfen" | "schreiben" | "werkeln" | "tippen";
/** `ground`: Farbe der Fläche zwischen den Inseln, null = leerer Raum mit Sternen */
export interface Sky { background: string; ground: string | null; sun: string; sunPower: number; up: string; down: string; ambient: number; lamp: number; lampColor: string }
export interface Fx { colors: string[]; up: number; spread: number; fall: number; size: number; rate: number }

export interface Look {
  id: string;
  label: string;
  /** Helm statt Frisur */
  helmet?: boolean;
  /** Namen der Orte */
  places: Record<Place, string>;
  sky: (night: boolean) => Sky;
  /** Grundriss kommt von aussen: in allen Looks liegt jeder Ort an derselben Stelle, beim Wechsel muss niemand umziehen */
  island: (random: () => number, night: boolean, plan: Plan) => THREE.Group;
  /** Kleidung und Werkzeug: Ursprung ist Kopfmitte, Rumpfmitte oder Hand */
  dress: (place: Place, part: "kopf" | "rumpf" | "hand", kit: Kit) => void;
  motion: Record<Place, Motion>;
  /** Teilchen am Arbeitsplatz, solange jemand arbeitet */
  fx: Record<Place, Fx>;
}
