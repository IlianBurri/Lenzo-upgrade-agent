// Look «Dorf»: jede Insel hat ein Rathaus, eine Schmiede, eine Bibliothek, ein Labor, ein Atelier und eine Werkstatt
// rund um einen Platz mit Brunnen. Nachts (dunkles Design) leuchten Fenster und Laternen.
import { TorusGeometry, type Group } from "three";
import { Kit } from "./kit";
import { RING, type Plan } from "./ground";
import type { Look } from "./look";
import type { Place } from "./model";

const torus = () => new TorusGeometry(0.08, 0.015, 5, 10);

const WOOD = "#8a5a3c", DARKWOOD = "#5f3e2b", STONE = "#a7a59c", DARKSTONE = "#74736e", PLASTER = "#efe3c8", IRON = "#4a4f57";

function window_(k: Kit, night: boolean, x: number, y: number, z: number, w = 0.5, h = 0.6, ry = 0) {
  k.in([x, y, z], ry, () => {
    k.box(w + 0.14, h + 0.14, 0.08, DARKWOOD);
    k.box(w, h, 0.1, night ? "#ffd27a" : "#9cc9dc", { at: [0, 0, 0.02], glow: night });
    k.box(0.05, h, 0.12, DARKWOOD, { at: [0, 0, 0.02] });
  });
}
const door = (k: Kit, x: number, z: number, color = DARKWOOD) => { k.box(0.86, 1.36, 0.1, WOOD, { at: [x, 0.68, z] }); k.box(0.7, 1.24, 0.12, color, { at: [x, 0.62, z + 0.02] }); k.ball(0.05, "#e2bd5a", { at: [x + 0.22, 0.62, z + 0.1] }, 0); };

