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
