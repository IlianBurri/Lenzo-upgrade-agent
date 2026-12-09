// Look «Büro»: jedes Projekt ist ein Campus aus offenen Büros (ohne Dach, damit man hineinsieht) rund um einen Innenhof.
// Zwischen den Campus liegt Asphalt mit Strassen. Nachts leuchten Bildschirme, Lampen und Schilder.
import { TorusGeometry, type Group } from "three";
import { RING, type Plan } from "./ground";
import { Kit } from "./kit";
import type { Look } from "./look";
import type { Place } from "./model";

const WHITE = "#f3f3f0", GREY = "#b9bdc2", DARK = "#3a3f47", OAK = "#c99f6b", GLASS = "#b5d5e0", LEAF = "#5a9a5e", POT = "#e8e4dc", SCREEN = "#7cc4ff";

/** Raum: Boden, halbhohe Rückwand, Glas an den Seiten, farbiger Teppich bis vor den Arbeitsplatz */
function room(k: Kit, carpet: string, wall = WHITE) {
  k.box(4.2, 0.1, 3.2, "#dcd8cf", { at: [0, 0.05, 0] }); k.box(3.2, 0.06, 2.2, carpet, { at: [0, 0.06, 2.5] });
  k.box(4.2, 1.9, 0.16, wall, { at: [0, 1, -1.5] });
  for (const x of [-2.04, 2.04]) { k.box(0.06, 1.3, 2.8, GLASS, { at: [x, 0.75, 0] }); k.box(0.1, 0.08, 2.9, DARK, { at: [x, 1.42, 0] }); k.box(0.1, 1.45, 0.1, DARK, { at: [x, 0.75, 1.42] }); }
}
const chair = (k: Kit, x: number, z: number, ry: number, color = DARK) => k.in([x, 0, z], ry, () => { k.cyl(0.05, 0.05, 0.4, 5, GREY, { at: [0, 0.25, 0] }); k.cyl(0.26, 0.26, 0.05, 6, DARK, { at: [0, 0.08, 0] }); k.box(0.5, 0.1, 0.48, color, { at: [0, 0.48, 0] }); k.box(0.48, 0.55, 0.09, color, { at: [0, 0.82, -0.22] }); });
/** Schreibtisch: Platz bei -z, Bildschirm zeigt zur Figur */
function desk(k: Kit, night: boolean, o: { screens?: number; top?: string; w?: number; z?: number } = {}) {
  const w = o.w ?? 1.7, n = o.screens ?? 1;
  k.in([0, 0, o.z ?? 2.95], 0, () => {
    k.box(w, 0.07, 0.75, o.top ?? OAK, { at: [0, 0.8, 0] }); for (const x of [-w / 2 + 0.08, w / 2 - 0.08]) k.box(0.06, 0.78, 0.65, DARK, { at: [x, 0.4, 0] });
    for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * 0.66; k.box(0.6, 0.38, 0.04, DARK, { at: [x, 1.12, 0.2] }); k.box(0.54, 0.32, 0.02, night ? SCREEN : "#9fd0f0", { at: [x, 1.12, 0.17], glow: night }); k.box(0.08, 0.16, 0.08, GREY, { at: [x, 0.88, 0.22] }); }
    k.box(0.5, 0.03, 0.16, WHITE, { at: [0, 0.85, -0.14] }); k.cyl(0.05, 0.045, 0.11, 7, "#d9634f", { at: [w / 2 - 0.2, 0.89, -0.15] });
  });
}
function plant(k: Kit, x: number, z: number, s = 1) {
  k.in([x, 0, z], x * 3 + z, () => { k.cyl(0.24, 0.19, 0.4, 8, POT, { at: [0, 0.2, 0] }); for (let i = 0; i < 6; i++) k.box(0.12, 0.75, 0.03, i % 2 ? LEAF : "#6fb06a", { at: [Math.cos(i * 1.05) * 0.16, 0.72, Math.sin(i * 1.05) * 0.16], rot: [Math.sin(i * 1.05) * 0.45, 0, -Math.cos(i * 1.05) * 0.45] }); }, s);
}