/** Häuser: Mitte im Ursprung, Tür nach +z (zum Platz). Das Werkstück steht bei z ≈ 2.9, dahinter wird gearbeitet. */
const HOUSE: Record<Place, (k: Kit, night: boolean, roof: string) => void> = {
  leitung(k, night, roof) {
    k.box(4.4, 0.3, 3, STONE, { at: [0, 0.15, 0] });
    k.box(4, 2.3, 2.5, PLASTER, { at: [0, 1.4, 0] });
    for (const x of [-1.95, 1.95]) k.box(0.16, 2.3, 2.6, WOOD, { at: [x, 1.4, 0] });
    k.box(4.1, 0.14, 2.62, WOOD, { at: [0, 2.5, 0] });
    k.roof(4.6, 1.5, 3.3, roof, { at: [0, 2.56, 0] });
    k.box(1.3, 2.6, 1.3, PLASTER, { at: [0, 3.7, 0.2] });
    k.box(1.44, 0.14, 1.44, WOOD, { at: [0, 5, 0.2] });
    k.cyl(0, 1.12, 1.7, 4, roof, { at: [0, 5.9, 0.2], rot: [0, Math.PI / 4, 0] });
    k.cyl(0.42, 0.42, 0.1, 14, night ? "#ffe7ad" : "#fbf6e6", { at: [0, 4.3, 0.88], rot: [Math.PI / 2, 0, 0], glow: night });
    k.box(0.05, 0.3, 0.05, IRON, { at: [0, 4.4, 0.95] }); k.box(0.22, 0.05, 0.05, IRON, { at: [0.1, 4.3, 0.95] });
    k.cyl(0.03, 0.03, 1, 5, IRON, { at: [0, 7.1, 0.2] }); k.box(0.62, 0.34, 0.03, "#e7b94c", { at: [0.32, 7.4, 0.2] });
    k.in([0, 0.3, 0], 0, () => door(k, 0, 1.27, "#7a3b2d"));
    window_(k, night, -1.2, 1.5, 1.26); window_(k, night, 1.2, 1.5, 1.26); window_(k, night, 2.02, 1.5, 0, 0.5, 0.6, Math.PI / 2); window_(k, night, -2.02, 1.5, 0, 0.5, 0.6, -Math.PI / 2);
    // Schreibpult mit Plan
    k.box(1.5, 0.08, 0.7, WOOD, { at: [0, 0.82, 2.9], rot: [0.12, 0, 0] }); for (const x of [-0.6, 0.6]) k.box(0.1, 0.8, 0.5, DARKWOOD, { at: [x, 0.4, 2.9] });
    k.box(0.8, 0.02, 0.5, "#f6efdc", { at: [-0.1, 0.89, 2.9], rot: [0.12, 0, 0] }); k.box(0.5, 0.02, 0.04, "#c0563f", { at: [-0.1, 0.91, 2.85], rot: [0.12, 0, 0] });
  },
  backend(k, night) {
    k.box(3.8, 0.16, 3, DARKSTONE, { at: [0, 0.08, 0] });
    k.box(3.6, 2.1, 0.3, STONE, { at: [0, 1.15, -1.2] }); k.box(0.3, 2.1, 1.5, STONE, { at: [-1.65, 1.15, -0.55] });
    for (const x of [-1.65, 1.65]) k.box(0.2, 2.2, 0.2, DARKWOOD, { at: [x, 1.2, 1.2] });
    k.box(0.2, 2.2, 0.2, DARKWOOD, { at: [1.65, 1.2, -1.1] });
    k.roof(4.2, 1.15, 3.4, "#4d5661", { at: [0, 2.25, 0] });
    k.box(1.1, 3.9, 1, DARKSTONE, { at: [-0.8, 1.95, -0.95] }); k.box(1.28, 0.22, 1.18, STONE, { at: [-0.8, 3.95, -0.95] });
    k.box(0.7, 0.6, 0.12, "#ff8a3c", { at: [-0.8, 0.85, -0.42], glow: true }); k.box(0.4, 0.3, 0.14, "#ffd35c", { at: [-0.8, 0.74, -0.4], glow: true });
    k.cyl(0.36, 0.3, 0.6, 9, WOOD, { at: [1.1, 0.46, 0.5] }); k.cyl(0.3, 0.3, 0.02, 9, "#5fa8c4", { at: [1.1, 0.75, 0.5] });
    if (night) k.ball(0.12, "#ffb25a", { at: [1.4, 1.9, 1.2], glow: true });
    // Amboss
    k.cyl(0.3, 0.36, 0.5, 8, WOOD, { at: [0, 0.25, 2.9] }); k.box(0.34, 0.16, 0.3, IRON, { at: [0, 0.56, 2.9] }); k.box(0.86, 0.18, 0.34, "#5d646e", { at: [0, 0.72, 2.9] });
    k.box(0.4, 0.05, 0.1, "#ff9a45", { at: [0.1, 0.84, 2.9], glow: true });
  },
  recherche(k, night) {
    k.box(3.5, 0.2, 2.8, STONE, { at: [0, 0.1, 0] });
    k.box(3.1, 2.9, 2.4, "#e6dccb", { at: [0, 1.6, 0] });
    k.box(3.2, 0.12, 2.5, WOOD, { at: [0, 1.75, 0] });
    k.roof(3.6, 1.5, 3, "#3f6a8f", { at: [0, 3.05, 0] });
    k.cyl(0.78, 0.82, 3.9, 9, "#d9cdb8", { at: [1.5, 1.95, 0.6] }); k.cyl(0, 1.1, 1.5, 9, "#345a7c", { at: [1.5, 4.6, 0.6] });
    door(k, -0.3, 1.22, "#2f4f6b");
    window_(k, night, -1.05, 2.4, 1.21, 0.4, 0.7); window_(k, night, -0.3, 2.4, 1.21, 0.4, 0.7); window_(k, night, 1.5, 2.8, 1.36, 0.36, 0.6); window_(k, night, -1.57, 1.1, 0, 0.5, 0.6, -Math.PI / 2);
    // Lesepult und Bücherstapel
    k.cyl(0.07, 0.2, 0.9, 6, DARKWOOD, { at: [0, 0.45, 2.9] }); k.box(0.8, 0.07, 0.55, WOOD, { at: [0, 0.95, 2.9], rot: [-0.35, 0, 0] });
    k.box(0.32, 0.05, 0.42, "#fbf6e6", { at: [-0.17, 1.01, 2.9], rot: [-0.35, 0, 0.1] }); k.box(0.32, 0.05, 0.42, "#f2ead6", { at: [0.17, 1.01, 2.9], rot: [-0.35, 0, -0.1] });
    ["#a8483a", "#3f6a8f", "#d4a843", "#5c8a5a"].forEach((c, i) => k.box(0.5 - i * 0.04, 0.12, 0.36, c, { at: [1, 0.07 + i * 0.12, 2.9], rot: [0, i * 0.4, 0] }));
  },
  tests(k, night) {
    k.cyl(1.75, 1.9, 0.25, 11, DARKSTONE, { at: [0, 0.12, 0] });
    k.cyl(1.4, 1.6, 2.9, 11, "#d8d2dd", { at: [0, 1.65, 0] }); k.cyl(1.56, 1.56, 0.14, 11, WOOD, { at: [0, 3.05, 0] });
    k.cyl(0.12, 1.95, 2.1, 11, "#6d548f", { at: [0, 4.15, 0] }); k.ball(0.22, "#e7c65a", { at: [0, 5.3, 0] });
    door(k, 0, 1.5, "#4c3a66");
    for (const x of [-0.85, 0.85]) k.cyl(0.26, 0.26, 0.12, 9, night ? "#a6ff9c" : "#8fd6b2", { at: [x, 2.15, 1.28], rot: [Math.PI / 2, 0, x > 0 ? -0.55 : 0.55], glow: night });
    k.cyl(0.16, 0.16, 1.3, 7, IRON, { at: [1.35, 3.6, -0.5] }); k.cyl(0.24, 0.16, 0.2, 7, IRON, { at: [1.35, 4.3, -0.5] });
    // Tisch mit Kolben
    k.box(1.6, 0.08, 0.65, WOOD, { at: [0, 0.8, 2.9] }); for (const x of [-0.68, 0.68]) for (const z of [2.68, 3.12]) k.box(0.08, 0.8, 0.08, DARKWOOD, { at: [x, 0.4, z] });
    k.ball(0.17, "#63d68a", { at: [-0.45, 1.0, 2.9], glow: night }); k.cyl(0.05, 0.05, 0.22, 6, "#cfe8dd", { at: [-0.45, 1.22, 2.9] });
    k.cyl(0.04, 0.18, 0.34, 7, "#e27bb1", { at: [0.1, 1.01, 2.9], glow: night }); k.cyl(0.07, 0.07, 0.4, 7, "#6aa9e0", { at: [0.52, 1.04, 2.9], glow: night });
  },
  design(k, night) {
    k.box(3.6, 0.16, 2.8, STONE, { at: [0, 0.08, 0] });
    k.box(3.3, 2.1, 2.4, "#f4efe6", { at: [0, 1.2, 0] });
    k.box(3.7, 0.16, 3.1, "#d98c4a", { at: [0, 2.72, 0], rot: [0.28, 0, 0] });
    k.box(3.3, 0.95, 0.16, "#f4efe6", { at: [0, 2.65, -1.12] }); k.box(1.6, 0.06, 1.5, night ? "#ffe0a0" : "#a9d3e4", { at: [0.5, 2.84, 0.1], rot: [0.28, 0, 0], glow: night });
    door(k, -0.95, 1.22, "#2e8a86"); window_(k, night, 0.6, 1.3, 1.21, 1.2, 0.9);
    ["#e2605a", "#f0b840", "#4aa889", "#4a7fc4"].forEach((c, i) => k.box(0.3, 0.3, 0.06, c, { at: [-0.1 + i * 0.36, 2.06, 1.23] }));
    // Staffelei
    for (const x of [-0.32, 0.32]) k.box(0.06, 1.6, 0.06, DARKWOOD, { at: [x, 0.8, 3], rot: [0.1, 0, x > 0 ? 0.1 : -0.1] });
    k.box(0.95, 0.75, 0.05, "#fffaf0", { at: [0, 1.05, 2.98] }); k.box(0.34, 0.3, 0.06, "#e2605a", { at: [-0.18, 1.14, 2.98] }); k.box(0.4, 0.18, 0.06, "#4a7fc4", { at: [0.16, 0.9, 2.98] }); k.box(0.2, 0.2, 0.06, "#f0b840", { at: [0.24, 1.2, 2.98] });
    k.cyl(0.14, 0.12, 0.22, 7, "#4aa889", { at: [0.85, 0.11, 2.8] }); k.cyl(0.14, 0.12, 0.22, 7, "#f0b840", { at: [1.15, 0.11, 2.95] });
  },
  werkstatt(k, night) {
    k.box(3.8, 0.16, 2.9, DARKSTONE, { at: [0, 0.08, 0] });
    k.box(3.4, 2.2, 2.4, "#a8683f", { at: [0, 1.25, 0] });
    for (let i = 0; i < 6; i++) k.box(0.05, 2.2, 2.44, "#8c5433", { at: [-1.4 + i * 0.56, 1.25, 0] });
    k.roof(3.9, 1.35, 3, "#5d7a4f", { at: [0, 2.32, 0] });
    k.box(1.7, 1.7, 0.08, DARKWOOD, { at: [-0.5, 0.98, 1.21] }); k.box(0.08, 1.7, 0.1, "#d8b27a", { at: [-0.5, 0.98, 1.24] });
    window_(k, night, 1.05, 1.5, 1.23);
    // Zahnrad als Schild
    k.in([0.1, 2.75, 1.42], 0, () => { k.cyl(0.36, 0.36, 0.1, 12, "#d9b24c", { rot: [Math.PI / 2, 0, 0] }); for (let i = 0; i < 8; i++) k.box(0.14, 0.14, 0.1, "#d9b24c", { at: [Math.cos(i * 0.785) * 0.4, Math.sin(i * 0.785) * 0.4, 0], rot: [0, 0, i * 0.785] }); k.cyl(0.12, 0.12, 0.12, 8, DARKWOOD, { rot: [Math.PI / 2, 0, 0] }); });
    // Werkbank
    k.box(1.7, 0.12, 0.7, "#c79a63", { at: [0, 0.78, 2.9] }); for (const x of [-0.7, 0.7]) k.box(0.14, 0.75, 0.55, DARKWOOD, { at: [x, 0.38, 2.9] });
    k.box(0.22, 0.22, 0.22, IRON, { at: [0.6, 0.94, 2.9] }); k.box(0.7, 0.06, 0.2, "#e4c08a", { at: [-0.2, 0.87, 2.9], rot: [0, 0.25, 0] });
    for (let i = 0; i < 3; i++) k.cyl(0.14, 0.14, 1, 7, "#9c6b44", { at: [1.55, 0.15 + (i === 2 ? 0.24 : 0), 2.5 + (i % 2) * 0.28 + (i === 2 ? 0.14 : 0)], rot: [0, 0, Math.PI / 2] });
  },
};

