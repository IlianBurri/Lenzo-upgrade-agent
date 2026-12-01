// Kern von «Im Container starten», ohne VS Code: Projektart erkennen, Vorgaben (.lenzo/container.json) mit
// Vorschlägen füllen, Dockerfile und compose.yaml daraus schreiben, Docker oder Podman finden.
// Der Projektordner wird in den Container gehängt: Änderungen sind sofort drin, Live-Reload läuft weiter.
// node_modules und .venv bleiben im Container (eigene Volumes), damit Windows- und Linux-Pakete sich nicht mischen.
import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import * as path from "node:path";

export interface ContainerSpec {
  /** Basis-Image, zum Beispiel node:22-alpine */
  image: string;
  /** Port der App im Container, wird gleich nach aussen gegeben */
  port: number;
  /** Einmal beim Bauen (Pakete installieren), leer = nichts */
  install: string;
  /** Startbefehl; muss auf 0.0.0.0 hören, nicht nur auf localhost */
  command: string;
  /** Feste Umgebungsvariablen. Geheimes nicht hier hinein (die Datei landet oft in Git), dafür useEnvFile. */
  env: Record<string, string>;
  /** Die .env des Projekts mitgeben (Werte bleiben in der .env, nicht in den Lenzo-Dateien) */
  useEnvFile: boolean;
  /** Ordner, die im Container bleiben (nicht vom Rechner gespiegelt) */
  keep: string[];
}

export type ProjectKind = "vite" | "next" | "node" | "python" | "go" | "static" | "unknown";

const exists = (p: string) => fs.access(p).then(() => true, () => false);
const readJson = async (p: string) => JSON.parse(await fs.readFile(p, "utf8"));

/** Projektart und vorgeschlagene Vorgaben. Nur ein Vorschlag: das Formular zeigt alles zum Anpassen. */
export async function suggest(root: string): Promise<{ kind: ProjectKind; spec: ContainerSpec }> {
  const base = { env: {}, useEnvFile: await exists(path.join(root, ".env")), keep: [] as string[] };
  if (await exists(path.join(root, "package.json"))) {
    const pkg = await readJson(path.join(root, "package.json"));
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    const pm = (await exists(path.join(root, "pnpm-lock.yaml"))) ? "pnpm" : (await exists(path.join(root, "yarn.lock"))) ? "yarn" : "npm";
    const install = pm === "npm" ? ((await exists(path.join(root, "package-lock.json"))) ? "npm ci" : "npm install") : `corepack enable && ${pm} install`;
    const run = (s: string) => (pm === "npm" ? `npm run ${s} --` : `${pm} ${s}`);
    const node = { ...base, image: "node:22-alpine", install, keep: ["node_modules"] };
    if (deps.next) return { kind: "next", spec: { ...node, port: 3000, command: `${run("dev")} -H 0.0.0.0 -p 3000` } };
    if (deps.vite) return { kind: "vite", spec: { ...node, port: 5173, command: `${run("dev")} --host 0.0.0.0 --port 5173` } };
    const script = pkg.scripts?.dev ? "dev" : pkg.scripts?.start ? "start" : null;
    return { kind: "node", spec: { ...node, port: 3000, env: { PORT: "3000", HOST: "0.0.0.0" }, command: script ? (pm === "npm" ? `npm run ${script}` : `${pm} ${script}`) : `node ${pkg.main ?? "index.js"}` } };
  }
  const req = (await exists(path.join(root, "requirements.txt"))) ? await fs.readFile(path.join(root, "requirements.txt"), "utf8") : "";
  if (req || (await exists(path.join(root, "pyproject.toml")))) {
    const py = { ...base, image: "python:3.12-slim", port: 8000, install: req ? "pip install --no-cache-dir -r requirements.txt" : "pip install --no-cache-dir .", keep: [".venv"] };
    if (await exists(path.join(root, "manage.py"))) return { kind: "python", spec: { ...py, command: "python manage.py runserver 0.0.0.0:8000" } };
    if (/fastapi|uvicorn/i.test(req)) return { kind: "python", spec: { ...py, command: "uvicorn main:app --host 0.0.0.0 --port 8000 --reload" } };
    if (/flask/i.test(req)) return { kind: "python", spec: { ...py, port: 5000, command: "flask run --host 0.0.0.0 --port 5000 --debug" } };
    return { kind: "python", spec: { ...py, command: "python main.py" } };
  }
  if (await exists(path.join(root, "go.mod"))) return { kind: "go", spec: { ...base, image: "golang:1.23-alpine", port: 8080, install: "go mod download", command: "go run ." } };
  if (await exists(path.join(root, "index.html"))) return { kind: "static", spec: { ...base, image: "nginx:alpine", port: 80, install: "", command: "", useEnvFile: false } };
  return { kind: "unknown", spec: { ...base, image: "alpine:3", port: 8080, install: "", command: "" } };
}

