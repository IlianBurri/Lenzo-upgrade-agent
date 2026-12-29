<div align="center">

<img src="web/public/icon.svg" width="56" alt="" />

[Deutsch](README.md) · **English** · [中文](README.zh-CN.md)

# Lenzo

**Your agents do the work. You decide.**

A team of AI agents for your projects, as a desktop app and in the terminal.<br />
Runs on your own Claude Code or Codex subscription. Lenzo stores no keys.

[Website](https://lenzo.fun) · [Apache-2.0](LICENSE) · [Install in the terminal](#in-the-terminal) · [Layout](#layout) · [Contributing](#contributing)

</div>

<br />

## What Lenzo does

- **A team instead of a chat.** Buddies are agents with a name, role, permissions and model. One manager per
  project hands out tasks to the others and gets the results back.
- **Three levels for every action.** Reading is free. Changes follow the agent's permissions. Important steps like
  `git push`, `rm -rf`, `sudo` or a deploy always ask, whatever the permissions say.
- **Each agent in its own working copy.** Agents work in their own Git worktrees and never overwrite each other.
  You see the diff and take all of it or nothing. If there is a conflict, your project stays untouched.
- **Checked results.** When an agent is done, Lenzo runs the tests itself instead of taking the agent's word for it.
- **One field, every step in view.** In the desktop app you write what you want. Lenzo picks the agent or suggests a plan,
  and you can open and read every step.
- **Try it before you take it over.** Start the app from the agent's copy, or let another agent click through it, with a
  picture for every step.
- **Keep building from your phone.** A page in the browser connects your phone to Lenzo on your laptop, encrypted. For now
  you run the small relay yourself: [how it works (German)](desktop/relay/README.md#handy-seite).
- **Skills and memory.** Instructions in the open `SKILL.md` format and notes per project go into every
  session. Agents suggest new skills, which are only saved after your OK.
- **Your subscription, your data.** Claude Code and Codex run with your own account on your own machine.

## In the terminal

```bash
curl -fsSL https://lenzo.fun/install.sh | sh
```

Needs Node 20 and Claude Code or Codex. The script downloads a single file, checks its checksum and puts
`lenzo` in `~/.local/bin`, without admin rights. Running it again updates Lenzo. [View the script](web/public/install.sh).

```bash
cd my-project
lenzo
```

Prefer the browser? `lenzo web` opens the same agents as a web page: the team on the left, the chat in the middle,
approvals with one click. The page only runs on your machine (127.0.0.1) and only lets in whoever has the link from
the terminal. Use `--port` for another port and `--no-open` to skip opening the browser.

**Container mode (new, not yet well tested).** With `lenzo --sandbox` (also `lenzo web --sandbox`), Claude Code runs in
a Docker or Podman container and only sees the agent's working copy. Your home folder, your keys and your checkout
are invisible, the Git directory is read-only (Lenzo commits itself when you take the changes), and test runs happen
in the container without network access. Setup:

```bash
lenzo sandbox build    # builds the image with Claude Code, once
lenzo sandbox login    # signs Claude Code in inside the container, separate from your own login
lenzo --sandbox
```

This does not protect against the network (the AI needs it) or against what happens inside the working copy itself.
Codex runs in the restricted Codex sandbox anyway.

| Input | What happens |
|---|---|
| `@Rita schau dir die Tests an` | Message to a buddy |
| `Tab` | Dashboard, sessions side by side, one in focus |
| `j` / `n` / `i` | Allow an approval, deny it, always allow for this session |
| `/diff Tom`, `/übernehmen Tom` | View a buddy's work and merge it into your branch |
| `/skills`, `/hilfe` | Skills and all commands |

The terminal app itself speaks German for now; commands and keys are as shown above.

Buddies live in `.lenzo/agents/*.json` (project) and `~/.lenzo/agents/` (your own), memory in
`.lenzo/memory.md` and `~/.lenzo/memory.md`.

## Desktop app

Lenzo Desktop is a [Tauri](https://tauri.app) app with a Rust backend and a React interface, for Linux, Windows and macOS.

```bash
cd desktop
npm ci
cargo tauri dev
```

You need Rust and the [Tauri prerequisites](https://tauri.app/start/prerequisites/). The
[installer.yml](.github/workflows/installer.yml) workflow builds installers on GitHub.

## Layout

| Folder | What is inside |
|---|---|
| [`desktop/`](desktop) | Lenzo Desktop: interface in `src/`, Rust backend in `src-tauri/` |
| [`harness/`](harness) | Lenzo in the terminal: core without interface (`src/core/`), Ink interface (`src/tui/`) and `lenzo web` (`src/web/`) |
| [`web/`](web) | Website (`src/site/`) and web app on lenzo.fun |
| [`src/`](src), [`api/`](api) | Upgrade agent and cloud backend, see [docs/upgrade-agent.md](docs/upgrade-agent.md) |
| [`test/`](test) | Tests for the backend, permissions and desktop logic |
| [`docs/`](docs) | Guide to building your own agents, plans, hosting |

The rules for the three levels live in one place: [`desktop/src/permissions.ts`](desktop/src/permissions.ts).
The desktop app and the terminal use the same file.

## Contributing

```bash
npm ci
npm run typecheck
npm test
```

For the terminal: `cd harness && npm ci && npm test`, to try it out `npm run dev`. Tests run with
fake agents, never with real accounts. GitHub checks every pull request with [pruefung.yml](.github/workflows/pruefung.yml).

Please do not report security issues as GitHub issues; follow [SECURITY.md](SECURITY.md) instead.

## License

[Apache License 2.0](LICENSE). You may use, change and share Lenzo, also commercially. Keep the license text and
the notices in [NOTICE](NOTICE), and mark what you changed.
