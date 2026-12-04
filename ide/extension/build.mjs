// Baut die Erweiterung (Node, für VS Code) und die Ansicht (React im Webview) mit esbuild
import { build } from "esbuild";
import "./icons.mjs";
import "./themes.mjs";
await build({ entryPoints: ["src/extension.ts"], bundle: true, platform: "node", format: "cjs", target: "node20", external: ["vscode"], outfile: "out/extension.js", sourcemap: true });
await build({ entryPoints: ["webview/main.tsx"], bundle: true, platform: "browser", format: "iife", target: "es2022", outfile: "out/view.js", jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' }, minify: true });
await build({ entryPoints: ["webview/chat.tsx"], bundle: true, platform: "browser", format: "iife", target: "es2022", outfile: "out/chat.js", jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' }, minify: true });
await build({ entryPoints: ["webview/team.tsx"], bundle: true, platform: "browser", format: "iife", target: "es2022", outfile: "out/team.js", jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' }, minify: true });
console.log("Erweiterung gebaut: out/extension.js, out/view.js, out/chat.js, out/team.js");
