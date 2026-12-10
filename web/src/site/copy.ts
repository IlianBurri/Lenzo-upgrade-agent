// Texte der Startseite von Lenzo: Englisch unter /, Deutsch unter /de, Chinesisch (vereinfacht) unter /zh.
// Aufbau schlicht wie bei DeepSeek Harness: Leiste, Titel mit App-Fenster, vier Karten, Loslegen, Open Source.
// Die App-Ausschnitte sind gebaut, nicht fotografiert (AppMock.tsx): ihre Texte stehen hier unter «ui», damit jede
// Sprache ohne neue Screenshots auskommt.
// Regeln: nichts erfinden (keine Kundenlogos, Zitate, Zahlen, Preise, keine Aussagen über andere Produkte), nur zeigen,
// was es in der App gibt. Überschriften, Knöpfe und Labels ohne Schlusspunkt.

export type Lang = "en" | "de" | "zh";
export const LANGS: { id: Lang; label: string; href: string }[] = [
  { id: "en", label: "English", href: "/" },
  { id: "de", label: "Deutsch", href: "/de" },
  { id: "zh", label: "中文", href: "/zh" },
];

export type MockKind = "handover" | "approval" | "copy" | "inbox";
export interface Feature { title: string; text: string; ui: MockKind }

const en = {
  meta: {
    title: "Lenzo: Your agents work. You decide",
    description: "Lenzo is a free, open-source desktop app for a team of coding agents. Each one works in its own copy of your project and stops for your OK before anything you can't take back.",
  },
  nav: { skip: "Skip to content", download: "Download", home: "Lenzo, home", theme: "Switch light and dark", lang: "Language" },
  hero: {
    badge: "Open source",
    title: "Your agents work. You decide",
    lead: "A team of coding agents on your machine. They split up the work, and nothing reaches your code until you take it over.",
    download: "Download",
    github: "GitHub",
    note: "Free, no account. Works with your Claude Code or Codex subscription.",
    alt: "Example of the Lenzo app: projects with their agents on the left, the chat with Mila in the middle, and a card with three changed files.",
  },
  features: {
    title: "A team that asks before it acts",
    items: [
      { title: "A manager who hands out the work", text: "Agents with their own name, role, rights and model. Your manager splits a job and collects the results.", ui: "handover" },
      { title: "Important steps always ask", text: "Reading is free, changes follow your rules, and git push, rm -rf or sudo wait for your OK.", ui: "approval" },
      { title: "Every agent in its own copy", text: "Agents never overwrite each other. You see every changed line and take it over, or throw it away.", ui: "copy" },
      { title: "One place for every question", text: "Questions and approvals from all projects land on one page. Answer them there, or from your phone.", ui: "inbox" },
    ] as Feature[],
  },
  ui: {
    newSession: "New session", skills: "Skills", automations: "Automations", projects: "Projects", you: "You",
    general: "General", manager: "Manager", needsYou: "needs you", working: "working",
    status: "Ready · shop",
    task: "Add a rate limit to src/api/checkout.ts: 20 requests per minute and IP, with Retry-After in the header.",
    taskFrom: "Task from Noah",
    reply: "The limit is in: 20 requests per minute and IP, after that the API answers with 429 and Retry-After. The existing tests pass.",
    worked: "Worked 50 s · 3 steps",
    changed: "3 files changed", notYet: "not in the project yet", takeOver: "Take over", takenOver: "taken over into your branch", discard: "Discard", isNew: "new",
    composer: "Write Mila a task or a question",
    handoverAsk: "Mila builds the limit, then Tom writes the tests. I'll hand out the tasks.",
    sent: "Task for Mila sent", sent2: "Task for Tom sent", waits: "Task for Tom waits for your OK", approve: "Approve",
    approvalTitle: "Noah wants to run an important command", allow: "Allow", deny: "Deny", always: "Always asks", allowed: "Allowed by you",
    inboxTitle: "Needs you",
    q1: "Should the limit apply to signed-in customers too?", q2: "May I update the lock file for the new test library?",
    answer: "Your answer", reply1: "Yes, for everyone.", send: "Send",
  },
  start: {
    title: "Get started",
    desktop: { title: "Desktop app", text: "Windows and Linux. The app speaks German for now.", button: "Download" },
    terminal: { title: "In your terminal", text: "The same agents and rules as a command line tool, or in your browser with lenzo web. Linux and macOS, needs Node 20." },
    copy: "Copy command", copied: "Copied", script: "Read the script",
  },
  open: {
    title: "Free and open source",
    text: "Lenzo is licensed under Apache 2.0. No account, no data collected. Read the code, change it, make it yours.",
    github: "View on GitHub",
  },
  footer: { privacy: "Privacy", imprint: "Imprint", rights: "© 2026 Lenzo" },
};

