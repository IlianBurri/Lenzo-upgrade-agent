// Alle Looks der Welt und welcher gewählt ist
import { BUERO } from "./buero";
import { DORF } from "./dorf";
import type { Look } from "./look";
import { WELTRAUM } from "./weltraum";

export const LOOKS: Look[] = [DORF, BUERO, WELTRAUM];
const KEY = "lenzo.world.look";
export const loadLook = (s: Pick<Storage, "getItem"> = localStorage): Look => LOOKS.find((l) => l.id === s.getItem(KEY)) ?? DORF;
export const saveLook = (l: Look, s: Pick<Storage, "setItem"> = localStorage) => s.setItem(KEY, l.id);
