// invoke wie aus @tauri-apps/api/core, nur kommen Fehlermeldungen aus dem Rust-Teil in der Sprache der Oberfläche zurück
import { invoke as raw, type InvokeArgs, type InvokeOptions } from "@tauri-apps/api/core";
import { trError } from "./i18n";

export async function invoke<T>(cmd: string, args?: InvokeArgs, options?: InvokeOptions): Promise<T> {
  try {
    return await raw<T>(cmd, args, options);
  } catch (e) {
    throw typeof e === "string" ? trError(e) : e;
  }
}
