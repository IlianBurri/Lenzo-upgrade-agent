// Texte der Startseite von Lenzo IDE, Englisch zuerst, Deutsch unter /de.
// Regeln: nichts erfinden (keine Kundenlogos, Zitate, Zahlen, Preise, keine Aussagen über andere Produkte).
// Was es in Lenzo IDE noch nicht gibt, trägt «soon». Überschriften, Knöpfe und Labels ohne Schlusspunkt.

export type Lang = "en" | "de";

const en = {
  meta: {
    title: "Lenzo IDE: The agent works. You decide",
    description: "Lenzo IDE is a code editor built on Code-OSS, the open-source core of VS Code. Its agent writes, runs and tests your code, and stops for your OK before anything you can't take back.",
  },
  nav: { skip: "Skip to content", features: "How it decides", buddies: "Buddies", models: "Models", changelog: "Changelog", faq: "FAQ", signIn: "Sign in", waitlist: "Join the waitlist", menu: "Menu", home: "Lenzo IDE, home", theme: "Switch light and dark", lang: "Deutsch", langHref: "/de" },
  soon: "Coming to Lenzo IDE",
  soonShort: "Coming",
  hero: {
    title: "The agent works. You decide",
    lead: "A code editor of its own, built on the open-source core of VS Code. The agent writes, runs and tests your code, and asks before anything you can't take back.",
    primary: "Join the waitlist",
    secondary: "How it decides",
    news: "New: AI buddies and model choice",
    alt: "Lenzo IDE with checkout.ts open. In the agent chat on the right, the agent has added a rate limit and run the tests, and now asks for approval before git push origin main.",
    caption: "A real screenshot of the Lenzo agent in an early build. The project and the task are a demo.",
  },
  levels: {
    title: "Every step falls into one of three levels",
    items: [
      ["Level 1", "Reading is free", "Opening files, searching, looking at tests. The agent doesn't ask, it works.", ["Read src/api/checkout.ts", "Grep rateLimit"]],
      ["Level 2", "Changes follow your rules", "Writing files and harmless commands run the way you set them for this agent.", ["Edit src/api/checkout.ts", "Bash npm test"]],
      ["Level 3", "Important always asks", "git push, rm -rf, sudo. Never allowed for a whole session, not even by accident.", ["git push origin main"]],
    ] as [string, string, string, string[]][],
  },
  next: { title: "What's in it, and what's coming", now: "In it now", later: "Coming" },
  why: {
    title: "What makes Lenzo different",
    lead: "Lenzo is built around one idea: the agent does the work, and you make the calls that matter.",
    items: [
      ["Asks before anything you can't undo", "git push, rm -rf, sudo and other risky commands always stop for your OK. They can't be allowed for a whole session, not even by accident.", false],
      ["Quiet until you write to it", "Open a project and it's just an editor. The agent starts with your first message, not before.", false],
      ["Your subscription, your keys", "Lenzo runs Claude Code or Codex with the plan you already pay for. Your API keys stay in your system keychain.", false],
      ["Open at the core", "Built on Code-OSS, with extensions from Open VSX, the open extension registry. Copilot is off, the Lenzo agent is built in.", true],
      ["Windows, Linux and macOS", "Lenzo IDE is planned for all three.", true],
      ["Proof with every answer", "The agent shows the test run and the diff behind what it claims to have done.", true],
      ["Undo a whole task", "Every task becomes one change you can review and roll back in one step.", true],
      ["Cost per task", "See what each task cost before you start the next one.", true],
    ] as [string, string, boolean][],
  },
  control: {
    title: "It stops where it matters",
    lead: "Every agent works with clear rights. Reading is free, edits follow your settings, and important commands always wait for you.",
    points: ["Critical commands like git push, rm -rf or sudo always need your approval", "Untrusted folders stay locked until you trust them", "API keys live in your system keychain"],
    alt: "Approval card in the Lenzo agent chat: Important command, git push origin main, with the buttons Allow and Deny.",
  },
  editor: {
    title: "A real editor, with real diffs",
    lead: "Lenzo IDE is built on the same open-source core as VS Code, so shortcuts, themes and settings work the way you know them, and every change the agent makes shows up in source control as a normal diff.",
    points: ["Language support, debugging, search and terminal from Code-OSS", "Review the agent's changes line by line before you commit", "Extensions from Open VSX, the open extension registry"],
    alt: "Lenzo IDE source control: three changed files, and the diff of checkout.ts with the new rate limit, next to the agent chat.",
  },
  models: {
    title: "Bring your own model",
    lead: "Use the AI subscription you already pay for. Lenzo starts Claude Code or Codex with your own plan and shows the model in every chat. More providers are on the way.",
    pickerLabel: "Model providers. Claude Code and Codex are available, the others are coming.",
    items: [
      { name: "Claude Code", detail: "Your Claude subscription", ready: true },
      { name: "Codex", detail: "Your ChatGPT subscription", ready: true },
      { name: "API keys", detail: "Anthropic, OpenAI, OpenRouter, Gemini", ready: false },
      { name: "Ollama", detail: "Local models on your machine", ready: false },
    ],
    available: "Available",
    alt: "The model menu in the Lenzo agent chat: Claude Code with Default, Opus, Sonnet and Haiku, and Codex.",
  },
  buddies: {
    title: "A team of buddies, each with its own rights",
    lead: "Give recurring jobs to buddies: agents with their own name, role, rights and model. Pick one at the top of the chat, or set up your team in the Team view.",
    points: ["Start from a template like reviewer, tests or frontend, then adjust in a short wizard", "Rights per area: files, commands, web and apps, each off, ask or free", "Saved for you, or in the project as .lenzo/agents so the team shares them"],
    pickAlt: "Buddy menu at the top of the agent chat with Buddy, Mila, Rita and Tom.",
    teamAlt: "Team view in Lenzo IDE: four buddies with their roles and the buttons Chat, Edit and Delete.",
  },
  knowledge: {
    title: "Knowledge next to your code",
    lead: "A wiki with links, tickets on a board, a roadmap with milestones and your contacts, stored as Markdown files you can read anywhere. Agents can look things up and create tickets.",
    boardLabel: "Ticket board with three columns.",
    columns: [
      { name: "Open", cards: [["LEN-14", "Dark mode for the docs"], ["LEN-15", "Export tickets as CSV"]] },
      { name: "In progress", cards: [["LEN-12", "Rate limit the checkout API"]] },
      { name: "Done", cards: [["LEN-9", "Linux packages"], ["LEN-11", "Agent chat in the sidebar"]] },
    ],
  },
  more: {
    title: "More on the way",
    lead: "These already work in the Lenzo desktop app and are moving into Lenzo IDE.",
    items: [
      ["Live team", "See your teammates' agents and changes live, end-to-end encrypted."],
      ["Browser control", "Agents use a real browser, and you can record routines to replay."],
      ["From your phone", "Send tasks and approve steps via Telegram, Discord or Slack."],
    ] as [string, string][],
  },
  changelog: {
    title: "Changelog",
    items: [
      ["Dec 1, 2026", "Model choice and Codex", "Pick the provider and model in the chat or per buddy. Codex runs as a second provider, inside the project only."],
      ["Nov 25, 2026", "AI buddies", "Agents with their own name, role, rights and model, created from templates in the Team view."],
      ["Nov 25, 2026", "Agent chat in English and German", "The chat follows the language of Lenzo IDE."],
      ["Nov 25, 2026", "Agent chat in Lenzo IDE", "Claude Code in the right sidebar, with approval cards and a wide agent view."],
      ["Nov 25, 2026", "First build of Lenzo IDE", "Lenzo IDE runs on Code-OSS 1.147 with Open VSX and its own branding."],
      ["Nov 24, 2026", "Wiki, tickets, roadmap and contacts", "Your knowledge as Markdown, with agents that can read it and create tickets."],
    ] as [string, string, string][],
  },
  faq: {
    title: "Questions",
    items: [
      ["Which platforms?", "Windows, Linux and macOS are planned."],
      ["Where does my code go?", "It stays on your machine. Only the model you choose sees what the agent sends it."],
      ["What does it cost?", "Pricing comes with the launch. The waitlist is free and needs no account."],
      ["Can I use my VS Code extensions?", "Most of them, from Open VSX, the open extension registry. Some Microsoft extensions only run in VS Code itself."],
    ] as [string, string][],
  },
  waitlist: {
    title: "Get Lenzo IDE early",
    lead: "We open Lenzo IDE step by step. Join the list and we'll write to you when it's your turn.",
    email: "Email", name: "Name (optional)", idea: "What do you want to build? (optional)", ideaHint: "For example: a dashboard for our support team",
    send: "Join the waitlist", sending: "Joining …", done: "Thanks, you're on the waitlist. We'll email you when it's your turn.",
    privacy: "We only use your details to keep you posted.", privacyLink: "Privacy",
    error: "That didn't work. Please try again.",
  },
  footer: { tagline: "The AI IDE that asks before it acts", privacy: "Privacy", terms: "Terms", imprint: "Imprint", contact: "Contact", rights: "© 2026 Lenzo" },
};

