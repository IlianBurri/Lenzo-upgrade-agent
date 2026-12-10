#!/usr/bin/env node
// Ersatz für docker/podman in den Tests des Container-Modus: schreibt die Argumente von «run» in FAKE_DOCKER_LOG und
// führt danach den Befehl hinter dem Image aus. «claude» wird zum Fake-Agenten (FAKE_CLAUDE_BIN), alles andere läuft direkt.
import { appendFileSync } from "node:fs";
import { spawn } from "node:child_process";
const [sub, ...args] = process.argv.slice(2);
if (sub === "info" || sub === "image") process.exit(0);
if (sub !== "run") process.exit(2);
const w = args.indexOf("-w");
const image = args[w + 2];
const cmd = args.slice(w + 3);
if (process.env.FAKE_DOCKER_LOG) appendFileSync(process.env.FAKE_DOCKER_LOG, `${JSON.stringify({ args, image, cmd })}\n`);
const [prog, ...rest] = cmd[0] === "claude" ? [process.env.FAKE_CLAUDE_BIN, ...cmd.slice(1)] : cmd;
const child = spawn(prog, rest, { stdio: "inherit", cwd: args[w + 1] });
child.on("exit", (c) => process.exit(c ?? 1));
