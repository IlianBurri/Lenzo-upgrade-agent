// Die Handy-Seite: eigener kleiner Bau, ohne die Desktop-App. `npx vite build --config handy/vite.config.ts` in desktop/.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  plugins: [react()],
  // Schrift und Bilder als Dateien: die Regeln der Seite erlauben nichts Eingebettetes (relay/page.mjs)
  build: { outDir: "dist", emptyOutDir: true, assetsInlineLimit: 0, target: "es2022" },
});
