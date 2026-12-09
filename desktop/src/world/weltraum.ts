// Look «Weltraum»: jedes Projekt ist eine Station auf einem schwebenden Felsen, mit Brücke, Reaktor, Sternwarte, Scanner,
// Holodeck und Werkbank rund um einen Energiekristall. Im hellen Design steht die Station in der Dämmerung einer Sonne.
import { IcosahedronGeometry, OctahedronGeometry, SphereGeometry, TorusGeometry, type Group } from "three";
import { RING, type Plan } from "./ground";
import { Kit } from "./kit";
import type { Look } from "./look";
import type { Place } from "./model";

const HULL = "#dfe3ea", PANEL = "#aab2c0", DARK = "#3b4354", DEEP = "#262c3a", CYAN = "#6fe3ff", AMBER = "#ffc25e", GREEN = "#7dffa8", PINK = "#ff8ad0";

/** Halbkugel mit Unterkante bei y = 0 */
const dome = (k: Kit, r: number, color: string, at: [number, number, number], glow = false, sides = 12) => k.add(new SphereGeometry(r, sides, 5, 0, Math.PI * 2, 0, Math.PI / 2), color, { at, glow });
const ring = (k: Kit, r: number, tube: number, color: string, at: [number, number, number], rot: [number, number, number] = [Math.PI / 2, 0, 0], glow = true) => k.add(new TorusGeometry(r, tube, 5, 20), color, { at, rot, glow });
function console_(k: Kit, color: string, w = 1.5) {
  k.in([0, 0, 2.95], 0, () => { k.box(w * 0.6, 0.75, 0.4, DARK, { at: [0, 0.38, 0.06] }); k.box(w, 0.1, 0.62, HULL, { at: [0, 0.8, 0], rot: [-0.3, 0, 0] }); k.box(w - 0.2, 0.03, 0.42, color, { at: [0, 0.86, 0], rot: [-0.3, 0, 0], glow: true }); for (let i = 0; i < 4; i++) k.box(0.1, 0.04, 0.1, i % 2 ? AMBER : HULL, { at: [-0.3 + i * 0.2, 0.89, -0.02], rot: [-0.3, 0, 0], glow: i % 2 === 1 }); });
}
const door = (k: Kit, z: number) => { k.box(0.95, 1.35, 0.12, DARK, { at: [0, 0.78, z] }); k.box(0.06, 1.2, 0.14, CYAN, { at: [0, 0.75, z + 0.01], glow: true }); };