const ROOM: Record<Place, (k: Kit, night: boolean, accent: string) => void> = {
  leitung(k, night, accent) {
    room(k, accent, "#8d6b4c");
    k.box(1.7, 0.95, 0.05, WHITE, { at: [0, 1.15, -1.39] }); [0.25, 0.4, 0.34, 0.62, 0.75].forEach((h, i) => k.box(0.16, h, 0.04, i === 4 ? "#4aa889" : accent, { at: [-0.56 + i * 0.28, 0.75 + h / 2, -1.34], glow: night && i === 4 }));
    for (const x of [-0.8, 0.8]) chair(k, x, -0.1, 0, "#7a5a44"); k.cyl(0.5, 0.5, 0.06, 12, OAK, { at: [0, 0.5, 0.2] }); k.cyl(0.06, 0.2, 0.46, 6, DARK, { at: [0, 0.27, 0.2] });
    plant(k, -1.65, -1, 1.25); plant(k, 1.65, -1, 1.25);
    desk(k, night, { top: "#6d4a32", w: 2 }); k.box(0.5, 0.12, 0.04, "#e7b94c", { at: [0, 0.6, 3.34] });
  },
  backend(k, night) {
    room(k, "#5b6672", "#6b7480");
    for (let i = 0; i < 4; i++) {
      k.box(0.78, 1.9, 0.75, "#2c3138", { at: [-1.35 + i * 0.9, 1.05, -0.95] });
      for (let j = 0; j < 6; j++) { k.box(0.62, 0.05, 0.02, "#444c56", { at: [-1.35 + i * 0.9, 0.4 + j * 0.27, -0.56] }); k.box(0.07, 0.07, 0.03, (i * 3 + j) % 5 === 0 ? "#ffb74a" : "#58e08a", { at: [-1.6 + i * 0.9 + ((i + j) % 3) * 0.16, 0.5 + j * 0.27, -0.55], glow: true }); }
    }
    for (const x of [-0.9, 0.9]) k.box(0.1, 0.05, 1.2, "#4a90d9", { at: [x, 0.12, 0.2] });
    desk(k, night, { screens: 2, top: "#8b929b" });
  },
  recherche(k, night) {
    room(k, "#4f7194");
    const books = ["#a8483a", "#3f6a8f", "#d4a843", "#5c8a5a", "#7a5a9c"];
    for (const x of [-1.2, 0, 1.2]) { k.box(1.1, 2, 0.4, OAK, { at: [x, 1.1, -1.22] }); for (let r = 0; r < 4; r++) { k.box(1, 0.38, 0.06, "#8a6a45", { at: [x, 0.38 + r * 0.46, -1.01] }); for (let i = 0; i < 6; i++) k.box(0.11, 0.26 + ((i * 7 + r) % 3) * 0.04, 0.1, books[(i + r * 2 + Math.round(x)+ 5) % 5], { at: [x - 0.4 + i * 0.155, 0.36 + r * 0.46, -0.97] }); } }
    k.box(0.9, 0.42, 0.8, "#c9744f", { at: [1.2, 0.3, 0.4] }); k.box(0.9, 0.5, 0.2, "#b8643f", { at: [1.2, 0.62, 0.05] }); k.cyl(0.03, 0.03, 1.5, 5, DARK, { at: [0.4, 0.8, 0.2] }); k.cyl(0.14, 0.26, 0.28, 8, night ? "#ffe0a0" : "#f5ecd0", { at: [0.4, 1.6, 0.2], glow: night });
    desk(k, night); ["#a8483a", "#d4a843", "#5c8a5a"].forEach((c, i) => k.box(0.32, 0.07, 0.24, c, { at: [-0.62, 0.87 + i * 0.07, 2.85], rot: [0, i * 0.3, 0] }));
  },
  tests(k, night) {
    room(k, "#7fb79a");
    for (let i = 0; i < 3; i++) { const ok = i !== 1; k.box(1.05, 0.7, 0.06, DARK, { at: [-1.2 + i * 1.2, 1.3, -1.37] }); k.box(0.95, 0.6, 0.02, ok ? "#4fd08a" : "#f07a63", { at: [-1.2 + i * 1.2, 1.3, -1.33], glow: night }); if (ok) { k.box(0.1, 0.22, 0.03, WHITE, { at: [-1.3 + i * 1.2, 1.24, -1.31], rot: [0, 0, 0.75] }); k.box(0.1, 0.4, 0.03, WHITE, { at: [-1.12 + i * 1.2, 1.31, -1.31], rot: [0, 0, -0.65] }); } else for (const r of [0.78, -0.78]) k.box(0.1, 0.42, 0.03, WHITE, { at: [-1.2 + i * 1.2, 1.3, -1.31], rot: [0, 0, r] }); }
    // Prüfstand mit Roboterarm
    k.box(2.6, 0.7, 0.8, WHITE, { at: [0, 0.45, -0.4] }); k.cyl(0.2, 0.26, 0.2, 8, "#f0a03c", { at: [-0.6, 0.9, -0.4] }); k.box(0.16, 0.8, 0.16, "#f0a03c", { at: [-0.45, 1.3, -0.4], rot: [0, 0, -0.4] }); k.box(0.7, 0.14, 0.14, "#f0a03c", { at: [0.02, 1.6, -0.4], rot: [0, 0, -0.35] }); k.box(0.1, 0.24, 0.2, DARK, { at: [0.34, 1.36, -0.4] });
    for (let i = 0; i < 3; i++) k.box(0.2, 0.04, 0.34, DARK, { at: [0.2 + i * 0.34, 0.83, -0.35] });
    desk(k, night, { top: WHITE }); k.box(0.22, 0.04, 0.4, DARK, { at: [-0.6, 0.86, 2.85] }); k.box(0.18, 0.02, 0.34, "#58e08a", { at: [-0.6, 0.885, 2.85], glow: night });
  },
  design(k, night) {
    room(k, "#e3b04a");
    const c = ["#e2605a", "#f0b840", "#4aa889", "#4a7fc4", "#b06ab3"];
    k.box(3.4, 1.2, 0.05, "#d9c3a0", { at: [0, 1.25, -1.39] }); for (let i = 0; i < 11; i++) k.box(0.36 + (i % 3) * 0.1, 0.3 + (i % 2) * 0.12, 0.03, i % 4 === 3 ? WHITE : c[i % 5], { at: [-1.4 + (i % 6) * 0.56, 1.52 - Math.floor(i / 6) * 0.55, -1.35], rot: [0, 0, ((i * 5) % 7 - 3) * 0.03] });
    k.ball(0.42, "#e2605a", { at: [-1.2, 0.4, 0.1], scale: [1, 0.75, 1] }); k.ball(0.42, "#4a7fc4", { at: [-0.3, 0.4, -0.3], scale: [1, 0.75, 1] });
    for (let i = 0; i < 5; i++) k.box(0.26, 0.04, 0.8, c[i], { at: [0.75, 0.6, -0.3], rot: [0, -0.5 + i * 0.25, 0] }); k.cyl(0.4, 0.4, 0.5, 10, WHITE, { at: [0.75, 0.33, -0.3] });
    desk(k, night, { top: WHITE }); k.box(0.6, 0.03, 0.4, DARK, { at: [-0.4, 0.9, 2.8], rot: [-0.25, 0, 0] }); k.box(0.52, 0.02, 0.33, "#f3a6c0", { at: [-0.4, 0.92, 2.8], rot: [-0.25, 0, 0], glow: night });
  },
  werkstatt(k, night, accent) {
    k.box(4.2, 0.1, 3.2, "#dcd8cf", { at: [0, 0.05, 0] }); k.box(4.2, 1.5, 0.16, WHITE, { at: [0, 0.8, -1.5] }); k.box(3.2, 0.06, 2.4, "#8aa0b4", { at: [0, 0.06, 2.6] });
    k.box(1.6, 0.9, 0.5, OAK, { at: [-1.1, 0.55, -1.1] }); k.box(0.45, 0.5, 0.36, DARK, { at: [-1.4, 1.25, -1.1] }); k.box(0.12, 0.05, 0.04, "#ff6b5a", { at: [-1.4, 1.38, -0.91], glow: true }); for (let i = 0; i < 3; i++) k.cyl(0.07, 0.06, 0.13, 7, i ? WHITE : accent, { at: [-0.95 + i * 0.22, 1.07, -1.05] });
    k.box(1.7, 0.36, 0.75, accent, { at: [1, 0.3, -0.9] }); k.box(1.7, 0.5, 0.2, accent, { at: [1, 0.62, -1.25] });
    k.box(0.9, 0.08, 0.6, WHITE, { at: [1, 0.36, 0.2] }); chair(k, -1.1, 0.4, 2.4, accent); plant(k, 1.8, 1.1);
    desk(k, night, { screens: 2 }); k.cyl(0.2, 0.17, 0.45, 8, GREY, { at: [1.25, 0.23, 3.1] });
  },
};

