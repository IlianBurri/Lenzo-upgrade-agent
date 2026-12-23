import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  // Namen stehen lassen: die Angaben zu einem Fehler nennen das Bauteil (crash.ts), sonst hiesse es dort «uwt»
  esbuild: { minifyIdentifiers: false, minifySyntax: true, minifyWhitespace: true },
  server: { port: 1420, strictPort: true, watch: { ignored: ["**/src-tauri/**"] } },
});
