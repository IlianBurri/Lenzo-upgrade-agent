// Vorlagen für neue Repos aus Lenzo: wenige Dateien, damit ein erster Auftrag sofort Checks hat.
// Versionen als Bereich: npm holt beim ersten Lauf die neueste passende, Lenzo hebt sie später an.

export interface RepoTemplate { label: string; checks: string[]; files: Record<string, string> }

const readme = (name: string, text: string) => `# ${name}\n\n${text}\n\nAngelegt mit [Lenzo](https://lenzo-ai.vercel.app).\n`;
const GITIGNORE = "node_modules/\ndist/\n.env\n";

export const TEMPLATES: Record<string, (name: string) => RepoTemplate> = {
  empty: (name) => ({
    label: "Leer mit README",
    checks: [],
    files: { "README.md": readme(name, "Ein neues Projekt.") },
  }),

  node: (name) => ({
    label: "Node-Projekt mit Tests",
    checks: ["npm test"],
    files: {
      "README.md": readme(name, "Node-Projekt. Tests mit `npm test`."),
      ".gitignore": GITIGNORE,
      "package.json": JSON.stringify({ name, version: "0.1.0", private: true, type: "module", scripts: { test: "node --test" } }, null, 2) + "\n",
      "index.js": "export function greet(name) {\n  return `Hallo ${name}`;\n}\n",
      "index.test.js": [
        'import { test } from "node:test";',
        'import assert from "node:assert/strict";',
        'import { greet } from "./index.js";',
        "",
        'test("greet", () => assert.equal(greet("Welt"), "Hallo Welt"));',
        "",
      ].join("\n"),
    },
  }),

  // Für den Builder: Next.js mit Tailwind, wie Vercel es direkt baut. JavaScript statt TypeScript, damit es ohne Typfehler startet.
  website: (name) => ({
    label: "Website (Next.js + Tailwind)",
    checks: ["npm run build"],
    files: {
      "README.md": readme(name, "Website mit Next.js und Tailwind. Gebaut im Chat mit Lenzo."),
      ".gitignore": GITIGNORE + ".next/\n.next-live/\n",
      // Live mitschauen (src/live.ts): eigener Ordner, damit sich der Dev-Server und die Checks nicht in die Quere kommen
      "next.config.mjs": 'export default {\n  distDir: process.env.LENZO_LIVE ? ".next-live" : ".next",\n  allowedDevOrigins: ["*.trycloudflare.com"],\n};\n',
      "package.json": JSON.stringify({
        name, version: "0.1.0", private: true,
        scripts: { dev: "next dev", build: "next build", start: "next start" },
        dependencies: { next: "^15.0.0", react: "^19.0.0", "react-dom": "^19.0.0" },
        devDependencies: { tailwindcss: "^4.0.0", "@tailwindcss/postcss": "^4.0.0", postcss: "^8.4.0" },
      }, null, 2) + "\n",
      // Vercel baut nicht bei jedem Push, Lenzo löst die Deploys aus (siehe src/cloud/hosting.ts)
      "vercel.json": JSON.stringify({ git: { deploymentEnabled: false } }, null, 2) + "\n",
      "postcss.config.mjs": 'export default { plugins: { "@tailwindcss/postcss": {} } };\n',
      "app/globals.css": '@import "tailwindcss";\n',
      "app/layout.jsx": `import "./globals.css";\n\nexport const metadata = { title: "${name}" };\n\nexport default function RootLayout({ children }) {\n  return (\n    <html lang="de">\n      <body className="min-h-screen bg-white text-slate-900 antialiased">{children}</body>\n    </html>\n  );\n}\n`,
      "app/page.jsx": `export default function Home() {\n  return (\n    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-4 px-6">\n      <h1 className="text-4xl font-bold tracking-tight">${name}</h1>\n      <p className="text-lg text-slate-600">Beschreib Lenzo im Chat, was hier stehen soll.</p>\n    </main>\n  );\n}\n`,
      // GitHub Codespace mit Desktop im Browser (Port 6080), um dem Agent zuzusehen. Ohne Passwort:
      // der weitergeleitete Port ist nur mit deiner GitHub-Anmeldung erreichbar.
      ".devcontainer/devcontainer.json": JSON.stringify({
        name,
        image: "mcr.microsoft.com/devcontainers/javascript-node:22",
        features: {
          "ghcr.io/devcontainers/features/desktop-lite:1": { password: "noPassword" },
          "ghcr.io/anthropics/devcontainer-features/claude-code:1": {},
        },
        forwardPorts: [6080, 3000],
        portsAttributes: { 6080: { label: "Desktop", onAutoForward: "openBrowser" }, 3000: { label: "Website" } },
        postCreateCommand: "npm install",
        hostRequirements: { cpus: 2 },
      }, null, 2) + "\n",
      // Anweisungen für den Agent: bleiben im Repo, damit jeder Lauf dieselben Regeln sieht
      "AGENTS.md": [
        "# Regeln für dieses Projekt",
        "",
        "- Next.js App Router in `app/`, Tailwind für das Aussehen. JavaScript (.jsx), kein TypeScript.",
        "- Keine neuen Pakete ohne Grund. Bilder als Platzhalter von https://placehold.co oder als SVG.",
        "- Die Seite muss mit `npm run build` fehlerfrei bauen.",
        "- Texte für Besucher in der Sprache des Auftrags, freundlich und ohne Fachjargon.",
        "- Keine Geheimnisse, Schlüssel oder Passwörter in den Code.",
        "",
      ].join("\n"),
    },
  }),

  "vite-react": (name) => ({
    label: "Web-App (Vite + React)",
    checks: ["npm run build"],
    files: {
      "README.md": readme(name, "Web-App mit Vite und React. Starten mit `npm install` und `npm run dev`."),
      ".gitignore": GITIGNORE,
      "package.json": JSON.stringify({
        name, version: "0.1.0", private: true, type: "module",
        scripts: { dev: "vite", build: "vite build", preview: "vite preview" },
        dependencies: { react: "^19.0.0", "react-dom": "^19.0.0" },
        devDependencies: { vite: "^7.0.0", "@vitejs/plugin-react": "^5.0.0" },
      }, null, 2) + "\n",
      "vite.config.js": 'import { defineConfig } from "vite";\nimport react from "@vitejs/plugin-react";\n\nexport default defineConfig({ plugins: [react()] });\n',
      "index.html": `<!doctype html>\n<html lang="de">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <title>${name}</title>\n  </head>\n  <body>\n    <div id="root"></div>\n    <script type="module" src="/src/main.jsx"></script>\n  </body>\n</html>\n`,
      "src/main.jsx": 'import { createRoot } from "react-dom/client";\nimport App from "./App.jsx";\n\ncreateRoot(document.getElementById("root")).render(<App />);\n',
      "src/App.jsx": `export default function App() {\n  return <h1>${name}</h1>;\n}\n`,
    },
  }),
};