function tree(k: Kit, random: () => number, x: number, z: number) {
  const s = 0.8 + random() * 0.35, green = ["#63a05c", "#79b064", "#559264"][Math.floor(random() * 3)];
  k.in([x, 0, z], random() * 6, () => { k.box(1, 0.1, 1, "#8b8378", { at: [0, 0.02, 0] }); k.cyl(0.09, 0.12, 1.3, 6, "#6b4c38", { at: [0, 0.65, 0] }); k.ball(0.8, green, { at: [0, 1.9, 0], scale: [1, 1.12, 1] }); }, s);
}
const car = (k: Kit, x: number, z: number, ry: number, color: string, night: boolean) => k.in([x, 0, z], ry, () => { k.box(0.95, 0.36, 2, color, { at: [0, 0.36, 0] }); k.box(0.84, 0.34, 1.05, "#2e3742", { at: [0, 0.7, -0.1] }); k.box(0.8, 0.05, 0.95, color, { at: [0, 0.88, -0.1] }); for (const a of [-0.45, 0.45]) for (const b of [-0.62, 0.62]) k.cyl(0.2, 0.2, 0.14, 8, "#22262b", { at: [a, 0.2, b], rot: [0, 0, Math.PI / 2] }); for (const a of [-0.3, 0.3]) k.box(0.2, 0.1, 0.03, "#fff2c8", { at: [a, 0.4, 1.01], glow: night }); });