type Copy = typeof en;

const de: Copy = {
  meta: {
    title: "Lenzo: Deine Agenten arbeiten. Du entscheidest",
    description: "Lenzo ist eine kostenlose Open-Source-Desktop-App für ein Team aus Coding-Agenten. Jeder arbeitet in seiner eigenen Kopie deines Projekts und wartet auf dein OK, bevor etwas passiert, das sich nicht zurücknehmen lässt.",
  },
  nav: { skip: "Zum Inhalt springen", download: "Herunterladen", home: "Lenzo, Startseite", theme: "Hell und dunkel wechseln", lang: "Sprache" },
  hero: {
    badge: "Open Source",
    title: "Deine Agenten arbeiten. Du entscheidest",
    lead: "Ein Team aus Coding-Agenten auf deinem Rechner. Sie teilen sich die Arbeit, und in deinen Code kommt nichts, bevor du es übernimmst.",
    download: "Herunterladen",
    github: "GitHub",
    note: "Kostenlos, ohne Konto. Läuft mit deinem Abo von Claude Code oder Codex.",
    alt: "Beispiel der Lenzo-App: links die Projekte mit ihren Agenten, in der Mitte der Chat mit Mila und eine Karte mit drei geänderten Dateien.",
  },
  features: {
    title: "Ein Team, das fragt, bevor es handelt",
    items: [
      { title: "Ein Manager verteilt die Arbeit", text: "Agenten mit eigenem Namen, Rolle, Rechten und Modell. Dein Manager teilt einen Auftrag auf und sammelt die Ergebnisse.", ui: "handover" },
      { title: "Wichtiges fragt immer", text: "Lesen ist frei, Ändern folgt deinen Regeln, und git push, rm -rf oder sudo warten auf dein OK.", ui: "approval" },
      { title: "Jeder Agent in eigener Kopie", text: "Agenten überschreiben sich nie. Du siehst jede geänderte Zeile und übernimmst sie oder verwirfst sie.", ui: "copy" },
      { title: "Alle Fragen an einem Ort", text: "Fragen und Freigaben aus allen Projekten landen auf einer Seite. Du beantwortest sie dort oder vom Handy aus.", ui: "inbox" },
    ],
  },
  ui: {
    newSession: "Neue Sitzung", skills: "Skills", automations: "Automationen", projects: "Projekte", you: "Du",
    general: "Allgemein", manager: "Manager", needsYou: "braucht dich", working: "arbeitet",
    status: "Bereit · shop",
    task: "Bau in src/api/checkout.ts ein Rate Limit ein: 20 Anfragen pro Minute und IP, mit Retry-After im Header.",
    taskFrom: "Auftrag von Noah",
    reply: "Das Limit ist drin: 20 Anfragen pro Minute und IP, danach antwortet die API mit 429 und Retry-After. Die vorhandenen Tests laufen durch.",
    worked: "Gearbeitet 50 s · 3 Schritte",
    changed: "3 Dateien geändert", notYet: "noch nicht im Projekt", takeOver: "Übernehmen", takenOver: "in deinen Branch übernommen", discard: "Verwerfen", isNew: "neu",
    composer: "Schreib Mila einen Auftrag oder eine Frage",
    handoverAsk: "Mila baut das Limit ein, danach schreibt Tom die Tests. Ich verteile die Aufträge.",
    sent: "Auftrag an Mila verschickt", sent2: "Auftrag an Tom verschickt", waits: "Auftrag an Tom wartet auf dein OK", approve: "Freigeben",
    approvalTitle: "Noah will einen wichtigen Befehl ausführen", allow: "Erlauben", deny: "Ablehnen", always: "Fragt immer", allowed: "Von dir erlaubt",
    inboxTitle: "Braucht dich",
    q1: "Soll das Limit auch für angemeldete Kunden gelten?", q2: "Darf ich die Lock-Datei für die neue Test-Bibliothek aktualisieren?",
    answer: "Deine Antwort", reply1: "Ja, für alle.", send: "Senden",
  },
  start: {
    title: "Loslegen",
    desktop: { title: "Desktop-App", text: "Windows und Linux. Die App spricht im Moment Deutsch.", button: "Herunterladen" },
    terminal: { title: "Im Terminal", text: "Dieselben Agenten und Regeln als Programm für die Kommandozeile, oder im Browser mit lenzo web. Linux und macOS, braucht Node 20." },
    copy: "Befehl kopieren", copied: "Kopiert", script: "Skript ansehen",
  },
  open: {
    title: "Kostenlos und Open Source",
    text: "Lenzo steht unter der Apache-2.0-Lizenz. Kein Konto, keine gesammelten Daten. Lies den Code, ändere ihn, mach ihn zu deinem.",
    github: "Auf GitHub ansehen",
  },
  footer: { privacy: "Datenschutz", imprint: "Impressum", rights: "© 2026 Lenzo" },
};