const MODULE: Record<Place, (k: Kit, accent: string) => void> = {
  leitung(k, accent) {
    k.cyl(2.2, 2.4, 0.3, 12, DARK, { at: [0, 0.15, 0] }); k.cyl(1.9, 2.1, 1.7, 12, HULL, { at: [0, 1.1, 0] }); k.cyl(1.98, 1.98, 0.14, 12, accent, { at: [0, 1.5, 0] });
    k.cyl(2.35, 1.95, 0.5, 12, PANEL, { at: [0, 2.2, 0] }); k.cyl(2.1, 2.3, 0.55, 12, "#8fe6ff", { at: [0, 2.7, 0], glow: true }); for (let i = 0; i < 12; i++) k.box(0.08, 0.6, 0.08, DARK, { at: [Math.cos(i * 0.5236) * 2.2, 2.7, Math.sin(i * 0.5236) * 2.2] });
    dome(k, 2.15, HULL, [0, 2.95, 0]); k.cyl(0.04, 0.06, 1.6, 5, PANEL, { at: [0, 5.7, 0] }); k.ball(0.13, "#ff6b6b", { at: [0, 6.55, 0], glow: true }); k.in([1, 4.55, 0.3], 0.6, () => { k.cyl(0.7, 0.12, 0.25, 12, HULL, { at: [0, 0.3, 0], rot: [0.7, 0, 0] }); k.cyl(0.05, 0.05, 0.5, 5, DARK, { at: [0, 0.05, 0] }); });
    door(k, 2.02); console_(k, CYAN, 1.8);
  },
  backend(k) {
    k.cyl(1.9, 2.1, 0.3, 8, DARK, { at: [0, 0.15, 0] }); k.cyl(1.25, 1.5, 0.5, 8, PANEL, { at: [0, 0.5, 0] });
    k.cyl(0.62, 0.62, 2.4, 12, "#7df0ff", { at: [0, 1.9, 0], glow: true }); k.cyl(0.36, 0.36, 2.5, 10, "#eafcff", { at: [0, 1.95, 0], glow: true });
    for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + (i * Math.PI) / 2; k.box(0.26, 2.9, 0.26, HULL, { at: [Math.cos(a) * 1.15, 1.8, Math.sin(a) * 1.15], rot: [0, -a, 0] }); }
    for (const y of [1.2, 1.9, 2.6]) ring(k, 0.98, 0.08, AMBER, [0, y, 0]);
    k.cyl(1.5, 1.2, 0.45, 8, PANEL, { at: [0, 3.3, 0] }); k.cyl(0.8, 1.3, 0.4, 8, DARK, { at: [0, 3.7, 0] });
    for (const x of [-1.6, 1.6]) { k.cyl(0.14, 0.14, 1.4, 7, PANEL, { at: [x, 0.35, 0.3], rot: [Math.PI / 2, 0, 0] }); k.cyl(0.3, 0.3, 1, 8, "#e0a040", { at: [x, 0.8, -0.8] }); }
    console_(k, AMBER);
  },
  recherche(k, accent) {
    k.cyl(1.85, 2, 0.3, 12, DARK, { at: [0, 0.15, 0] }); k.cyl(1.6, 1.7, 1.8, 12, HULL, { at: [0, 1.15, 0] }); k.cyl(1.68, 1.68, 0.12, 12, accent, { at: [0, 1.9, 0] });
    dome(k, 1.65, PANEL, [0, 2.05, 0]); k.box(0.5, 1.5, 1.4, DEEP, { at: [0, 2.9, 0.65], rot: [-0.6, 0, 0] });
    k.in([0, 2.9, 0.5], 0, () => { k.cyl(0.26, 0.32, 2.4, 9, HULL, { at: [0, 0.55, 0.6], rot: [0.85, 0, 0] }); k.cyl(0.35, 0.35, 0.2, 9, accent, { at: [0, 1.3, 1.45], rot: [0.85, 0, 0] }); k.cyl(0.27, 0.27, 0.04, 9, CYAN, { at: [0, 1.38, 1.54], rot: [0.85, 0, 0], glow: true }); });
    door(k, 1.62);
    // Schwebende Sternkarte über dem Pult
    console_(k, "#a996ff"); k.add(new IcosahedronGeometry(0.22, 1), "#8ab4ff", { at: [0, 1.4, 3.05], glow: true }); ring(k, 0.38, 0.018, "#d3c6ff", [0, 1.4, 3.05], [1.25, 0.3, 0]);
  },
  tests(k) {
    k.cyl(1.9, 2.1, 0.3, 6, DARK, { at: [0, 0.15, 0] }); k.cyl(1.2, 1.2, 0.12, 16, "#d8ffe4", { at: [0, 0.36, 0], glow: true });
    for (const x of [-1.45, 1.45]) { k.box(0.5, 2.6, 0.8, HULL, { at: [x, 1.6, 0] }); k.box(0.06, 2.1, 0.4, GREEN, { at: [x * 0.82, 1.6, 0], glow: true }); }
    k.box(3.4, 0.5, 0.9, PANEL, { at: [0, 3, 0] }); k.box(2.4, 0.06, 0.5, GREEN, { at: [0, 2.72, 0], glow: true });
    // Prüfling: kleine Sonde im Scannerstrahl
    k.ball(0.45, HULL, { at: [0, 1.5, 0] }); for (const x of [-0.8, 0.8]) k.box(0.6, 0.5, 0.05, "#3f6fb8", { at: [x * 0.95, 1.5, 0] }); ring(k, 0.85, 0.025, GREEN, [0, 1.15, 0]); ring(k, 0.85, 0.025, GREEN, [0, 1.95, 0]);
    k.box(1.2, 0.55, 0.06, DEEP, { at: [0, 3.02, 0.46] }); for (let i = 0; i < 7; i++) k.box(0.08, 0.1 + ((i * 5) % 4) * 0.09, 0.03, GREEN, { at: [-0.42 + i * 0.14, 3, 0.5], glow: true });
    console_(k, GREEN);
  },
  design(k) {
    k.cyl(2, 2.15, 0.3, 8, DARK, { at: [0, 0.15, 0] }); k.cyl(1.7, 1.7, 0.06, 8, DEEP, { at: [0, 0.32, 0] });
    for (let i = -2; i <= 2; i++) { k.box(2.6, 0.02, 0.03, PINK, { at: [0, 0.36, i * 0.5], glow: true }); k.box(0.03, 0.02, 2.6, PINK, { at: [i * 0.5, 0.36, 0], glow: true }); }
    for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + (i * Math.PI) / 2; k.cyl(0.12, 0.2, 2.3, 6, HULL, { at: [Math.cos(a) * 1.75, 1.4, Math.sin(a) * 1.75] }); k.ball(0.17, PINK, { at: [Math.cos(a) * 1.75, 2.65, Math.sin(a) * 1.75], glow: true }); }
    // Hologramm: schwebende Formen
    k.add(new OctahedronGeometry(0.55), "#ff9ad8", { at: [-0.45, 1.5, 0], glow: true }); k.box(0.6, 0.6, 0.6, "#7fd6ff", { at: [0.55, 1.2, 0.2], rot: [0.5, 0.6, 0], glow: true }); k.add(new IcosahedronGeometry(0.34), "#ffe07a", { at: [0.25, 2.2, -0.3], glow: true }); ring(k, 1.1, 0.03, "#c9a6ff", [0, 1.6, 0], [1.2, 0.35, 0]);
    console_(k, PINK);
  },
  werkstatt(k, accent) {
    k.box(4.2, 0.2, 3.1, DARK, { at: [0, 0.1, 0] }); k.box(4, 1.4, 0.2, PANEL, { at: [0, 0.9, -1.4] }); for (let i = 0; i < 4; i++) k.box(0.7, 0.16, 0.04, i % 2 ? AMBER : DARK, { at: [-1.3 + i * 0.87, 1.45, -1.28], glow: i % 2 === 1 });
    // Kleine Rakete in Reparatur
    k.in([-0.9, 0.2, -0.2], 0, () => { k.cyl(0.42, 0.5, 1.6, 10, HULL, { at: [0, 1.15, 0] }); k.cyl(0, 0.42, 0.85, 10, accent, { at: [0, 2.37, 0] }); k.cyl(0.45, 0.45, 0.12, 10, accent, { at: [0, 1.75, 0] }); k.cyl(0.17, 0.17, 0.1, 10, CYAN, { at: [0, 1.35, 0.44], rot: [Math.PI / 2, 0, 0], glow: true }); k.cyl(0.25, 0.36, 0.25, 8, DEEP, { at: [0, 0.25, 0] }); for (let i = 0; i < 3; i++) k.box(0.08, 0.75, 0.5, accent, { at: [Math.sin(i * 2.094) * 0.6, 0.5, Math.cos(i * 2.094) * 0.6], rot: [0, i * 2.094, 0] }); });
    k.box(0.8, 0.7, 0.8, "#e0a040", { at: [1.2, 0.55, -0.7] }); k.box(0.6, 0.5, 0.6, PANEL, { at: [1.3, 1.15, -0.75] });
    k.box(1.8, 0.1, 0.75, HULL, { at: [0, 0.8, 2.95] }); for (const x of [-0.72, 0.72]) k.box(0.16, 0.76, 0.5, DARK, { at: [x, 0.39, 2.95] }); k.box(0.4, 0.18, 0.3, accent, { at: [0.45, 0.93, 2.95] }); k.ball(0.09, CYAN, { at: [-0.45, 0.94, 2.95], glow: true });
  },
};

