// Standardwerte, die CLI, lokaler Server und Cloud-API teilen. Absichtlich ohne
// Abhängigkeiten, damit die Vercel Function nicht das Agent-SDK mitlädt.
import type { Settings } from "./server/types.js";

export const DEFAULT_TOOLS = ["Read", "Edit", "Write", "Glob", "Grep", "Bash", "WebFetch"];

export const DEFAULT_SETTINGS: Settings = {
  theme: "system", density: "comfortable", defaultAgentId: "", defaultVersion: "next", schedulerPaused: false,
  maxParallel: 1, language: "de",
};
