// Adresse der Lenzo-Seite fürs Handy, die ohne Einrichten gilt. Sie kommt beim Bauen hinein (VITE_LENZO_HANDY).
// Leer heisst: Lenzo fragt wie bisher nach einer eigenen Adresse.
import { readPage } from "./phoneHub";
export const homePage = (value: string | undefined): string => (value ? readPage(value) ?? "" : "");