function island(random: () => number, night: boolean, g: Plan): Group {
  const k = new Kit(), pick = (l: string[]) => l[Math.floor(random() * l.length)];
  const accent = pick(["#d9634f", "#3f8f8a", "#4a7fc4", "#d99a3c", "#8562b0", "#5c9a58"]);
  // Grundstück: Strasse, Gehweg, Rasen, heller Innenhof
  k.cyl(13.2, 13.4, 0.3, 8, night ? "#3b424c" : "#7f8790", { at: [0, -0.62, 0], rot: [0, Math.PI / 8, 0] });
  for (let i = 0; i < 32; i++) { const a = (i / 32) * Math.PI * 2; if (i % 4 !== 2) k.box(0.9, 0.02, 0.13, "#eceadf", { at: [Math.cos(a) * 12.25, -0.455, Math.sin(a) * 12.25], rot: [0, -a + Math.PI / 2, 0] }); }
  k.cyl(11.5, 11.5, 0.5, 8, "#cfcbc2", { at: [0, -0.35, 0], rot: [0, Math.PI / 8, 0] });
  k.cyl(10.7, 10.7, 0.5, 8, night ? "#6b9268" : "#a5c985", { at: [0, -0.25, 0], rot: [0, Math.PI / 8, 0] });
  k.cyl(4.5, 4.5, 0.08, 24, "#e4dfd5", { at: [0, 0.02, 0] }); k.add(new TorusGeometry(3.1, 0.06, 4, 32), accent, { at: [0, 0.05, 0], rot: [Math.PI / 2, 0, 0] });
  for (const p of g.paths) { const a = g.rad(p); k.box(1.4, 0.05, 1.8, "#e4dfd5", { at: [Math.cos(a) * 4.9, 0.005, Math.sin(a) * 4.9], rot: [0, Math.atan2(Math.cos(a), Math.sin(a)), 0] }); }
  // Mitte: Baum im Pflanztrog mit Sitzbank rundum
  k.cyl(1.25, 1.25, 0.4, 16, OAK, { at: [0, 0.26, 0] }); k.cyl(0.95, 0.95, 0.5, 16, WHITE, { at: [0, 0.32, 0] }); k.cyl(0.85, 0.85, 0.04, 12, "#6b4c38", { at: [0, 0.58, 0] });
  k.cyl(0.1, 0.14, 1.2, 6, "#6b4c38", { at: [0, 1.1, 0] }); k.ball(0.72, "#6fae62", { at: [0, 2, 0] }); k.ball(0.45, "#82bd6c", { at: [0.42, 1.75, 0.2] });
  for (const p of g.places) { const a = g.rad(p); k.in([Math.cos(a) * RING, 0, Math.sin(a) * RING], g.turn(p), () => ROOM[p](k, night, accent)); }
  // Vorne: Tischtennis. An der freien Stelle: Parkplatz mit Autos
  k.in([0, 0, 8], 0, () => { k.box(2.7, 0.08, 1.5, "#2f7f76", { at: [0, 0.76, 0] }); k.box(2.7, 0.01, 0.05, WHITE, { at: [0, 0.81, 0] }); k.box(0.05, 0.2, 1.6, WHITE, { at: [0, 0.9, 0] }); for (const x of [-1.1, 1.1]) for (const z of [-0.5, 0.5]) k.box(0.08, 0.74, 0.08, DARK, { at: [x, 0.37, z] }); k.ball(0.05, "#f0a03c", { at: [0.7, 0.86, 0.3] }, 0); k.cyl(0.13, 0.13, 0.03, 8, "#d9634f", { at: [-0.8, 0.82, -0.2] }); });
  k.in([Math.cos(g.dock) * 8.5, 0, Math.sin(g.dock) * 8.5], Math.atan2(Math.cos(g.dock), Math.sin(g.dock)), () => { k.box(4.2, 0.04, 2.7, night ? "#4a515b" : "#8d949c", { at: [0, 0.01, 0.2] }); for (let i = 0; i < 4; i++) k.box(0.06, 0.02, 2.4, WHITE, { at: [-1.95 + i * 1.3, 0.04, 0.2] }); car(k, -1.3, 0.2, 0, accent, night); car(k, 1.3, 0.2, Math.PI, pick(["#e8e6e0", "#4a5662", "#5d8fc0"]), night); });
  // Schild mit Projektfarbe, Leuchten, Bäume
  for (const deg of [-66, -114, -20, -160, 76, 104]) { const a = (deg * Math.PI) / 180, x = Math.cos(a) * 4.95, z = Math.sin(a) * 4.95; k.cyl(0.04, 0.05, 1.5, 6, DARK, { at: [x, 0.75, z] }); k.ball(0.17, night ? "#fff0c4" : WHITE, { at: [x, 1.6, z], glow: night }); }
  for (let i = 0, n = 0; i < 140 && n < 13; i++) { const a = random() * Math.PI * 2, r = 8 + random() * 1.8; if (!g.free(a, Math.sin(a) < 0.2 ? 0.33 : 0.42)) continue; tree(k, random, Math.cos(a) * r, Math.sin(a) * r); n++; }
  for (let i = 0; i < 16; i++) { const a = random() * Math.PI * 2, r = 5.6 + random() * 1.6; if (g.free(a, 0.36)) k.box(0.7, 0.42, 0.4, LEAF, { at: [Math.cos(a) * r, 0.2, Math.sin(a) * r], rot: [0, -a, 0] }); }
  return k.build();
}