type Copy = typeof en;

const de: Copy = {
  meta: {
    title: "Lenzo IDE: Der Agent arbeitet. Du entscheidest",
    description: "Lenzo IDE ist ein Code-Editor auf Basis von Code-OSS, dem quelloffenen Kern von VS Code. Sein Agent schreibt, startet und testet deinen Code und wartet auf dein OK, bevor er etwas tut, das sich nicht rückgängig machen lässt.",
  },
  nav: { skip: "Zum Inhalt springen", features: "Wie es entscheidet", buddies: "Buddies", models: "Modelle", changelog: "Neuigkeiten", faq: "Fragen", signIn: "Anmelden", waitlist: "Auf die Warteliste", menu: "Menü", home: "Lenzo IDE, Startseite", theme: "Hell und dunkel wechseln", lang: "English", langHref: "/" },
  soon: "Kommt in Lenzo IDE",
  soonShort: "Kommt",
  hero: {
    title: "Der Agent arbeitet. Du entscheidest",
    lead: "Ein eigener Code-Editor auf dem quelloffenen Kern von VS Code. Der Agent schreibt, startet und testet deinen Code und fragt, bevor er etwas tut, das sich nicht rückgängig machen lässt.",
    primary: "Auf die Warteliste",
    secondary: "Wie es entscheidet",
    news: "Neu: KI-Buddies und Modellwahl",
    alt: "Lenzo IDE mit geöffneter checkout.ts. Im Agent-Chat rechts hat der Agent ein Rate-Limit eingebaut und die Tests laufen lassen und bittet jetzt um Freigabe für git push origin main.",
    caption: "Ein echter Screenshot des Lenzo-Agenten in einem frühen Build. Projekt und Auftrag sind eine Demo.",
  },
  levels: {
    title: "Jeder Schritt fällt in eine von drei Stufen",
    items: [
      ["Stufe 1", "Lesen ist frei", "Dateien öffnen, suchen, Tests ansehen. Der Agent fragt nicht, er arbeitet.", ["Read src/api/checkout.ts", "Grep rateLimit"]],
      ["Stufe 2", "Ändern nach deinen Regeln", "Dateien schreiben und harmlose Befehle laufen so, wie du es für diesen Agenten eingestellt hast.", ["Edit src/api/checkout.ts", "Bash npm test"]],
      ["Stufe 3", "Wichtiges fragt immer", "git push, rm -rf, sudo. Nie für eine ganze Sitzung erlaubt, auch nicht aus Versehen.", ["git push origin main"]],
    ],
  },
  next: { title: "Was drin ist, und was kommt", now: "Schon drin", later: "Kommt" },
  why: {
    title: "Was Lenzo anders macht",
    lead: "Lenzo ist um eine Idee gebaut: Der Agent macht die Arbeit, und du triffst die Entscheidungen, die zählen.",
    items: [
      ["Fragt vor allem, was sich nicht rückgängig machen lässt", "git push, rm -rf, sudo und andere riskante Befehle warten immer auf dein OK. Man kann sie nicht für eine ganze Sitzung erlauben, auch nicht aus Versehen.", false],
      ["Still, bis du ihm schreibst", "Öffne ein Projekt, und es ist einfach ein Editor. Der Agent startet mit deiner ersten Nachricht, nicht vorher.", false],
      ["Dein Abo, deine Schlüssel", "Lenzo startet Claude Code oder Codex mit dem Plan, den du schon bezahlst. Deine API-Schlüssel liegen im Schlüsselbund deines Systems.", false],
      ["Offen im Kern", "Gebaut auf Code-OSS, mit Erweiterungen aus Open VSX, der offenen Registry für Erweiterungen. Copilot ist aus, der Lenzo-Agent ist eingebaut.", true],
      ["Windows, Linux und macOS", "Lenzo IDE ist für alle drei geplant.", true],
      ["Belege zu jeder Antwort", "Der Agent zeigt den Testlauf und den Diff zu dem, was er gemacht haben will.", true],
      ["Einen ganzen Auftrag zurücknehmen", "Jeder Auftrag wird eine Änderung, die du prüfen und in einem Schritt zurücknehmen kannst.", true],
      ["Kosten pro Auftrag", "Sieh, was ein Auftrag gekostet hat, bevor du den nächsten startest.", true],
    ],
  },
  control: {
    title: "Er hält an, wo es zählt",
    lead: "Jeder Agent arbeitet mit klaren Rechten. Lesen ist frei, Änderungen folgen deinen Einstellungen, und wichtige Befehle warten immer auf dich.",
    points: ["Kritische Befehle wie git push, rm -rf oder sudo brauchen immer deine Freigabe", "Nicht vertrauenswürdige Ordner bleiben gesperrt, bis du ihnen vertraust", "API-Schlüssel liegen im Schlüsselbund deines Systems"],
    alt: "Freigabe-Karte im Agent-Chat von Lenzo: Important command, git push origin main, mit den Knöpfen Allow und Deny.",
  },
  editor: {
    title: "Ein echter Editor, mit echten Diffs",
    lead: "Lenzo IDE baut auf demselben quelloffenen Kern wie VS Code auf. Tastenkürzel, Themes und Einstellungen funktionieren wie gewohnt, und jede Änderung des Agenten erscheint in der Quellcodeverwaltung als normaler Diff.",
    points: ["Sprachunterstützung, Debugging, Suche und Terminal aus Code-OSS", "Die Änderungen des Agenten Zeile für Zeile prüfen, bevor du committest", "Erweiterungen aus Open VSX, der offenen Registry für Erweiterungen"],
    alt: "Quellcodeverwaltung in Lenzo IDE: drei geänderte Dateien und der Diff von checkout.ts mit dem neuen Rate-Limit, daneben der Agent-Chat.",
  },
  models: {
    title: "Bring dein eigenes Modell mit",
    lead: "Nutze das KI-Abo, das du schon bezahlst. Lenzo startet Claude Code oder Codex mit deinem eigenen Plan und zeigt das Modell in jedem Chat. Weitere Anbieter folgen.",
    pickerLabel: "Modellanbieter. Claude Code und Codex sind verfügbar, die anderen kommen.",
    items: [
      { name: "Claude Code", detail: "Dein Claude-Abo", ready: true },
      { name: "Codex", detail: "Dein ChatGPT-Abo", ready: true },
      { name: "API-Schlüssel", detail: "Anthropic, OpenAI, OpenRouter, Gemini", ready: false },
      { name: "Ollama", detail: "Lokale Modelle auf deinem Rechner", ready: false },
    ],
    available: "Verfügbar",
    alt: "Das Modellmenü im Agent-Chat von Lenzo: Claude Code mit Default, Opus, Sonnet und Haiku, dazu Codex.",
  },
  buddies: {
    title: "Ein Team aus Buddies, jeder mit eigenen Rechten",
    lead: "Gib wiederkehrende Aufgaben an Buddies: Agenten mit eigenem Namen, eigener Rolle, eigenen Rechten und eigenem Modell. Wähle einen oben im Chat, oder stell dein Team in der Team-Ansicht zusammen.",
    points: ["Aus einer Vorlage wie Reviewer, Tests oder Frontend starten und in einem kurzen Assistenten anpassen", "Rechte pro Bereich: Dateien, Befehle, Web und Apps, jeweils aus, fragen oder frei", "Für dich gespeichert, oder im Projekt unter .lenzo/agents, damit das Team sie teilt"],
    pickAlt: "Buddy-Menü oben im Agent-Chat mit Buddy, Mila, Rita und Tom.",
    teamAlt: "Team-Ansicht in Lenzo IDE: vier Buddies mit ihren Rollen und den Knöpfen Chat, Edit und Delete.",
  },
  knowledge: {
    title: "Wissen neben deinem Code",
    lead: "Ein Wiki mit Verlinkungen, Tickets auf einem Board, eine Roadmap mit Meilensteinen und deine Kontakte, gespeichert als Markdown-Dateien, die du überall lesen kannst. Agenten schlagen nach und legen Tickets an.",
    boardLabel: "Ticket-Board mit drei Spalten.",
    columns: [
      { name: "Offen", cards: [["LEN-14", "Dunkler Modus für die Doku"], ["LEN-15", "Tickets als CSV exportieren"]] },
      { name: "In Arbeit", cards: [["LEN-12", "Rate-Limit für die Checkout-API"]] },
      { name: "Erledigt", cards: [["LEN-9", "Linux-Pakete"], ["LEN-11", "Agent-Chat in der Seitenleiste"]] },
    ],
  },
  more: {
    title: "Mehr ist unterwegs",
    lead: "Das läuft schon in der Lenzo-Desktop-App und zieht jetzt in Lenzo IDE um.",
    items: [
      ["Live-Team", "Sieh die Agenten und Änderungen deines Teams live, Ende-zu-Ende verschlüsselt."],
      ["Browser-Steuerung", "Agenten bedienen einen echten Browser, und du zeichnest Routinen zum Abspielen auf."],
      ["Vom Handy aus", "Aufträge schicken und Schritte freigeben über Telegram, Discord oder Slack."],
    ],
  },
  changelog: {
    title: "Neuigkeiten",
    items: [
      ["1. Dez. 2026", "Modellwahl und Codex", "Anbieter und Modell im Chat oder pro Buddy wählen. Codex läuft als zweiter Anbieter, nur im Projekt."],
      ["25. Nov. 2026", "KI-Buddies", "Agenten mit eigenem Namen, eigener Rolle, eigenen Rechten und eigenem Modell, angelegt aus Vorlagen in der Team-Ansicht."],
      ["25. Nov. 2026", "Agent-Chat auf Englisch und Deutsch", "Der Chat folgt der Sprache von Lenzo IDE."],
      ["25. Nov. 2026", "Agent-Chat in Lenzo IDE", "Claude Code in der rechten Seitenleiste, mit Freigabe-Karten und breiter Agentenansicht."],
      ["25. Nov. 2026", "Erster Build von Lenzo IDE", "Lenzo IDE läuft auf Code-OSS 1.147, mit Open VSX und eigenem Auftritt."],
      ["24. Nov. 2026", "Wiki, Tickets, Roadmap und Kontakte", "Dein Wissen als Markdown, mit Agenten, die es lesen und Tickets anlegen."],
    ],
  },
  faq: {
    title: "Fragen",
    items: [
      ["Für welche Systeme?", "Windows, Linux und macOS sind geplant."],
      ["Wohin geht mein Code?", "Er bleibt auf deinem Rechner. Nur das Modell, das du wählst, sieht, was der Agent ihm schickt."],
      ["Was kostet es?", "Die Preise kommen mit dem Start. Die Warteliste ist kostenlos und braucht kein Konto."],
      ["Laufen meine VS-Code-Erweiterungen?", "Die meisten, aus Open VSX, der offenen Registry für Erweiterungen. Einige Erweiterungen von Microsoft laufen nur in VS Code selbst."],
    ],
  },
  waitlist: {
    title: "Lenzo IDE früh bekommen",
    lead: "Wir öffnen Lenzo IDE Schritt für Schritt. Trag dich ein, und wir schreiben dir, sobald du dran bist.",
    email: "E-Mail", name: "Name (optional)", idea: "Was willst du bauen? (optional)", ideaHint: "Zum Beispiel: ein Dashboard für unser Support-Team",
    send: "Auf die Warteliste", sending: "Trage ein …", done: "Danke, du stehst auf der Warteliste. Wir schreiben dir, sobald du dran bist.",
    privacy: "Wir nutzen deine Angaben nur, um dich zu informieren.", privacyLink: "Datenschutz",
    error: "Das hat nicht geklappt. Versuch es nochmal.",
  },
  footer: { tagline: "Die KI-IDE, die fragt, bevor sie handelt", privacy: "Datenschutz", terms: "Nutzungsbedingungen", imprint: "Impressum", contact: "Kontakt", rights: "© 2026 Lenzo" },
};

export const COPY: Record<Lang, Copy> = { en, de };
export type { Copy };