function tree(k: Kit, random: () => number, x: number, z: number) {
  const s = 0.75 + random() * 0.6, green = ["#5f9a58", "#6fa85c", "#4f8a5c", "#86b060"][Math.floor(random() * 4)];
  k.in([x, 0, z], random() * 6, () => {
    k.cyl(0.11, 0.17, 0.9, 6, DARKWOOD, { at: [0, 0.45, 0] });
    if (random() < 0.5) { k.cyl(0, 0.85, 1.2, 7, green, { at: [0, 1.3, 0] }); k.cyl(0, 0.65, 1, 7, green, { at: [0, 1.95, 0] }); k.cyl(0, 0.42, 0.8, 7, green, { at: [0, 2.5, 0] }); }
    else { k.ball(0.8, green, { at: [0, 1.6, 0], scale: [1, 0.9, 1] }); k.ball(0.5, green, { at: [0.45, 1.35, 0.25] }); }
  }, s);
}

function island(random: () => number, night: boolean, g: Plan): Group {
  const k = new Kit();
  const pick = (list: string[]) => list[Math.floor(random() * list.length)];
  // Jedes Projekt hat eigene Farben für Rathaus und Wiese, damit man die Inseln auseinanderhält
  const roof = pick(["#b8503f", "#3f7f86", "#c98a2e", "#7a5a9c", "#4f7d4a", "#a34668"]);
  const grass = pick(night ? ["#6f9a62", "#7d9a58", "#5f9472"] : ["#8dbd6c", "#a3c168", "#7dba7c"]);
  // Boden: Fels, Sand, Wiese, Platz und Wege
  k.cyl(11.7, 8.6, 2.4, 20, "#8d8069", { at: [0, -1.95, 0], rot: [0, random(), 0] });
  k.cyl(12.3, 11.6, 0.5, 24, "#ead7a4", { at: [0, -0.62, 0], rot: [0, random(), 0] });
  k.cyl(10.9, 11.3, 0.5, 22, grass, { at: [0, -0.25, 0], rot: [0, random(), 0] });
  for (const p of g.paths) { const a = g.rad(p); k.box(1.2, 0.05, 2.6, "#d9c8a0", { at: [Math.cos(a) * 4.9, 0.005, Math.sin(a) * 4.9], rot: [0, Math.atan2(Math.cos(a), Math.sin(a)), 0] }); }
  k.cyl(4.2, 4.3, 0.08, 20, "#d6cbb2", { at: [0, 0.02, 0] }); k.cyl(2.5, 2.5, 0.1, 18, "#c5b898", { at: [0, 0.025, 0] });
  // Brunnen
  k.cyl(1.15, 1.25, 0.5, 12, STONE, { at: [0, 0.3, 0] }); k.cyl(0.98, 0.98, 0.06, 12, "#62b3cf", { at: [0, 0.55, 0] });
  k.cyl(0.16, 0.24, 1.1, 8, STONE, { at: [0, 0.85, 0] }); k.cyl(0.55, 0.2, 0.2, 10, STONE, { at: [0, 1.4, 0] }); k.cyl(0.46, 0.46, 0.05, 10, "#7cc6dd", { at: [0, 1.5, 0] });

  for (const p of g.places) { const a = g.rad(p); k.in([Math.cos(a) * RING, 0, Math.sin(a) * RING], g.turn(p), () => HOUSE[p](k, night, roof)); }

  // Steg mit Boot an der freien Stelle
  const pier = g.dock, px = Math.cos(pier), pz = Math.sin(pier), pr = Math.atan2(px, pz);
  k.in([px * 11.6, -0.1, pz * 11.6], pr, () => {
    for (let i = 0; i < 8; i++) k.box(1.2, 0.08, 0.36, i % 2 ? "#a9794f" : "#b88859", { at: [0, 0, -1.4 + i * 0.44] });
    for (const z of [-0.2, 1.7]) for (const x of [-0.55, 0.55]) k.cyl(0.08, 0.08, 1.4, 6, DARKWOOD, { at: [x, -0.4, z] });
    k.in([1.5, -0.72, 0.9], 0.2, () => { k.box(0.8, 0.3, 1.7, "#c0563f"); k.box(0.6, 0.06, 1.4, "#e8d3a6", { at: [0, 0.14, 0] }); k.cyl(0.04, 0.04, 1.7, 5, DARKWOOD, { at: [0, 1, 0] }); k.box(0.04, 1, 0.8, "#f6efdc", { at: [0, 1.2, 0.36] }); });
  });
  // Beet vorne: Reihen mit Gemüse, dazwischen Erde
  k.in([0, 0, 8], 0, () => {
    k.box(3.4, 0.08, 2.1, "#7d5a3c", { at: [0, 0.02, 0] });
    for (let i = 0; i < 4; i++) for (let j = 0; j < 7; j++) { const c = i % 2 ? "#6da04a" : "#d98a3d"; k.ball(0.15 + random() * 0.05, c, { at: [-1.4 + j * 0.46, 0.14, -0.75 + i * 0.5] }, 0); }
    for (const x of [-1.85, 1.85]) for (let i = 0; i < 3; i++) k.box(0.08, 0.5, 0.08, WOOD, { at: [x, 0.25, -1.05 + i * 1.05] });
    for (const x of [-1.85, 1.85]) k.box(0.05, 0.07, 2.2, "#b88859", { at: [x, 0.38, 0] });
  });
  // Laternen am Rand des Platzes
  for (const deg of [-66, -114, -20, -160, 76, 104]) {
    const a = (deg * Math.PI) / 180, x = Math.cos(a) * 4.75, z = Math.sin(a) * 4.75;
    k.cyl(0.05, 0.08, 1.9, 6, IRON, { at: [x, 0.95, z] }); k.box(0.24, 0.3, 0.24, night ? "#ffd98a" : "#f5ecd0", { at: [x, 2, z], glow: night }); k.cyl(0.02, 0.22, 0.16, 4, IRON, { at: [x, 2.24, z], rot: [0, Math.PI / 4, 0] });
  }
  // Bäume, Büsche, Steine und Blumen: am Ufer und zwischen den Häusern, nie vor Türen oder auf dem Steg
  for (let i = 0, n = 0; i < 120 && n < 15; i++) { const a = random() * Math.PI * 2, r = 7.6 + random() * 2.6; if (!g.free(a, r > 9.4 && Math.sin(a) < 0.2 ? 0.12 : 0.36)) continue; tree(k, random, Math.cos(a) * r, Math.sin(a) * r); n++; }
  for (let i = 0; i < 26; i++) {
    const a = random() * Math.PI * 2, r = 5.4 + random() * 4.8; if (!g.free(a, 0.34)) continue;
    const x = Math.cos(a) * r, z = Math.sin(a) * r, t = random();
    if (t < 0.25) k.ball(0.22 + random() * 0.2, STONE, { at: [x, 0.08, z], rot: [random(), random(), 0] }, 0);
    else { k.box(0.04, 0.22, 0.04, "#4f8a4c", { at: [x, 0.11, z] }); k.ball(0.09, ["#f2c14e", "#e57a8c", "#ffffff", "#9a86d8"][Math.floor(random() * 4)], { at: [x, 0.26, z] }, 0); }
  }
  // Helle Brandung um das Ufer
  k.cyl(13.3, 13.3, 0.04, 26, night ? "#3b4f52" : "#a5dbe2", { at: [0, -0.86, 0] });

  return k.build();
}

