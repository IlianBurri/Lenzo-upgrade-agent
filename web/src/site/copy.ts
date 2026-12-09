// Texte der Startseite von Lenzo, Englisch zuerst, Deutsch unter /de. Es geht nur um die Desktop-App, Lenzo IDE ist zurückgestellt.
// Regeln: nichts erfinden (keine Kundenlogos, Zitate, Zahlen, Preise, keine Aussagen über andere Produkte), nur nennen, was es
// in der App gibt. Überschriften, Knöpfe und Labels ohne Schlusspunkt.

export type Lang = "en" | "de";

const en = {
  meta: {
    title: "Lenzo: Your agents work. You decide",
    description: "Lenzo is a desktop app for a team of coding agents. Each one works in its own copy of your project, hands tasks to the others, and stops for your OK before anything you can't take back.",
  },
  nav: { skip: "Skip to content", world: "World", features: "How it decides", team: "Team", models: "Models", changelog: "Changelog", faq: "FAQ", signIn: "Sign in", waitlist: "Join the waitlist", menu: "Menu", home: "Lenzo, home", theme: "Switch light and dark", lang: "Deutsch", langHref: "/de" },
  hero: {
    title: "Your agents work. You decide",
    lead: "Lenzo is a desktop app for a team of coding agents. They split up the work across your projects, and nothing reaches your code until you take it over.",
    primary: "Join the waitlist",
    secondary: "See them at work",
    news: "New: every agent works in its own copy",
    alt: "Lenzo with the project shop open. On the left all projects with their agents, in the middle the chat: Mila has added a rate limit, and a card lists three changed files with the buttons Übernehmen (take over) and Verwerfen (discard). The code is open on the right.",
    caption: "The real interface of the Lenzo desktop app. The project and the task are a demo. The app speaks German for now.",
  },
  world: {
    title: "Watch them at work",
    lead: "Every open project is a small place, and every agent has a job in it. Who hands over a task walks over, who needs you waves. It runs on what your agents are really doing.",
    points: ["Village, office or space, switch any time", "Several projects become one map", "Click an agent to open its chat, answer questions right there"],
    alt: "3D scene from Lenzo: a small village with a town hall, forge, library and workshops. Agents as little figures work, walk and talk to each other.",
    caption: "This is the real scene from the app, with demo agents. Drag to turn it.",
    looks: "Look of the world",
    look: { dorf: "Village", buero: "Office", weltraum: "Space" },
    map: "All projects", back: "Back to shop",
    working: (n: number) => (n === 1 ? "1 at work" : `${n} at work`),
    task: (name: string) => `${name}, I have a task for you.`,
    result: (name: string) => `${name}, here is my result.`,
    ask: "Should the limit apply to signed-in customers too?", yes: "Yes", no: "No",
  },
  levels: {
    title: "Every step falls into one of three levels",
    items: [
      ["Level 1", "Reading is free", "Opening files, searching, looking at tests. The agent doesn't ask, it works.", ["Read src/api/checkout.ts", "Grep rateLimit"]],
      ["Level 2", "Changes follow your rules", "Writing files and harmless commands run the way you set them for this agent.", ["Edit src/api/checkout.ts", "Bash npm test"]],
      ["Level 3", "Important always asks", "git push, rm -rf, sudo. Never allowed for a whole session, not even by accident.", ["git push origin main"]],
    ] as [string, string, string, string[]][],
    alt: "Approval card in Lenzo: Noah wants to run an important command, git push origin main, with the buttons Erlauben (allow) and Ablehnen (deny).",
  },
  team: {
    title: "A manager who hands out the work",
    lead: "Set up agents with their own name, role, rights and model. Your manager splits a job, suggests who should do what, and collects the results. You approve each handover.",
    points: ["Start from a template like backend, tests or reviewer, then adjust it", "Rights per area: files, commands, web and apps, each off, ask or free", "Questions from all projects land on one page"],
    alt: "Chat with the manager Noah: the task for Mila has been sent, the task for Tom waits for approval.",
    inboxAlt: "The section Braucht dich (needs you) on the start page of Lenzo, with two open questions from the projects shop and app, each with a field for the answer.",
  },
  copies: {
    title: "Nothing lands in your code unseen",
    lead: "Agents on your team work in their own copy of the project, so they never overwrite each other. When one is done, you see every changed line and take it over, or throw it away.",
    points: ["Starts from your current state, including changes you haven't committed", "If your code has moved on, your project stays untouched and the agent adjusts its work", "What you take over is a normal change in your folder, you make the commit"],
    alt: "Card with three changed files. The diff of checkout.ts is open and shows the new rate limit, below it are the buttons Übernehmen (take over) and Verwerfen (discard).",
  },
  models: {
    title: "Bring your own model",
    lead: "Use the AI subscription you already pay for, your own API keys, or a model that runs on your machine. Every agent can have a different one.",
    pickerLabel: "Model providers in Lenzo",
    items: [
      { name: "Claude Code", detail: "Your Claude subscription" },
      { name: "Codex", detail: "Your ChatGPT subscription" },
      { name: "API keys", detail: "Anthropic, OpenAI, OpenRouter, Gemini" },
      { name: "Ollama", detail: "Local models on your machine" },
    ],
  },
  tools: {
    title: "Connect your favourite tools easily",
    lead: "Pick a tool, sign in once in the browser, done. Your agents can then read tickets, look up errors or check a design, as far as you allow it.",
    points: ["No copying of keys for most tools", "You decide per agent: off, ask or free", "Your own MCP servers work too"],
    label: "Tools you can connect in Lenzo", more: "more",
  },
  terminal: {
    title: "Lenzo in your terminal",
    lead: "The same buddies and the same three levels, as a command line tool. One line installs it, no admin rights needed. Works with your Claude Code or Codex subscription.",
    points: ["Dashboard, sessions side by side or one in focus", "Every buddy works in its own git worktree", "Skills and memory like in the app"],
    copy: "Copy command", copied: "Copied",
    note: "Linux and macOS, needs Node 20. Run it again to update.", script: "Read the script",
  },
  facts: {
    title: "What else is in it",
    items: [
      ["Picks up where you left off", "Chats, open questions and running sessions are still there after a restart."],
      ["Gets to know your project", "An agent reads the code once and writes an overview and a project memory for all the others."],
      ["Knowledge next to your code", "A wiki with links, tickets on a board and a roadmap, stored as Markdown files."],
      ["A budget per agent", "Set a daily limit. When it's reached, the agent waits until you release more."],
      ["Live team", "See your teammates' agents and changes live, end-to-end encrypted."],
      ["Browser control", "Agents use a real browser, and you can record routines to replay."],
      ["From your phone", "Send tasks and approve steps via Telegram, Discord or Slack."],
      ["Quiet until you write", "Opening a project starts nothing. An agent begins with your first message."],
    ] as [string, string][],
  },
  changelog: {
    title: "Changelog",
    items: [
      ["Dec 7, 2026", "One sidebar, the chat in the middle", "A start page shows what needs you. Plan, code and browser open next to the chat."],
      ["Dec 6, 2026", "Own copies for every agent", "Agents on the team no longer share a folder. You review their changes on a card and take them over."],
      ["Dec 6, 2026", "Chats that survive a restart", "Continue any earlier chat, with its session and open questions."],
      ["Dec 6, 2026", "The world of your agents", "A 3D view of all projects, as a village, an office or in space."],
      ["Dec 4, 2026", "Overview, inbox and a manager per project", "All projects at a glance, and one place for every question."],
      ["Nov 24, 2026", "Wiki, tickets, roadmap and contacts", "Your knowledge as Markdown, with agents that can read it and create tickets."],
    ] as [string, string, string][],
  },
  faq: {
    title: "Questions",
    items: [
      ["Which platforms?", "The desktop app is built for Windows and Linux. There is no macOS version yet."],
      ["Where does my code go?", "It stays on your machine. Only the model you choose sees what the agent sends it."],
      ["Do I need Git?", "For the agents' own copies, yes. Without Git, an agent works directly in your folder."],
      ["Which languages does the app speak?", "German for now. You can write to your agents in any language."],
      ["What does it cost?", "Pricing comes with the launch. The waitlist is free and needs no account."],
    ] as [string, string][],
  },
  waitlist: {
    title: "Get Lenzo early",
    lead: "We open Lenzo step by step. Join the list and we'll write to you when it's your turn.",
    email: "Email", name: "Name (optional)", idea: "What do you want to build? (optional)", ideaHint: "For example: a dashboard for our support team",
    send: "Join the waitlist", sending: "Joining …", done: "Thanks, you're on the waitlist. We'll email you when it's your turn.",
    privacy: "We only use your details to keep you posted.", privacyLink: "Privacy",
    error: "That didn't work. Please try again.",
  },
  footer: { tagline: "The agent team that asks before it acts", privacy: "Privacy", terms: "Terms", imprint: "Imprint", contact: "Contact", rights: "© 2026 Lenzo" },
};