const zh: Copy = {
  meta: {
    title: "Lenzo：智能体干活，你来决定",
    description: "Lenzo 是一款免费开源的桌面应用，为你提供一支编程智能体团队。每个智能体都在项目的独立副本中工作，在执行任何无法撤销的操作之前都会等待你的确认。",
  },
  nav: { skip: "跳到正文", download: "下载", home: "Lenzo 首页", theme: "切换浅色和深色", lang: "语言" },
  hero: {
    badge: "开源",
    title: "智能体干活，你来决定",
    lead: "一支运行在你电脑上的编程智能体团队。它们分工协作，在你确认采纳之前，任何改动都不会进入你的代码。",
    download: "下载",
    github: "GitHub",
    note: "免费，无需账号。使用你自己的 Claude Code 或 Codex 订阅。",
    alt: "Lenzo 应用示例：左侧是项目及其智能体，中间是与 Mila 的对话，以及一张列出三个已修改文件的卡片。",
  },
  features: {
    title: "先问再做的团队",
    items: [
      { title: "由经理分配工作", text: "每个智能体都有自己的名字、角色、权限和模型。经理负责拆分任务并汇总结果。", ui: "handover" },
      { title: "重要操作必须确认", text: "读取不受限制，修改遵循你的规则，git push、rm -rf 或 sudo 必须等你同意。", ui: "approval" },
      { title: "每个智能体都有独立副本", text: "智能体之间互不覆盖。你可以查看每一行改动，然后采纳或丢弃。", ui: "copy" },
      { title: "所有问题集中一处", text: "所有项目的问题和审批都汇集在一个页面。你可以在那里回答，也可以用手机回答。", ui: "inbox" },
    ],
  },
  ui: {
    newSession: "新会话", skills: "技能", automations: "自动化", projects: "项目", you: "你",
    general: "通用", manager: "经理", needsYou: "需要你", working: "工作中",
    status: "就绪 · shop",
    task: "在 src/api/checkout.ts 中加入限流：每个 IP 每分钟 20 次请求，并在响应头中返回 Retry-After。",
    taskFrom: "来自 Noah 的任务",
    reply: "限流已加入：每个 IP 每分钟 20 次请求，超出后 API 返回 429 和 Retry-After。现有测试全部通过。",
    worked: "用时 50 秒 · 3 个步骤",
    changed: "3 个文件已修改", notYet: "尚未进入项目", takeOver: "采纳", takenOver: "已合并到你的分支", discard: "丢弃", isNew: "新",
    composer: "给 Mila 写一个任务或问题",
    handoverAsk: "Mila 先加入限流，然后 Tom 编写测试。我来分配任务。",
    sent: "已发送给 Mila 的任务", sent2: "已发送给 Tom 的任务", waits: "给 Tom 的任务等待你确认", approve: "批准",
    approvalTitle: "Noah 想执行一条重要命令", allow: "允许", deny: "拒绝", always: "总是询问", allowed: "已由你允许",
    inboxTitle: "需要你处理",
    q1: "限流是否也适用于已登录的客户？", q2: "我可以为新的测试库更新锁文件吗？",
    answer: "你的回答", reply1: "是的，对所有人。", send: "发送",
  },
  start: {
    title: "开始使用",
    desktop: { title: "桌面应用", text: "支持 Windows 和 Linux。应用界面目前为德语。", button: "下载" },
    terminal: { title: "在终端中使用", text: "同样的智能体和规则，以命令行工具的形式提供，也可以用 lenzo web 在浏览器中使用。支持 Linux 和 macOS，需要 Node 20。" },
    copy: "复制命令", copied: "已复制", script: "查看脚本",
  },
  open: {
    title: "免费且开源",
    text: "Lenzo 采用 Apache 2.0 许可证。无需账号，不收集任何数据。阅读代码、修改它，让它为你所用。",
    github: "在 GitHub 上查看",
  },
  footer: { privacy: "隐私", imprint: "法律信息", rights: "© 2026 Lenzo" },
};

export const COPY: Record<Lang, Copy> = { en, de, zh };
export type { Copy };