function crystal(k: Kit, random: () => number, x: number, z: number) {
  const c = ["#7fd6ff", "#c49bff", "#7dffc4"][Math.floor(random() * 3)], s = 0.6 + random() * 0.6;
  k.in([x, 0, z], random() * 6, () => { for (let i = 0; i < 4; i++) k.add(new OctahedronGeometry(0.3), c, { at: [Math.cos(i * 1.6) * 0.25 * (i ? 1 : 0), 0.4 - i * 0.06, Math.sin(i * 1.6) * 0.25 * (i ? 1 : 0)], scale: [0.5, 1.9 - i * 0.35, 0.5], rot: [i ? 0.35 : 0, i, 0], glow: i % 2 === 0 }); }, s);
}

function island(random: () => number, _night: boolean, g: Plan): Group {
  const k = new Kit(), pick = (l: string[]) => l[Math.floor(random() * l.length)];
  const accent = pick(["#ff7a5c", "#45c4b0", "#5b8cff", "#f2b134", "#b07cff", "#ff6fa5"]), rock = pick(["#6d6788", "#7a6a6a", "#5f7385"]);
  // Schwebender Fels mit Kratern, darauf die Plattform
  k.add(new IcosahedronGeometry(11.6, 2), rock, { at: [0, -4.7, 0], scale: [1, 0.36, 1], rot: [0, random() * 3, 0] }); k.cyl(8, 2.2, 5, 9, rock, { at: [0, -7.2, 0], rot: [0, random(), 0] }); k.cyl(2.4, 0.2, 3, 7, rock, { at: [0.8, -10.8, 0.4] });
  k.cyl(11.2, 10.6, 0.8, 18, rock, { at: [0, -0.45, 0] }); k.cyl(9.4, 9.6, 0.1, 12, "#7f8799", { at: [0, -0.02, 0], rot: [0, Math.PI / 12, 0] });
  ring(k, 9.5, 0.06, accent, [0, 0.04, 0]);
  k.cyl(4.4, 4.5, 0.1, 12, "#b4bccb", { at: [0, 0.02, 0] }); ring(k, 4.4, 0.05, CYAN, [0, 0.08, 0]); k.cyl(2.4, 2.4, 0.04, 12, "#98a1b3", { at: [0, 0.07, 0] });
  for (const p of g.paths) { const a = g.rad(p); k.in([Math.cos(a) * 5, 0.04, Math.sin(a) * 5], Math.atan2(Math.cos(a), Math.sin(a)), () => { k.box(1.4, 0.05, 1.6, "#b4bccb"); for (const x of [-0.62, 0.62]) k.box(0.06, 0.07, 1.5, accent, { at: [x, 0.01, 0], glow: true }); }); }
  // Mitte: Energiekristall
  k.cyl(1.1, 1.25, 0.4, 8, DARK, { at: [0, 0.25, 0] }); k.cyl(0.85, 0.95, 0.12, 8, CYAN, { at: [0, 0.48, 0], glow: true }); k.add(new OctahedronGeometry(0.62), "#a8f2ff", { at: [0, 1.75, 0], scale: [0.8, 1.6, 0.8], glow: true }); ring(k, 0.95, 0.05, HULL, [0, 1.75, 0], [1.2, 0.25, 0], false); ring(k, 1.1, 0.03, accent, [0, 1.75, 0], [1.75, -0.3, 0]);
  for (const p of g.places) { const a = g.rad(p); k.in([Math.cos(a) * RING, 0, Math.sin(a) * RING], g.turn(p), () => MODULE[p](k, accent)); }
  // Vorne: Gewächshaus. An der freien Stelle: Landeplatz mit Fähre
  k.in([0, 0, 8], 0, () => { k.box(3.2, 0.3, 1.8, DARK, { at: [0, 0.15, 0] }); for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) k.ball(0.16 + random() * 0.07, (i + j) % 3 ? "#6fd08a" : "#ffb35c", { at: [-1.25 + i * 0.5, 0.42, -0.5 + j * 0.5] }, 0); for (let i = 0; i < 4; i++) ring(k, 0.95, 0.035, HULL, [-1.5 + i, 0.3, 0], [0, Math.PI / 2, 0], false); k.box(3.1, 0.05, 0.05, CYAN, { at: [0, 1.27, 0], glow: true }); });
  k.in([Math.cos(g.dock) * 8.6, 0, Math.sin(g.dock) * 8.6], Math.atan2(Math.cos(g.dock), Math.sin(g.dock)), () => {
    k.cyl(1.8, 1.9, 0.14, 12, DARK, { at: [0, 0.06, 0] }); ring(k, 1.5, 0.05, AMBER, [0, 0.15, 0]);
    k.ball(0.75, HULL, { at: [0, 0.85, 0], scale: [0.85, 0.6, 1.5] }); k.ball(0.45, "#6fd6ff", { at: [0, 1.1, 0.6], scale: [0.9, 0.6, 1], glow: true }); for (const x of [-0.85, 0.85]) { k.box(0.8, 0.08, 0.7, accent, { at: [x, 0.8, -0.35], rot: [0, x > 0 ? 0.4 : -0.4, 0] }); k.cyl(0.16, 0.2, 0.6, 8, DARK, { at: [x * 0.6, 0.75, -0.95], rot: [Math.PI / 2, 0, 0] }); k.cyl(0.13, 0.13, 0.05, 8, AMBER, { at: [x * 0.6, 0.75, -1.27], rot: [Math.PI / 2, 0, 0], glow: true }); } for (const x of [-0.4, 0.4]) k.box(0.07, 0.4, 0.5, DARK, { at: [x, 0.3, 0] });
  });
  for (const deg of [-66, -114, -20, -160, 76, 104]) { const a = (deg * Math.PI) / 180, x = Math.cos(a) * 4.95, z = Math.sin(a) * 4.95; k.cyl(0.07, 0.1, 1.2, 6, DARK, { at: [x, 0.6, z] }); k.cyl(0.11, 0.11, 0.35, 6, accent, { at: [x, 1.35, z], glow: true }); }
  for (let i = 0, n = 0; i < 120 && n < 12; i++) { const a = random() * Math.PI * 2, r = 7.8 + random() * 2.8; if (!g.free(a, r > 9.8 && Math.sin(a) < 0.2 ? 0.14 : 0.38)) continue; const x = Math.cos(a) * r, z = Math.sin(a) * r; if (random() < 0.6) crystal(k, random, x, z); else k.ball(0.35 + random() * 0.45, rock, { at: [x, 0.12, z], rot: [random() * 3, random() * 3, 0] }, 0); n++; }
  return k.build();
}