export const BUERO: Look = {
  id: "buero", label: "Büro",
  places: { leitung: "Eckbüro", backend: "Serverraum", design: "Designstudio", tests: "Testlabor", recherche: "Archiv", werkstatt: "Schreibtisch" },
  sky: (night) => night
    ? { background: "#171c24", ground: "#232a34", sun: "#b4c6f0", sunPower: 1.4, up: "#8796b8", down: "#3a3f48", ambient: 1.5, lamp: 22, lampColor: "#ffe3b0" }
    : { background: "#dfe7ec", ground: "#bcc5cb", sun: "#fff6e4", sunPower: 2.3, up: "#ffffff", down: "#b5b3aa", ambient: 1.6, lamp: 0, lampColor: "#ffe3b0" },
  island,
  dress(place, part, k) {
    if (part === "kopf") {
      if (place === "backend" || place === "werkstatt") { const c = place === "backend" ? "#2c3138" : "#d9634f"; k.add(new TorusGeometry(0.3, 0.03, 5, 12, Math.PI), c, { at: [0, 0.04, 0] }); for (const x of [-0.3, 0.3]) k.cyl(0.1, 0.1, 0.08, 8, c, { at: [x, 0, 0], rot: [0, 0, Math.PI / 2] }); }
      if (place === "design") { k.cyl(0.22, 0.31, 0.2, 10, "#e3b04a", { at: [0, 0.23, -0.02] }); k.cyl(0.315, 0.315, 0.08, 10, "#c9952f", { at: [0, 0.15, -0.02] }); }
      if (place === "recherche" || place === "tests") { for (const x of [-0.1, 0.1]) k.add(new TorusGeometry(0.08, 0.016, 5, 10), place === "tests" ? "#d9634f" : "#2f3440", { at: [x, 0, 0.265] }); k.box(0.06, 0.02, 0.02, "#2f3440", { at: [0, 0, 0.275] }); }
    }
    if (part === "rumpf") {
      if (place === "leitung") { for (const x of [-0.13, 0.13]) k.box(0.16, 0.6, 0.05, "#2f3a4d", { at: [x, -0.04, 0.2] }); k.box(0.12, 0.4, 0.04, WHITE, { at: [0, 0.06, 0.19] }); k.box(0.06, 0.34, 0.03, "#c0453a", { at: [0, 0.04, 0.225] }); }
      if (place === "backend") { k.cyl(0.24, 0.26, 0.1, 8, "#4a515b", { at: [0, 0.32, -0.04] }); k.box(0.28, 0.14, 0.04, "#4a515b", { at: [0, -0.14, 0.23] }); }
      if (place === "design") k.cyl(0.25, 0.27, 0.12, 8, "#e2605a", { at: [0, 0.3, 0] });
      if (place === "tests") for (const x of [-0.14, 0.14]) k.box(0.17, 0.56, 0.05, "#f7f7f4", { at: [x, -0.04, 0.2] });
      if (place === "recherche") for (const x of [-0.14, 0.14]) k.box(0.14, 0.5, 0.05, "#a8743f", { at: [x, 0, 0.2] });
      if (place === "werkstatt" || place === "tests") { for (const x of [-0.07, 0.07]) k.box(0.025, 0.34, 0.03, "#3f6fa8", { at: [x, 0.14, 0.215], rot: [0, 0, x * 2.6] }); k.box(0.14, 0.18, 0.03, WHITE, { at: [0, -0.1, 0.24] }); }
    }
    if (part === "hand") {
      if (place === "leitung") { k.cyl(0.07, 0.06, 0.15, 7, WHITE, { at: [0, 0.02, 0.1] }); k.cyl(0.06, 0.06, 0.02, 7, "#5a3a26", { at: [0, 0.1, 0.1] }); }
      if (place === "design") k.box(0.03, 0.03, 0.3, "#2f3440", { at: [0, 0, 0.12] });
      if (place === "tests") { k.box(0.26, 0.34, 0.03, OAK, { at: [0, 0.04, 0.1] }); k.box(0.2, 0.26, 0.04, WHITE, { at: [0, 0.03, 0.105] }); }
      if (place === "recherche") k.box(0.22, 0.28, 0.06, "#3f6a8f", { at: [0, 0.04, 0.1] });
    }
  },
  motion: { leitung: "schreiben", backend: "tippen", design: "malen", tests: "prüfen", recherche: "lesen", werkstatt: "tippen" },
  fx: {
    backend: { colors: ["#58e08a", "#7cc4ff"], up: 1.2, spread: 0.35, fall: -0.1, size: 0.07, rate: 6 },
    tests: { colors: ["#4fd08a", "#4fd08a", "#f07a63"], up: 1.1, spread: 0.4, fall: 0.2, size: 0.09, rate: 4 },
    design: { colors: ["#e2605a", "#f0b840", "#4aa889", "#4a7fc4"], up: 1.2, spread: 0.6, fall: 1.4, size: 0.08, rate: 6 },
    recherche: { colors: ["#ffffff", "#f2ead6"], up: 1, spread: 0.45, fall: 0.5, size: 0.11, rate: 3 },
    werkstatt: { colors: ["#7cc4ff", "#ffffff"], up: 1.1, spread: 0.35, fall: 0, size: 0.07, rate: 5 },
    leitung: { colors: ["#ffffff", "#ffe08a"], up: 1, spread: 0.4, fall: 0.4, size: 0.09, rate: 3 },
  },
};
