// Baut den Worker für die Sandbox zu einer Datei. Die Agent-SDKs bleiben draussen,
// sie bringen eigene Programme mit und werden in der Sandbox installiert.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { build } from "esbuild";

const external = ["@anthropic-ai/claude-agent-sdk", "@openai/codex-sdk", "semver"];
const root = JSON.parse(readFileSync("package.json", "utf8"));

mkdirSync("dist-worker", { recursive: true });
await build({
  entryPoints: ["src/cloud/worker.ts"], outfile: "dist-worker/worker.mjs",
  bundle: true, platform: "node", format: "esm", target: "node22", external,
});
writeFileSync("dist-worker/package.json", JSON.stringify({
  name: "relvo-worker", private: true, type: "module",
  dependencies: Object.fromEntries(external.map((name) => [name, root.dependencies[name]])),
}, null, 2));
