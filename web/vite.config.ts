import { defineConfig, type Plugin } from "vite";
import path from "node:path";
import react from "@vitejs/plugin-react";

/** Im Entwicklungsserver dieselben Wege wie in vercel.json */
const appRoutes = (): Plugin => ({
  name: "lenzo-app-routes",
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      if (/^\/(impressum|datenschutz)(\/|$|\?)/.test(req.url ?? "")) req.url = "/legal.html";
      else if (/^\/app(\/|$|\?)/.test(req.url ?? "")) req.url = "/app.html";
      // Die deutsche und die chinesische Startseite werden erst beim Build als /de/ und /zh/index.html geschrieben
      else if (/^\/(de|zh)(\/|$|\?)/.test(req.url ?? "")) req.url = "/index.html";
      next();
    });
  },
});

// Im Entwicklungsmodus (npm run dev:web) leitet Vite /api an den laufenden Server weiter.
export default defineConfig(({ isSsrBuild }) => ({
  root: __dirname,
  // .env.local liegt im Hauptordner. Vite gibt daraus nur VITE_-Variablen an die Oberfläche weiter.
  envDir: "..",
  plugins: [react(), appRoutes()],
  build: { outDir: "dist", emptyOutDir: true, ...(isSsrBuild ? {} : { rollupOptions: { input: {
    index: path.join(__dirname, "index.html"), legal: path.join(__dirname, "legal.html"),
    // Das Dashboard des Upgrade-Agents läuft nur lokal (lenzo-upgrade serve), auf lenzo.fun gibt es keins
    ...(process.env.VERCEL ? {} : { app: path.join(__dirname, "app.html") }),
  } } }) },
  server: { proxy: { "/api": "http://localhost:4317" } },
}));
