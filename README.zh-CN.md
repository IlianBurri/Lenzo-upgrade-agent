<div align="center">

<img src="web/public/icon.svg" width="56" alt="" />

[Deutsch](README.md) · [English](README.en.md) · **中文**

# Lenzo

**你的智能体干活，你来做决定。**

一支为你的项目工作的 AI 智能体团队，提供桌面应用和终端两种用法。<br />
使用你自己的 Claude Code 或 Codex 订阅运行。Lenzo 不保存任何密钥。

[网站](https://lenzo.fun) · [Apache-2.0](LICENSE) · [在终端中安装](#在终端中使用) · [目录结构](#目录结构) · [参与贡献](#参与贡献)

</div>

<br />

## Lenzo 能做什么

- **一个团队，而不只是一个聊天窗口。** Buddy 是有名字、角色、权限和模型的智能体。每个项目有一位经理，
  负责把任务分派给其他智能体，并收回结果。
- **每个操作分三个级别。** 读取不受限制。修改遵循该智能体的权限。`git push`、`rm -rf`、`sudo` 或部署这类重要操作，
  无论权限如何设置，都一定会先询问你。
- **每个智能体都有自己的工作副本。** 智能体在各自的 Git worktree 中工作，互不覆盖。你可以查看差异，
  然后全部接受或全部放弃。如果发生冲突，你的项目保持不变。
- **经过检验的结果。** 智能体完成后，Lenzo 会自己运行测试，而不是轻信智能体的说法。
- **一个输入框，每一步都看得见。** 在桌面应用中写下你想要的，Lenzo 会选择智能体或提出计划，每个步骤都可以打开查看。
- **采纳之前先试用。** 从智能体的副本启动应用，或让另一个智能体逐步操作，每一步都附有截图。
- **用手机继续开发。** 浏览器中的页面以加密方式把手机连接到电脑上的 Lenzo。目前需要你自己运行小型中继服务器：
  [说明（德语）](desktop/relay/README.md#handy-seite)。
- **技能和记忆。** 采用开放格式 `SKILL.md` 的说明和每个项目的笔记会进入每一次会话。
  智能体可以提议新技能，只有在你同意后才会保存。
- **你的订阅，你的数据。** Claude Code 和 Codex 使用你自己的账号在你的电脑上运行。

## 在终端中使用

```bash
curl -fsSL https://lenzo.fun/install.sh | sh
```

需要 Node 20 以及 Claude Code 或 Codex。该脚本会下载单个文件，校验其校验和，并把 `lenzo` 放到 `~/.local/bin`，
无需管理员权限。再次运行即可更新。[查看脚本](web/public/install.sh)。

```bash
cd my-project
lenzo
```

更喜欢用浏览器？`lenzo web` 会以网页形式打开同样的智能体：左边是团队，中间是聊天，一键处理审批。
该页面只在你的电脑上运行（127.0.0.1），只有拿到终端里那个链接的人才能进入。用 `--port` 指定其他端口，
用 `--no-open` 则不自动打开浏览器。

**容器模式（新功能，尚未充分测试）。** 使用 `lenzo --sandbox`（也可以 `lenzo web --sandbox`）时，Claude Code 在
Docker 或 Podman 容器中运行，只能看到该智能体的工作副本。你的主目录、密钥和本地检出都不可见，Git 目录为只读
（接受更改时由 Lenzo 自己提交），测试在容器中无网络运行。设置方法：

```bash
lenzo sandbox build    # 构建包含 Claude Code 的镜像，只需一次
lenzo sandbox login    # 在容器内登录 Claude Code，与你自己的登录分开
lenzo --sandbox
```

它无法防护网络层面的风险（AI 需要网络），也无法防护工作副本内部发生的事情。
Codex 本身就运行在受限的 Codex 沙箱中。

| 输入 | 效果 |
|---|---|
| `@Rita schau dir die Tests an` | 给某个 Buddy 发消息 |
| `Tab` | 仪表盘：会话并排显示，其中一个处于焦点 |
| `j` / `n` / `i` | 批准、拒绝、本次会话内始终允许 |
| `/diff Tom`、`/übernehmen Tom` | 查看某个 Buddy 的工作并合并到你的分支 |
| `/skills`、`/hilfe` | 技能和全部命令 |

终端应用目前只有德语界面，命令和按键如上表所示。

Buddy 保存在 `.lenzo/agents/*.json`（项目）和 `~/.lenzo/agents/`（个人）中，记忆保存在
`.lenzo/memory.md` 和 `~/.lenzo/memory.md` 中。

## 桌面应用

Lenzo Desktop 是一个 [Tauri](https://tauri.app) 应用，后端使用 Rust，界面使用 React，支持 Linux、Windows 和 macOS。

```bash
cd desktop
npm ci
cargo tauri dev
```

需要安装 Rust 以及 [Tauri 的前置依赖](https://tauri.app/start/prerequisites/)。安装包由 GitHub 上的
[installer.yml](.github/workflows/installer.yml) 工作流构建。

## 目录结构

| 目录 | 内容 |
|---|---|
| [`desktop/`](desktop) | Lenzo Desktop：界面在 `src/`，Rust 后端在 `src-tauri/` |
| [`harness/`](harness) | 终端版 Lenzo：不含界面的核心（`src/core/`）、Ink 界面（`src/tui/`）和 `lenzo web`（`src/web/`） |
| [`web/`](web) | lenzo.fun 上的网站（`src/site/`）和网页应用 |
| [`src/`](src)、[`api/`](api) | 升级智能体和云端后端，见 [docs/upgrade-agent.md](docs/upgrade-agent.md) |
| [`test/`](test) | 后端、权限和桌面逻辑的测试 |
| [`docs/`](docs) | 构建自己的智能体的指南、计划和托管说明 |

三个级别的规则集中在一个地方：[`desktop/src/permissions.ts`](desktop/src/permissions.ts)。
桌面应用和终端使用同一个文件。

## 参与贡献

```bash
npm ci
npm run typecheck
npm test
```

终端部分：`cd harness && npm ci && npm test`，试用请运行 `npm run dev`。测试使用模拟智能体，
从不使用真实账号。GitHub 会用 [pruefung.yml](.github/workflows/pruefung.yml) 检查每个拉取请求。

请不要把安全漏洞作为 Issue 公开提交，而是按照 [SECURITY.md](SECURITY.md) 中的说明报告。

## 许可证

[Apache License 2.0](LICENSE)。你可以使用、修改和分发 Lenzo，也可以用于商业用途。请保留许可证文本和
[NOTICE](NOTICE) 中的声明，并注明你修改了哪些内容。