export const DORF: Look = {
  id: "dorf", label: "Dorf",
  places: { leitung: "Rathaus", backend: "Schmiede", design: "Atelier", tests: "Labor", recherche: "Bibliothek", werkstatt: "Werkstatt" },
  sky: (night) => night
    ? { background: "#16222e", ground: "#1d3a4e", sun: "#a9c4ff", sunPower: 1.5, up: "#7d97c4", down: "#33423c", ambient: 1.5, lamp: 26, lampColor: "#ffc57a" }
    : { background: "#cfe8ee", ground: "#79c3d2", sun: "#fff1d6", sunPower: 2.5, up: "#eaf6ff", down: "#a8b48c", ambient: 1.7, lamp: 0, lampColor: "#ffc57a" },
  island,
  dress(place, part, k) {
    if (part === "kopf") {
      if (place === "leitung") { k.cyl(0.21, 0.23, 0.3, 10, "#2f3440", { at: [0, 0.38, 0] }); k.cyl(0.36, 0.36, 0.04, 12, "#2f3440", { at: [0, 0.23, 0] }); k.cyl(0.235, 0.235, 0.07, 10, "#c0563f", { at: [0, 0.28, 0] }); }
      if (place === "backend") k.cyl(0.28, 0.29, 0.1, 10, "#b5482f", { at: [0, 0.14, 0] });
      if (place === "design") { k.cyl(0.26, 0.31, 0.1, 10, "#b23a48", { at: [0.06, 0.24, 0], rot: [0, 0, -0.18] }); k.ball(0.04, "#b23a48", { at: [0.09, 0.32, 0] }, 0); }
      if (place === "tests") { k.cyl(0.285, 0.285, 0.06, 10, "#5c4330", { at: [0, 0.1, 0] }); for (const x of [-0.1, 0.1]) k.cyl(0.085, 0.085, 0.08, 8, "#a7e3d4", { at: [x, 0.1, 0.26], rot: [Math.PI / 2, 0, 0] }); }
      if (place === "recherche") { for (const x of [-0.1, 0.1]) k.add(torus(), "#2f3440", { at: [x, 0, 0.265] }); k.box(0.06, 0.02, 0.02, "#2f3440", { at: [0, 0, 0.275] }); }
      if (place === "werkstatt") { k.cyl(0.24, 0.29, 0.15, 10, "#3f6fa8", { at: [0, 0.22, 0] }); k.box(0.34, 0.04, 0.2, "#345c8c", { at: [0, 0.17, 0.3] }); }
    }
    if (part === "rumpf") {
      const apron = { backend: "#6b452c", design: "#f4efe6", werkstatt: "#4b6a94" }[place as string];
      if (apron) { k.box(0.36, 0.5, 0.05, apron, { at: [0, -0.05, 0.2] }); k.box(0.46, 0.06, 0.4, apron, { at: [0, 0, 0] }); }
      if (place === "design") ["#e2605a", "#f0b840", "#4a7fc4"].forEach((c, i) => k.box(0.07, 0.07, 0.06, c, { at: [-0.1 + i * 0.1, -0.12 + (i % 2) * 0.12, 0.21] }));
      if (place === "tests") for (const x of [-0.14, 0.14]) k.box(0.18, 0.68, 0.06, "#f7f7f4", { at: [x, -0.08, 0.2] });
      if (place === "leitung") { k.box(0.1, 0.34, 0.04, "#e7b94c", { at: [0, 0.06, 0.205] }); k.ball(0.06, "#e7b94c", { at: [0, -0.12, 0.22] }, 0); }
      if (place === "recherche") k.box(0.46, 0.12, 0.42, "#c9a24b", { at: [0, 0.24, 0] });
    }
    if (part === "hand") {
      if (place === "backend") { k.box(0.06, 0.06, 0.46, WOOD, { at: [0, 0, 0.16] }); k.box(0.16, 0.26, 0.16, IRON, { at: [0, 0, 0.4] }); }
      if (place === "design") { k.box(0.04, 0.04, 0.36, WOOD, { at: [0, 0, 0.14] }); k.box(0.07, 0.07, 0.1, "#e2605a", { at: [0, 0, 0.36] }); }
      if (place === "tests") { k.ball(0.11, "#63d68a", { at: [0, 0.04, 0.14] }); k.cyl(0.035, 0.035, 0.14, 6, "#d9efe6", { at: [0, 0.18, 0.14] }); }
      if (place === "recherche") k.box(0.24, 0.3, 0.07, "#a8483a", { at: [0, 0.04, 0.1] });
      if (place === "werkstatt") { k.box(0.06, 0.06, 0.36, IRON, { at: [0, 0, 0.14] }); k.box(0.18, 0.06, 0.12, IRON, { at: [0, 0, 0.36] }); }
      if (place === "leitung") k.cyl(0.05, 0.05, 0.34, 7, "#f6efdc", { at: [0, 0, 0.08], rot: [0, 0, Math.PI / 2] });
    }
  },
  motion: { leitung: "schreiben", backend: "hämmern", design: "malen", tests: "prüfen", recherche: "lesen", werkstatt: "werkeln" },
  fx: {
    backend: { colors: ["#ffd35c", "#ff8a3c", "#fff2b0"], up: 2.4, spread: 1.5, fall: 6, size: 0.06, rate: 16 },
    tests: { colors: ["#8dffb0", "#f0a0d0", "#8cc6ff"], up: 0.9, spread: 0.25, fall: -0.2, size: 0.09, rate: 5 },
    design: { colors: ["#e2605a", "#f0b840", "#4aa889", "#4a7fc4"], up: 1.4, spread: 0.7, fall: 3, size: 0.08, rate: 6 },
    recherche: { colors: ["#fffaf0", "#f2ead6"], up: 1, spread: 0.45, fall: 0.5, size: 0.11, rate: 3 },
    werkstatt: { colors: ["#e4c08a", "#c79a63"], up: 1.7, spread: 1, fall: 5, size: 0.07, rate: 9 },
    leitung: { colors: ["#fffaf0", "#ffe08a"], up: 1.1, spread: 0.5, fall: 0.8, size: 0.09, rate: 3 },
  },
};