export const WELTRAUM: Look = {
  id: "weltraum", label: "Weltraum", helmet: true,
  places: { leitung: "Kommandobrücke", backend: "Reaktor", design: "Holodeck", tests: "Scanner", recherche: "Sternwarte", werkstatt: "Werkbank" },
  sky: (night) => night
    ? { background: "#0a0e1c", ground: null, sun: "#cfdcff", sunPower: 1.9, up: "#7f8fc4", down: "#3a3358", ambient: 1.4, lamp: 24, lampColor: "#8fe6ff" }
    : { background: "#3d4676", ground: null, sun: "#ffe2c0", sunPower: 2.7, up: "#cfd6ff", down: "#7a6a9a", ambient: 1.8, lamp: 10, lampColor: "#8fe6ff" },
  island,
  dress(place, part, k) {
    const light = { leitung: AMBER, backend: "#7df0ff", design: PINK, tests: GREEN, recherche: "#a996ff", werkstatt: "#ffb35c" }[place];
    if (part === "kopf") {
      // Offener Helm: Schale hinten, Ring vorne, Licht in der Farbe des Berufs
      k.ball(0.37, HULL, { at: [0, 0.07, -0.15], scale: [0.96, 1, 0.92] }, 2); k.add(new TorusGeometry(0.3, 0.045, 6, 14), PANEL, { at: [0, 0.02, 0.1] });
      for (const x of [-0.34, 0.34]) k.cyl(0.09, 0.09, 0.08, 8, light, { at: [x, 0.02, 0], rot: [0, 0, Math.PI / 2], glow: true });
      if (place === "leitung") { k.box(0.1, 0.16, 0.34, AMBER, { at: [0, 0.42, -0.08], glow: true }); }
      if (place === "recherche" || place === "backend") { k.cyl(0.015, 0.015, 0.3, 4, DARK, { at: [0.2, 0.48, -0.1] }); k.ball(0.05, light, { at: [0.2, 0.64, -0.1], glow: true }, 0); }
    }
    if (part === "rumpf") {
      k.box(0.36, 0.48, 0.2, HULL, { at: [0, 0.04, -0.26] }); k.box(0.08, 0.3, 0.03, light, { at: [0, 0.04, -0.37], glow: true });
      k.box(0.26, 0.2, 0.06, HULL, { at: [0, 0.06, 0.22] }); k.box(0.06, 0.06, 0.03, light, { at: [-0.06, 0.08, 0.26], glow: true }); k.box(0.06, 0.06, 0.03, "#ff6b6b", { at: [0.05, 0.08, 0.26], glow: true }); k.cyl(0.275, 0.28, 0.07, 8, DARK, { at: [0, -0.2, 0] });
    }
    if (part === "hand") {
      if (place === "werkstatt" || place === "backend") { k.box(0.06, 0.06, 0.34, PANEL, { at: [0, 0, 0.13] }); k.ball(0.06, light, { at: [0, 0, 0.33], glow: true }, 0); }
      if (place === "design") { k.box(0.04, 0.04, 0.3, HULL, { at: [0, 0, 0.12] }); k.ball(0.05, PINK, { at: [0, 0, 0.3], glow: true }, 0); }
      if (place === "tests" || place === "recherche" || place === "leitung") { k.box(0.26, 0.32, 0.04, DARK, { at: [0, 0.04, 0.1] }); k.box(0.2, 0.25, 0.05, light, { at: [0, 0.04, 0.1], glow: true }); }
    }
  },
  motion: { leitung: "schreiben", backend: "werkeln", design: "malen", tests: "prüfen", recherche: "lesen", werkstatt: "werkeln" },
  fx: {
    backend: { colors: ["#7df0ff", AMBER, "#ffffff"], up: 1.8, spread: 0.9, fall: -0.3, size: 0.07, rate: 12 },
    tests: { colors: [GREEN, "#d8ffe4"], up: 1.1, spread: 0.3, fall: -0.3, size: 0.07, rate: 7 },
    design: { colors: [PINK, "#7fd6ff", "#ffe07a"], up: 1, spread: 0.6, fall: -0.2, size: 0.1, rate: 6 },
    recherche: { colors: ["#d3c6ff", "#8ab4ff", "#ffffff"], up: 0.9, spread: 0.4, fall: -0.2, size: 0.06, rate: 6 },
    werkstatt: { colors: [AMBER, "#ffffff", "#ff8a3c"], up: 1.9, spread: 1.2, fall: 2.5, size: 0.06, rate: 13 },
    leitung: { colors: [CYAN, AMBER], up: 1, spread: 0.4, fall: -0.1, size: 0.07, rate: 4 },
  },
};
