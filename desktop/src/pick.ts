// Datei- und Ordnerauswahl über pick.rs (mit Lenzo als Eltern-Fenster, bleibt so im Vollbild). null = abgebrochen.
import { invoke } from "@tauri-apps/api/core";

export const pickPaths = (o: { directory?: boolean; multiple?: boolean; title?: string } = {}) =>
  invoke<string[] | null>("pick_paths", { directory: !!o.directory, multiple: !!o.multiple, title: o.title ?? null });

export const pickFolder = async (title?: string) => (await pickPaths({ directory: true, title }))?.[0] ?? null;

export const pickSave = (o: { title?: string; name?: string } = {}) =>
  invoke<string | null>("pick_save", { title: o.title ?? null, name: o.name ?? null });
