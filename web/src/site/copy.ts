// Texte der Startseite von Lenzo: Englisch unter /, Deutsch unter /de, Chinesisch (vereinfacht) unter /zh.
// Aufbau schlicht wie bei DeepSeek Harness: Leiste, Titel mit App-Fenster, vier Karten, Handy mit vier Karten, Loslegen, Open Source.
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

interface Faq { q: string; a: string }

export type MockKind = "handover" | "approval" | "copy" | "inbox" | "phone" | "plan" | "steps" | "test" | "business";
export interface Feature { title: string; text: string; ui: MockKind }

const en = {
  meta: {
    title: "Lenzo: Open-source harness for AI coding agents",
    description: "Free, open-source harness for AI coding agents. Run a team with Claude Code or Codex, each in its own git copy, and approve every risky step yourself.",
    keywords: "AI coding agents, agentic coding, agent harness, multi-agent, Claude Code, Codex, open source, git worktree, human in the loop, local AI agents, coding agent team",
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
  more: {
    title: "One message. Every step in view",
    phone: { title: "Keep building from your phone", text: "Your agents work on your laptop, you write to them from wherever you are. Answer questions, approve plans, look at the result and take it over.", note: "Runs in the browser, with no app from a store. Phone and laptop encrypt everything between them. You need your own https address for it.", ui: "phone" } as Feature & { note: string },
    items: [
      { title: "One field for every task", text: "Write what you want. Lenzo picks the right agent or splits the work into a plan. A plan starts only when you say so.", ui: "plan" },
      { title: "Follow every step", text: "Files read, lines changed, commands run and who allowed them. Open any step to see the details.", ui: "steps" },
      { title: "Tested before you take it over", text: "Try the app from the agent’s copy yourself, or let another agent click through it. Every step comes with a picture.", ui: "test" },
      { title: "From the idea to the business plan", text: "An agent asks, you answer, the plan fills in. Open assumptions go on the board, the finished plan is saved as a PDF.", ui: "business" },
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
    handoverAsk: "Mila builds the limit, then Tom writes the tests. I’ll hand out the tasks.",
    sent: "Task for Mila sent", sent2: "Task for Tom sent", waits: "Task for Tom waits for your OK", approve: "Approve",
    approvalTitle: "Noah wants to run an important command", allow: "Allow", deny: "Deny", always: "Always asks", allowed: "Allowed by you",
    inboxTitle: "Needs you",
    done: "done", question: "Question", branch: "main", search: "Search", searchKey: "Ctrl K", learn: "Learn", statusDone: "Done",
    q1: "Should the limit apply to signed-in customers too?", q2: "May I update the lock file for the new test library?",
    answer: "Your answer", reply1: "Yes, for everyone.", send: "Send",
    pAsk: "Mila asks", pQ: "Where should the orders go?", pA1: "By email", pA2: "Into a database", pBusy: "Working now", pTest: "Running the tests", pField: "What should Lenzo do?", pOn: "Laptop connected", pSent: "Mila keeps going",
    planAsk: "Build a booking page", planHead: "These are three tasks", plan1: "Save bookings", plan2: "Build the form", plan3: "Test everything once", planNow: "starts right away", planAfter: "after task {n}", planGo: "Get started", planRuns: "The plan is running",
    s1: "Looked at the project", s1n: "4 files", s2: "checkout.ts changed", s3: "Ran a command", s3n: "allowed by you", s3out: "12 tests passed",
    t1: "Fill in the form", t2: "Send without a name", t2n: "The page stays blank", t3: "Open it on a small screen", tOk: "Works", tBad: "Error", tFix: "Have Mila fix it", tWho: "Tom is testing the app",
    bTitle: "Business plan", bCount: "{n} of 10 points", b1: "Problem", b2: "Customers", b3: "Price", bOk: "confirmed", bBoard: "assumption, on the board", bTested: "tested and confirmed", bPdf: "Save as PDF",
  },
  dl: {
    forOs: "Download for {os}", pick: "Choose another system", busy: "One moment …", all: "All downloads", preview: "preview", started: "Download started",
    os: { windows: "Windows", mac: "macOS", linux: "Linux" },
    soon: "The new desktop version is being prepared. The terminal version works today.",
    noFile: "There is no file for {os} yet. Choose another system or see all downloads.",
    mobile: "The desktop app is for computers. Open this page there, or choose a system.",
  },
  about: {
    title: "What is Lenzo?",
    text: [
      "Lenzo is an open-source agent harness for agentic coding: a desktop app and a command line tool that run a team of AI coding agents on your own machine. It works with your Claude Code or Codex subscription, so there is no extra account and Lenzo collects no data.",
      "Every agent has a name, a role, its own rights and its own model, and works in its own git copy of your project. A manager agent splits a job and hands out the tasks. Nothing reaches your code until you take it over, and important steps such as git push, rm -rf or sudo always wait for your OK.",
    ],
  },
  faq: {
    title: "Questions and answers",
    items: [
      { q: "What is an agent harness?", a: "An agent harness is the layer around an AI model that manages its tools, permissions, memory and checks. Lenzo is a harness for AI coding agents: it decides what each agent may do, shows you every change and asks before anything risky." },
      { q: "Which AI coding agents does Lenzo work with?", a: "Lenzo runs Claude Code and Codex with your own subscription. Lenzo is not a model and does not sell one: you bring the agent, Lenzo organizes the team around it." },
      { q: "Is Lenzo free?", a: "Yes. Lenzo is free and open source under the Apache 2.0 license, with no account and no paid plan. You only pay for your own Claude Code or Codex subscription." },
      { q: "How does Lenzo keep agents from breaking my code?", a: "Each agent works in its own git copy of your project, so agents never overwrite each other or your files. You see every changed line and take it over or throw it away. The desktop app can also run your project’s tests before you take changes over." },
      { q: "Can I use Lenzo from my phone?", a: "Yes. A page in your phone’s browser connects to Lenzo on your computer, which has to be on with Lenzo open. A small relay server connects the two and cannot read the messages. There is no public relay yet: you run it yourself, and it needs an https address. Telegram, Discord and Slack work as well." },
      { q: "Does Lenzo send my code or data anywhere?", a: "No. Lenzo runs on your machine, has no account and collects no data. Your agents talk to their provider the same way Claude Code or Codex would on their own. If you connect your phone, that content is encrypted between your two devices. Lenzo also hides API keys and passwords in what it shows, saves and passes between agents." },
      { q: "Which systems does Lenzo run on?", a: "The desktop app is built for Windows and Linux. The terminal version runs on Linux and macOS with Node 20 and installs with one command. With lenzo web it also opens in your browser, on your computer only." },
      { q: "How is Lenzo different from using Claude Code or Codex directly?", a: "Lenzo adds what a single agent session lacks: a team with roles and a manager, one copy of the project per agent, three approval levels, one inbox for all questions, plus skills and memory that carry over between sessions." },
    ] as Faq[],
  },
  start: {
    title: "Get started",
    desktop: { title: "Desktop app", text: "Windows and Linux. In English, German and Chinese.", button: "Download" },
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
    title: "Lenzo: Open-Source-Harness für KI-Coding-Agenten",
    description: "Kostenloser Open-Source-Harness für KI-Coding-Agenten. Ein Team mit Claude Code oder Codex, jeder Agent in seiner eigenen Git-Kopie, und du gibst jeden riskanten Schritt selbst frei.",
    keywords: "KI-Coding-Agenten, agentisches Programmieren, Agent Harness, Multi-Agenten, Claude Code, Codex, Open Source, Git Worktree, Human in the Loop, lokale KI-Agenten, Coding-Agent-Team",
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
  more: {
    title: "Ein Auftrag. Jeder Schritt sichtbar",
    phone: { title: "Bau vom Handy aus weiter", text: "Deine Agenten arbeiten auf dem Laptop, du schreibst ihnen von überall. Beantworte Fragen, gib Pläne frei, sieh dir das Ergebnis an und übernimm es.", note: "Läuft im Browser, ohne App aus dem Store. Handy und Laptop verschlüsseln alles untereinander. Du brauchst dafür eine eigene https-Adresse.", ui: "phone" },
    items: [
      { title: "Ein Feld für jeden Auftrag", text: "Schreib, was du willst. Lenzo wählt den passenden Agenten oder macht einen Plan daraus. Ein Plan startet erst, wenn du es sagst.", ui: "plan" },
      { title: "Jeden Schritt mitverfolgen", text: "Gelesene Dateien, geänderte Zeilen, Befehle und wer sie erlaubt hat. Öffne einen Schritt, und du siehst die Details.", ui: "steps" },
      { title: "Getestet, bevor du übernimmst", text: "Probier die App aus der Kopie des Agenten selbst aus, oder lass einen anderen Agenten durchklicken. Zu jedem Schritt gibt es ein Bild.", ui: "test" },
      { title: "Von der Idee zum Businessplan", text: "Ein Agent fragt, du antwortest, der Plan füllt sich. Offene Annahmen kommen aufs Board, den fertigen Plan speicherst du als PDF.", ui: "business" },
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
    done: "fertig", question: "Frage", branch: "main", search: "Suchen", searchKey: "Strg K", learn: "Lernen", statusDone: "Fertig",
    q1: "Soll das Limit auch für angemeldete Kunden gelten?", q2: "Darf ich die Lock-Datei für die neue Test-Bibliothek aktualisieren?",
    answer: "Deine Antwort", reply1: "Ja, für alle.", send: "Senden",
    pAsk: "Mila fragt", pQ: "Wohin sollen die Bestellungen gehen?", pA1: "Per E-Mail", pA2: "In eine Datenbank", pBusy: "Arbeitet gerade", pTest: "Tests laufen", pField: "Was soll Lenzo machen?", pOn: "Laptop verbunden", pSent: "Mila macht weiter",
    planAsk: "Bau eine Seite für Reservationen", planHead: "Das sind drei Aufgaben", plan1: "Reservationen speichern", plan2: "Formular bauen", plan3: "Alles einmal testen", planNow: "beginnt sofort", planAfter: "nach Aufgabe {n}", planGo: "Loslegen", planRuns: "Der Plan läuft",
    s1: "Projekt angeschaut", s1n: "4 Dateien", s2: "checkout.ts geändert", s3: "Befehl ausgeführt", s3n: "von dir erlaubt", s3out: "12 Tests bestanden",
    t1: "Formular ausfüllen", t2: "Ohne Namen abschicken", t2n: "Die Seite bleibt leer", t3: "Auf kleinem Bildschirm öffnen", tOk: "Klappt", tBad: "Fehler", tFix: "Mila beheben lassen", tWho: "Tom testet die App",
    bTitle: "Businessplan", bCount: "{n} von 10 Punkten", b1: "Problem", b2: "Kunden", b3: "Preis", bOk: "belegt", bBoard: "Annahme, auf dem Board", bTested: "getestet und bestätigt", bPdf: "Als PDF speichern",
  },
  dl: {
    forOs: "Herunterladen für {os}", pick: "Anderes System wählen", busy: "Einen Moment …", all: "Alle Downloads", preview: "Vorschau", started: "Download gestartet",
    os: { windows: "Windows", mac: "macOS", linux: "Linux" },
    soon: "Die neue Desktop-Version wird gerade vorbereitet. Die Terminal-Version läuft schon heute.",
    noFile: "Für {os} gibt es noch keine Datei. Wähle ein anderes System oder sieh dir alle Downloads an.",
    mobile: "Die Desktop-App ist für Computer. Öffne die Seite dort oder wähle ein System.",
  },
  about: {
    title: "Was ist Lenzo?",
    text: [
      "Lenzo ist ein Open-Source-Agent-Harness für agentisches Programmieren: eine Desktop-App und ein Kommandozeilen-Programm, die ein Team aus KI-Coding-Agenten auf deinem eigenen Rechner arbeiten lassen. Es nutzt dein Abo von Claude Code oder Codex, also gibt es kein zusätzliches Konto, und Lenzo sammelt keine Daten.",
      "Jeder Agent hat einen Namen, eine Rolle, eigene Rechte und ein eigenes Modell und arbeitet in seiner eigenen Git-Kopie deines Projekts. Ein Manager-Agent teilt einen Auftrag auf und verteilt die Aufgaben. Nichts erreicht deinen Code, bevor du es übernimmst, und wichtige Schritte wie git push, rm -rf oder sudo warten immer auf dein OK.",
    ],
  },
  faq: {
    title: "Fragen und Antworten",
    items: [
      { q: "Was ist ein Agent-Harness?", a: "Ein Agent-Harness ist die Schicht um ein KI-Modell, die Werkzeuge, Rechte, Gedächtnis und Prüfungen verwaltet. Lenzo ist ein Harness für KI-Coding-Agenten: Es entscheidet, was jeder Agent darf, zeigt dir jede Änderung und fragt, bevor etwas Riskantes passiert." },
      { q: "Mit welchen KI-Coding-Agenten funktioniert Lenzo?", a: "Lenzo startet Claude Code und Codex mit deinem eigenen Abo. Lenzo ist kein Modell und verkauft auch keines: Du bringst den Agenten mit, Lenzo organisiert das Team drumherum." },
      { q: "Ist Lenzo kostenlos?", a: "Ja. Lenzo ist kostenlos und Open Source unter der Apache-2.0-Lizenz, ohne Konto und ohne Bezahlplan. Du zahlst nur dein eigenes Abo für Claude Code oder Codex." },
      { q: "Wie verhindert Lenzo, dass Agenten meinen Code kaputt machen?", a: "Jeder Agent arbeitet in seiner eigenen Git-Kopie deines Projekts, also überschreiben sich Agenten nie gegenseitig und nicht deine Dateien. Du siehst jede geänderte Zeile und übernimmst sie oder verwirfst sie. Die Desktop-App kann außerdem die Tests deines Projekts laufen lassen, bevor du Änderungen übernimmst." },
      { q: "Kann ich Lenzo vom Handy aus benutzen?", a: "Ja. Eine Seite im Browser deines Handys verbindet sich mit Lenzo auf deinem Computer. Er muss an sein und Lenzo offen. Dazwischen steht ein kleiner Vermittler-Server, der die Nachrichten nicht lesen kann. Einen öffentlichen Vermittler gibt es noch nicht: Du betreibst ihn selbst, und er braucht eine https-Adresse. Telegram, Discord und Slack gehen auch." },
      { q: "Schickt Lenzo meinen Code oder meine Daten irgendwohin?", a: "Nein. Lenzo läuft auf deinem Rechner, hat kein Konto und sammelt keine Daten. Deine Agenten sprechen mit ihrem Anbieter so, wie Claude Code oder Codex es allein auch täten. Verbindest du dein Handy, sind die Inhalte zwischen deinen beiden Geräten verschlüsselt. Lenzo verbirgt außerdem API-Schlüssel und Passwörter in dem, was es anzeigt, speichert und zwischen Agenten weitergibt." },
      { q: "Auf welchen Systemen läuft Lenzo?", a: "Die Desktop-App gibt es für Windows und Linux. Die Terminal-Version läuft auf Linux und macOS mit Node 20 und wird mit einem Befehl installiert. Mit lenzo web öffnet sie sich auch im Browser, nur auf deinem Rechner." },
      { q: "Was ist der Unterschied zu Claude Code oder Codex pur?", a: "Lenzo ergänzt, was eine einzelne Agenten-Sitzung nicht hat: ein Team mit Rollen und einem Manager, eine Kopie des Projekts pro Agent, drei Freigabe-Stufen, einen Eingang für alle Fragen sowie Skills und Gedächtnis, die zwischen Sitzungen bleiben." },
    ],
  },
  start: {
    title: "Loslegen",
    desktop: { title: "Desktop-App", text: "Windows und Linux. Auf Deutsch, Englisch und Chinesisch.", button: "Herunterladen" },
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
    title: "Lenzo：面向 AI 编程智能体的开源 Harness",
    description: "免费开源的 AI 编程智能体 Harness。用 Claude Code 或 Codex 组建团队，每个智能体在自己的 Git 副本中工作，每个有风险的步骤都由你批准。",
    keywords: "AI 编程智能体, 智能体编程, Agent Harness, 多智能体, Claude Code, Codex, 开源, Git worktree, 人在回路, 本地 AI 智能体, 编程智能体团队",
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
  more: {
    title: "一条消息，每一步都看得见",
    phone: { title: "用手机继续开发", text: "智能体在你的笔记本电脑上工作，你在任何地方都能给它们写消息。回答问题、批准计划、查看结果并采纳。", note: "在浏览器中运行，无需从应用商店安装。手机与电脑之间的内容全部加密。你需要准备自己的 https 地址。", ui: "phone" },
    items: [
      { title: "一个输入框，处理所有任务", text: "写下你想要的。Lenzo 会选择合适的智能体，或把工作拆成计划。计划在你确认之后才会开始。", ui: "plan" },
      { title: "跟踪每一个步骤", text: "读取的文件、修改的代码行、执行的命令，以及是谁允许的。打开任意步骤即可查看详情。", ui: "steps" },
      { title: "采纳之前先测试", text: "你可以从智能体的副本中亲自试用应用，也可以让另一个智能体逐步操作。每一步都附有截图。", ui: "test" },
      { title: "从想法到商业计划", text: "智能体提问，你来回答，计划逐步填好。未验证的假设会放到看板上，完成的计划可保存为 PDF。", ui: "business" },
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
    done: "完成", question: "问题", branch: "main", search: "搜索", searchKey: "Ctrl K", learn: "学习", statusDone: "完成",
    q1: "限流是否也适用于已登录的客户？", q2: "我可以为新的测试库更新锁文件吗？",
    answer: "你的回答", reply1: "是的，对所有人。", send: "发送",
    pAsk: "Mila 提问", pQ: "订单应该发送到哪里？", pA1: "发送电子邮件", pA2: "存入数据库", pBusy: "正在工作", pTest: "正在运行测试", pField: "让 Lenzo 做什么？", pOn: "电脑已连接", pSent: "Mila 继续工作",
    planAsk: "做一个预订页面", planHead: "这是三项任务", plan1: "保存预订", plan2: "制作表单", plan3: "完整测试一遍", planNow: "立即开始", planAfter: "在任务 {n} 之后", planGo: "开始", planRuns: "计划正在执行",
    s1: "已查看项目", s1n: "4 个文件", s2: "已修改 checkout.ts", s3: "已执行命令", s3n: "已由你允许", s3out: "12 个测试通过",
    t1: "填写表单", t2: "不填姓名直接提交", t2n: "页面一片空白", t3: "在小屏幕上打开", tOk: "正常", tBad: "错误", tFix: "让 Mila 修复", tWho: "Tom 正在测试应用",
    bTitle: "商业计划", bCount: "10 项中已完成 {n} 项", b1: "问题", b2: "客户", b3: "价格", bOk: "已证实", bBoard: "假设，已在看板上", bTested: "已测试并证实", bPdf: "保存为 PDF",
  },
  dl: {
    forOs: "下载 {os} 版", pick: "选择其他系统", busy: "请稍候 …", all: "所有下载", preview: "预览版", started: "已开始下载",
    os: { windows: "Windows", mac: "macOS", linux: "Linux" },
    soon: "新的桌面版本正在准备中。终端版本现在就可以使用。",
    noFile: "目前还没有 {os} 的安装文件。请选择其他系统，或查看所有下载。",
    mobile: "桌面应用适用于电脑。请在电脑上打开此页面，或选择一个系统。",
  },
  about: {
    title: "Lenzo 是什么？",
    text: [
      "Lenzo 是面向智能体编程（agentic coding）的开源 Agent Harness：一个桌面应用加一个命令行工具，让一支 AI 编程智能体团队在你自己的电脑上工作。它使用你自己的 Claude Code 或 Codex 订阅，因此不需要额外的账号，Lenzo 也不收集任何数据。",
      "每个智能体都有名字、角色、独立的权限和独立的模型，并在你项目的独立 Git 副本中工作。管理者智能体会拆分任务并分配下去。在你采纳之前，任何改动都不会进入你的代码；git push、rm -rf、sudo 这类重要操作始终等待你的确认。",
    ],
  },
  faq: {
    title: "常见问题",
    items: [
      { q: "什么是 Agent Harness？", a: "Agent Harness 是围绕 AI 模型的一层，负责管理工具、权限、记忆和检查。Lenzo 是面向 AI 编程智能体的 Harness：它决定每个智能体可以做什么，向你展示每一处改动，并在有风险的操作之前先询问你。" },
      { q: "Lenzo 支持哪些 AI 编程智能体？", a: "Lenzo 使用你自己的订阅来运行 Claude Code 和 Codex。Lenzo 本身不是模型，也不出售模型：智能体由你自带，Lenzo 负责组织它周围的团队。" },
      { q: "Lenzo 免费吗？", a: "免费。Lenzo 免费开源，采用 Apache 2.0 许可证，无需账号，也没有付费方案。你只需要为自己的 Claude Code 或 Codex 订阅付费。" },
      { q: "Lenzo 如何避免智能体搞坏我的代码？", a: "每个智能体都在你项目的独立 Git 副本中工作，所以智能体之间、以及对你的文件，都不会互相覆盖。你能看到每一行改动，并选择采纳或丢弃。桌面应用还可以在你采纳改动之前运行项目的测试。" },
      { q: "可以用手机使用 Lenzo 吗？", a: "可以。手机浏览器中的页面会连接到你电脑上的 Lenzo，电脑需要开机并打开 Lenzo。两者之间有一个小型中继服务器，它无法读取消息内容。目前还没有公共中继：你需要自己运行，并且需要一个 https 地址。也可以使用 Telegram、Discord 和 Slack。" },
      { q: "Lenzo 会把我的代码或数据发送到别处吗？", a: "不会。Lenzo 在你的电脑上运行，没有账号，也不收集数据。你的智能体与其服务商的通信方式，与单独使用 Claude Code 或 Codex 时相同。连接手机后，内容在你的两台设备之间加密传输。Lenzo 还会在它显示、保存以及在智能体之间传递的内容中隐藏 API 密钥和密码。" },
      { q: "Lenzo 可以在哪些系统上运行？", a: "桌面应用适用于 Windows 和 Linux。终端版本在 Linux 和 macOS 上运行，需要 Node 20，一条命令即可安装。使用 lenzo web，也可以在浏览器中打开，仅限你的电脑访问。" },
      { q: "与直接使用 Claude Code 或 Codex 有什么区别？", a: "Lenzo 补上了单个智能体会话所缺少的东西：带角色和管理者的团队、每个智能体各自的项目副本、三级审批、集中处理所有问题的收件箱，以及可在会话之间延续的技能和记忆。" },
    ],
  },
  start: {
    title: "开始使用",
    desktop: { title: "桌面应用", text: "支持 Windows 和 Linux。提供中文、英文和德文界面。", button: "下载" },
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
