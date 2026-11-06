import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Im Entwicklungsmodus (npm run dev:web) leitet Vite /api an den laufenden Server weiter.
export default defineConfig({
  root: __dirname,
  // .env.local liegt im Hauptordner. Vite gibt daraus nur VITE_-Variablen an die Oberfläche weiter.
  envDir: "..",
  plugins: [react()],
  build: { outDir: "dist", emptyOutDir: true },
  server: { proxy: { "/api": "http://localhost:4317" } },
});