type Copy = typeof en;

const de: Copy = {
  meta: {
    title: "Lenzo: Deine Agenten arbeiten. Du entscheidest",
    description: "Lenzo ist eine Desktop-App für ein Team aus Coding-Agenten. Jeder arbeitet in seiner eigenen Kopie deines Projekts, gibt Aufträge weiter und wartet auf dein OK, bevor er etwas tut, das sich nicht rückgängig machen lässt.",
  },
  nav: { skip: "Zum Inhalt springen", world: "Welt", features: "Wie es entscheidet", team: "Team", models: "Modelle", changelog: "Neuigkeiten", faq: "Fragen", signIn: "Anmelden", waitlist: "Auf die Warteliste", menu: "Menü", home: "Lenzo, Startseite", theme: "Hell und dunkel wechseln", lang: "English", langHref: "/" },
  hero: {
    title: "Deine Agenten arbeiten. Du entscheidest",
    lead: "Lenzo ist eine Desktop-App für ein Team aus Coding-Agenten. Sie teilen sich die Arbeit in deinen Projekten auf, und in deinen Code kommt erst etwas, wenn du es übernimmst.",
    primary: "Auf die Warteliste",
    secondary: "Bei der Arbeit zusehen",
    news: "Neu: Jeder Agent arbeitet in seiner eigenen Kopie",
    alt: "Lenzo mit dem geöffneten Projekt shop. Links alle Projekte mit ihren Agenten, in der Mitte das Gespräch: Mila hat ein Rate-Limit eingebaut, eine Karte listet drei geänderte Dateien mit den Knöpfen Übernehmen und Verwerfen. Rechts ist der Code offen.",
    caption: "Die echte Oberfläche der Desktop-App. Projekt und Auftrag sind eine Demo.",
  },
  world: {
    title: "Sieh ihnen bei der Arbeit zu",
    lead: "Jedes offene Projekt ist ein kleiner Ort, und jeder Agent hat dort seinen Beruf. Wer einen Auftrag vergibt, läuft hinüber, wer dich braucht, winkt. Gezeigt wird, was deine Agenten wirklich tun.",
    points: ["Dorf, Büro oder Weltraum, jederzeit umschaltbar", "Mehrere Projekte werden zu einer Karte", "Ein Klick auf einen Agenten öffnet seinen Chat, Fragen beantwortest du gleich dort"],
    alt: "3D-Szene aus Lenzo: ein kleines Dorf mit Rathaus, Schmiede, Bibliothek und Werkstätten. Agenten arbeiten als kleine Figuren, laufen umher und reden miteinander.",
    caption: "Das ist die echte Szene aus der App, mit Beispiel-Agenten. Ziehen dreht sie.",
    looks: "Aussehen der Welt",
    look: { dorf: "Dorf", buero: "Büro", weltraum: "Weltraum" },
    map: "Alle Projekte", back: "Zurück zu shop",
    working: (n: number) => (n === 1 ? "1 arbeitet" : `${n} arbeiten`),
    task: (name: string) => `${name}, ich habe einen Auftrag für dich.`,
    result: (name: string) => `${name}, hier ist mein Ergebnis.`,
    ask: "Soll das Limit auch für angemeldete Kunden gelten?", yes: "Ja", no: "Nein",
  },
  levels: {
    title: "Jeder Schritt fällt in eine von drei Stufen",
    items: [
      ["Stufe 1", "Lesen ist frei", "Dateien öffnen, suchen, Tests ansehen. Der Agent fragt nicht, er arbeitet.", ["Read src/api/checkout.ts", "Grep rateLimit"]],
      ["Stufe 2", "Ändern nach deinen Regeln", "Dateien schreiben und harmlose Befehle laufen so, wie du es für diesen Agenten eingestellt hast.", ["Edit src/api/checkout.ts", "Bash npm test"]],
      ["Stufe 3", "Wichtiges fragt immer", "git push, rm -rf, sudo. Nie für eine ganze Sitzung erlaubt, auch nicht aus Versehen.", ["git push origin main"]],
    ],
    alt: "Freigabe-Karte in Lenzo: Noah möchte einen wichtigen Befehl ausführen, git push origin main, mit den Knöpfen Erlauben und Ablehnen.",
  },
  team: {
    title: "Ein Manager, der die Arbeit verteilt",
    lead: "Richte Agenten mit eigenem Namen, eigener Rolle, eigenen Rechten und eigenem Modell ein. Dein Manager teilt einen Auftrag auf, schlägt vor, wer was macht, und sammelt die Ergebnisse. Jede Übergabe bestätigst du.",
    points: ["Aus einer Vorlage wie Backend, Tests oder Reviewer starten und anpassen", "Rechte pro Bereich: Dateien, Befehle, Web und Apps, jeweils aus, fragen oder frei", "Fragen aus allen Projekten landen auf einer Seite"],
    alt: "Chat mit dem Manager Noah: Der Auftrag an Mila ist losgeschickt, der Auftrag an Tom wartet auf Bestätigung.",
    inboxAlt: "Abschnitt «Braucht dich» auf der Startseite von Lenzo mit zwei offenen Fragen aus den Projekten shop und app, jeweils mit einem Feld für die Antwort.",
  },
  copies: {
    title: "Nichts landet ungesehen in deinem Code",
    lead: "Agenten im Team arbeiten in ihrer eigenen Kopie des Projekts und überschreiben sich so nie gegenseitig. Ist einer fertig, siehst du jede geänderte Zeile und übernimmst sie oder verwirfst sie.",
    points: ["Startet von deinem aktuellen Stand, samt Änderungen, die du noch nicht committet hast", "Hat sich dein Code inzwischen geändert, bleibt dein Projekt unberührt und der Agent passt seine Arbeit an", "Was du übernimmst, ist eine normale Änderung in deinem Ordner, den Commit machst du"],
    alt: "Karte mit drei geänderten Dateien. Der Vergleich von checkout.ts ist offen und zeigt das neue Rate-Limit, darunter die Knöpfe Übernehmen und Verwerfen.",
  },
  models: {
    title: "Bring dein eigenes Modell mit",
    lead: "Nutze das KI-Abo, das du schon bezahlst, deine eigenen API-Schlüssel oder ein Modell, das auf deinem Rechner läuft. Jeder Agent kann ein anderes haben.",
    pickerLabel: "Modellanbieter in Lenzo",
    items: [
      { name: "Claude Code", detail: "Dein Claude-Abo" },
      { name: "Codex", detail: "Dein ChatGPT-Abo" },
      { name: "API-Schlüssel", detail: "Anthropic, OpenAI, OpenRouter, Gemini" },
      { name: "Ollama", detail: "Lokale Modelle auf deinem Rechner" },
    ],
  },
  tools: {
    title: "Verbinde deine Lieblings-Tools ganz einfach",
    lead: "Tool wählen, einmal im Browser anmelden, fertig. Danach können deine Agenten Tickets lesen, Fehler nachschlagen oder ein Design ansehen, so weit du es erlaubst.",
    points: ["Bei den meisten Tools ohne Schlüssel zu kopieren", "Du entscheidest pro Agent: aus, fragen oder frei", "Auch deine eigenen MCP-Server gehen"],
    label: "Tools, die du in Lenzo verbinden kannst", more: "weitere",
  },
  terminal: {
    title: "Lenzo im Terminal",
    lead: "Dieselben Buddies und dieselben drei Stufen, als Programm für die Kommandozeile. Eine Zeile installiert es, ohne Administratorrechte. Läuft mit deinem Abo von Claude Code oder Codex.",
    points: ["Dashboard, Sitzungen nebeneinander oder eine im Fokus", "Jeder Buddy arbeitet in eigenem Git-Worktree", "Skills und Gedächtnis wie in der App"],
    copy: "Befehl kopieren", copied: "Kopiert",
    note: "Linux und macOS, braucht Node 20. Nochmal ausführen aktualisiert.", script: "Skript ansehen",
  },
  facts: {
    title: "Was sonst noch drin ist",
    items: [
      ["Macht weiter, wo du warst", "Chats, offene Fragen und Sitzungen sind nach einem Neustart noch da."],
      ["Lernt dein Projekt kennen", "Ein Agent liest den Code einmal durch und schreibt eine Übersicht und ein Gedächtnis für alle anderen."],
      ["Wissen neben deinem Code", "Ein Wiki mit Verlinkungen, Tickets auf einem Board und eine Roadmap, gespeichert als Markdown-Dateien."],
      ["Ein Budget pro Agent", "Leg ein Tageslimit fest. Ist es erreicht, wartet der Agent, bis du mehr freigibst."],
      ["Live-Team", "Sieh die Agenten und Änderungen deines Teams live, Ende-zu-Ende verschlüsselt."],
      ["Browser-Steuerung", "Agenten bedienen einen echten Browser, und du zeichnest Routinen zum Abspielen auf."],
      ["Vom Handy aus", "Aufträge schicken und Schritte freigeben über Telegram, Discord oder Slack."],
      ["Still, bis du schreibst", "Ein Projekt zu öffnen startet nichts. Ein Agent beginnt mit deiner ersten Nachricht."],
    ],
  },
  changelog: {
    title: "Neuigkeiten",
    items: [
      ["7. Dez. 2026", "Eine Seitenleiste, das Gespräch in der Mitte", "Die Startseite zeigt, was dich braucht. Plan, Code und Browser öffnen sich neben dem Gespräch."],
      ["6. Dez. 2026", "Eigene Kopien für jeden Agenten", "Agenten im Team teilen sich keinen Ordner mehr. Ihre Änderungen prüfst du auf einer Karte und übernimmst sie."],
      ["6. Dez. 2026", "Chats überstehen den Neustart", "Jeden früheren Chat fortsetzen, samt Sitzung und offenen Fragen."],
      ["6. Dez. 2026", "Die Welt deiner Agenten", "Eine 3D-Ansicht aller Projekte, als Dorf, Büro oder im Weltraum."],
      ["4. Dez. 2026", "Übersicht, Posteingang und ein Manager pro Projekt", "Alle Projekte auf einen Blick und ein Ort für jede Frage."],
      ["24. Nov. 2026", "Wiki, Tickets, Roadmap und Kontakte", "Dein Wissen als Markdown, mit Agenten, die es lesen und Tickets anlegen."],
    ],
  },
  faq: {
    title: "Fragen",
    items: [
      ["Für welche Systeme?", "Die Desktop-App ist für Windows und Linux gebaut. Eine Version für macOS gibt es noch nicht."],
      ["Wohin geht mein Code?", "Er bleibt auf deinem Rechner. Nur das Modell, das du wählst, sieht, was der Agent ihm schickt."],
      ["Brauche ich Git?", "Für die eigenen Kopien der Agenten ja. Ohne Git arbeitet ein Agent direkt in deinem Ordner."],
      ["Welche Sprachen spricht die App?", "Im Moment Deutsch. Deinen Agenten kannst du in jeder Sprache schreiben."],
      ["Was kostet es?", "Die Preise kommen mit dem Start. Die Warteliste ist kostenlos und braucht kein Konto."],
    ],
  },
  waitlist: {
    title: "Lenzo früh bekommen",
    lead: "Wir öffnen Lenzo Schritt für Schritt. Trag dich ein, und wir schreiben dir, sobald du dran bist.",
    email: "E-Mail", name: "Name (optional)", idea: "Was willst du bauen? (optional)", ideaHint: "Zum Beispiel: ein Dashboard für unser Support-Team",
    send: "Auf die Warteliste", sending: "Trage ein …", done: "Danke, du stehst auf der Warteliste. Wir schreiben dir, sobald du dran bist.",
    privacy: "Wir nutzen deine Angaben nur, um dich zu informieren.", privacyLink: "Datenschutz",
    error: "Das hat nicht geklappt. Versuch es nochmal.",
  },
  footer: { tagline: "Das Agenten-Team, das fragt, bevor es handelt", privacy: "Datenschutz", terms: "Nutzungsbedingungen", imprint: "Impressum", contact: "Kontakt", rights: "© 2026 Lenzo" },
};

export const COPY: Record<Lang, Copy> = { en, de };
export type { Copy };