/** Vorgaben prüfen, bevor daraus Dateien werden (sie kommen aus einem Formular oder einer Datei von Hand) */
export function validate(s: ContainerSpec): string | null {
  if (!/^[a-z0-9][a-z0-9._\/:@-]*$/i.test(s.image)) return "image";
  if (!Number.isInteger(s.port) || s.port < 1 || s.port > 65535) return "port";
  if (Object.keys(s.env).some((k) => !/^[A-Za-z_][A-Za-z0-9_]*$/.test(k))) return "env";
  if (s.keep.some((k) => !/^[\w.\-\/]+$/.test(k) || k.includes(".."))) return "keep";
  if (/[\r\n]/.test(s.install + s.command)) return "command";
  return null;
}

const yamlStr = (v: string) => JSON.stringify(v); // JSON-Strings sind gültiges YAML

/** Dockerfile und compose.yaml. Gebaut wird aus dem Projektordner, die Dateien liegen in .lenzo/. */
export function render(s: ContainerSpec): { dockerfile: string; compose: string; ignore: string } {
  const isStatic = s.image.startsWith("nginx");
  const dockerfile = isStatic
    ? `# Erzeugt von Lenzo aus .lenzo/container.json\nFROM ${s.image}\nCOPY . /usr/share/nginx/html\nEXPOSE ${s.port}\n`
    : [
      "# Erzeugt von Lenzo aus .lenzo/container.json. Änderungen am besten dort, dann neu erzeugen.",
      `FROM ${s.image}`,
      "WORKDIR /app",
      "COPY . .",
      ...(s.install ? [`RUN ${s.install}`] : []),
      `EXPOSE ${s.port}`,
      `CMD ["sh", "-c", ${JSON.stringify(s.command || "sleep infinity")}]`,
      "",
    ].join("\n");
  const app = [
    "    build:",
    "      context: ..",
    "      dockerfile: .lenzo/Dockerfile",
    "    ports:",
    `      - ${yamlStr(`${s.port}:${s.port}`)}`,
    "    volumes:",
    `      - ${yamlStr(isStatic ? "..:/usr/share/nginx/html:ro" : "..:/app")}`,
    ...(isStatic ? [] : s.keep.map((k) => `      - ${yamlStr(`/app/${k}`)}`)),
    ...(Object.keys(s.env).length ? ["    environment:", ...Object.entries(s.env).map(([k, v]) => `      ${k}: ${yamlStr(v)}`)] : []),
    ...(s.useEnvFile ? ["    env_file:", "      - ../.env"] : []),
    // Pakete beim Start nachziehen: die Volumes oben sind beim ersten Mal leer, und package.json kann sich ändern
    ...(!isStatic && s.command ? ["    command:", `      - sh`, `      - -c`, `      - ${yamlStr(s.install ? `${s.install} && ${s.command}` : s.command)}`] : []),
  ];
  const compose = `# Erzeugt von Lenzo aus .lenzo/container.json\nname: lenzo-app\nservices:\n  app:\n${app.join("\n")}\n`;
  const ignore = ["# Erzeugt von Lenzo: nicht ins Image kopieren", "node_modules", ".venv", ".git", ".env", ".env.*", "dist", "build", ".next", ".lenzo/*.json", ""].join("\n");
  return { dockerfile, compose, ignore };
}

const run = (cmd: string, args: string[], timeout = 15000) => new Promise<{ ok: boolean; out: string }>((done) =>
  execFile(cmd, args, { windowsHide: true, timeout }, (e, out, err) => done({ ok: !e, out: String(out || err || e?.message || "").trim() })));

export type Runtime = { cli: "docker" | "podman"; running: boolean };

/** Docker oder Podman: was ist installiert, und läuft der Dienst? Docker zuerst, weil verbreiteter. */
export async function findRuntime(): Promise<Runtime | null> {
  for (const cli of ["docker", "podman"] as const) {
    const v = await run(cli, ["--version"]);
    if (!v.ok) continue;
    const info = await run(cli, ["info", "--format", "{{.ServerVersion}}{{.Host.Arch}}"]);
    return { cli, running: info.ok };
  }
  return null;
}
