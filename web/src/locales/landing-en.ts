// English for the landing page (Landing.tsx). Key = German source text, like locales/en.ts.
export const landingEn: Record<string, string> = {
  // Examples in the prompt
  "Aktualisiere three auf die neueste Version und passe den Code an": "Update three to the latest version and adjust the code",
  "Behebe den Fehler beim Login, wenn das Passwort Sonderzeichen enthält": "Fix the login bug when the password has special characters",
  "Schreib Tests für die Preisberechnung": "Write tests for the price calculation",
  "Ersetze moment.js durch date-fns": "Replace moment.js with date-fns",

  // Top bar
  "Zum Dashboard": "Go to dashboard", "Anmelden": "Sign in", "Lenzo, Startseite": "Lenzo, home", "Hauptnavigation": "Main navigation",
  "Produkt": "Product", "Library-Upgrades": "Library upgrades", "Version anheben, Code anpassen": "Bump the version, adapt the code",
  "Freie Aufträge": "Free-form tasks", "Fehler beheben, Tests schreiben": "Fix bugs, write tests",
  "Zeitpläne": "Schedules", "Upgrades regelmässig prüfen": "Check for upgrades regularly",
  "Lösungen": "Solutions", "Ressourcen": "Resources", "Quellcode auf GitHub": "Source on GitHub", "Lenzo selbst ansehen": "See how Lenzo works",
  "Läufe in deinen GitHub Actions": "Runs in your GitHub Actions", "Preise": "Pricing", "Sicherheit": "Security",
  "Kostenlos starten": "Start for free", "Menü schliessen": "Close menu", "Menü öffnen": "Open menu",

  // Hero
  "Sag Lenzo, was dein Repo braucht.": "Tell Lenzo what your repo needs.",
  "Lenzo hebt Libraries an, behebt Fehler und schreibt Tests. In einem eigenen Branch, geprüft mit deinen Checks, fertig als Pull Request.":
    "Lenzo upgrades libraries, fixes bugs and writes tests. On its own branch, verified by your checks, delivered as a pull request.",
  "Auftrag an Lenzo": "Task for Lenzo", "Enter zum Senden": "Press Enter to send", "Auftrag absenden": "Send task",
  "Nach dem Absenden meldest du dich mit GitHub an und wählst das Repo.": "After sending, you sign in with GitHub and pick the repo.",

  // Product preview
  "Vorschau der Lenzo-Oberfläche": "Preview of the Lenzo interface", "Beispiel · Lauf #3 · emberfall": "Example · Run #3 · emberfall",
  "Beispiel: Lenzo aktualisiert three im Repo emberfall, die Checks werden grün und ein Pull Request entsteht.":
    "Example: Lenzo updates three in the emberfall repo, the checks turn green and a pull request is opened.",
  "Grün": "Green", "Läuft": "Running",
  "Release Notes three 0.170.0 → 0.171.0 geholt": "Fetched release notes three 0.170.0 → 0.171.0",
  "Branch upgrade/three-0.171.0 erstellt": "Created branch upgrade/three-0.171.0",
  "Install und Checks: 1 von 2 rot": "Install and checks: 1 of 2 failing",
  "Agent – Runde 1 von 3": "Agent – round 1 of 3",
  "npm test bestanden": "npm test passed", "node scripts/smoke.mjs bestanden": "node scripts/smoke.mjs passed",
  "Pull Request #3 geöffnet": "Opened pull request #3",
  "Pull Request bereit": "Pull request ready", "+42 −17 · 6 Dateien": "+42 −17 · 6 files",
  "Animation abspielen": "Play animation", "Animation anhalten": "Pause animation",

  // Tools, steps, bento
  "Arbeitet mit den Werkzeugen, die du schon hast.": "Works with the tools you already use.",
  "So läuft es": "How it works", "Vom Auftrag zum Pull Request.": "From task to pull request.",
  "Auftrag schreiben": "Write a task", "Ein Satz reicht. Oder Lenzo sucht selbst nach veralteten Paketen.": "One sentence is enough. Or let Lenzo find outdated packages itself.",
  "Eigener Branch": "Its own branch", "Lenzo arbeitet auf relvo/… oder upgrade/…, dein main bleibt unberührt.": "Lenzo works on relvo/… or upgrade/…, your main stays untouched.",
  "Checks bis grün": "Checks until green", "Tests und Build laufen vorher und nachher. Bis zu drei Runden Nachbessern.": "Tests and build run before and after. Up to three rounds of fixes.",
  "Pull Request für dich": "A pull request for you", "Mit Report und Diff. Gemergt wird nur von dir.": "With a report and diff. Only you merge.",
  "Lenzo: Ersetze moment.js": "Lenzo: Replace moment.js", "+84 −112 · 9 Dateien": "+84 −112 · 9 files", "Bereit zum Review": "Ready for review",
  "Für deine Repos gemacht.": "Made for your repos.",
  "Lenzo liest die Release Notes und baut Breaking Changes ein.": "Lenzo reads the release notes and handles breaking changes.",
  "WebGLRenderer.outputEncoding entfernt": "WebGLRenderer.outputEncoding removed", "Neu": "New",
  "Du entscheidest": "You decide", "Ohne Checks gibt es nur einen Entwurf.": "Without checks, you only get a draft.",
  "Lenzo: Tests für Preise": "Lenzo: Tests for prices", "Wartet auf dein OK": "Waiting for your OK",
  "Release Notes": "Release notes", "Aus npm und GitHub, Version für Version.": "From npm and GitHub, version by version.",
  "7 Versionen": "7 versions", "gelesen": "read",
  "Fehler beheben, Tests schreiben, aufräumen.": "Fix bugs, write tests, clean up.", "Auftrag": "Task",
  "Behebe den Login mit Sonderzeichen": "Fix the login with special characters", "Claude · 4 Min": "Claude · 4 min",
  "Alle Läufe im Blick": "Every run at a glance", "Status, Dauer und Kosten pro Lauf.": "Status, duration and cost per run.",
  "Paket": "Package", "Dauer": "Duration", "Ungeprüft": "Unchecked",

  // Dark section
  "Dein Repo, dein Agent, deine Regeln.": "Your repo, your agent, your rules.",
  "Lenzo verbindet die Teile, die du schon hast, und bleibt dabei gratis.": "Lenzo connects the pieces you already have, and stays free.",
  "Themen": "Topics", "Dein Agent": "Your agent", "Bring your own agent": "Bring your own agent",
  "Claude Code, Codex oder ein anderer Coding-Agent, mit deinem eigenen Schlüssel. Du wählst ihn pro Lauf, er bekommt deinen Auftrag, die Fehler der Checks und die Release Notes.":
    "Claude Code, Codex or another coding agent, with your own key. You pick it per run, and it gets your task, the failing checks and the release notes.",
  "Eigener Agent": "Your own agent", "GitHub Actions": "GitHub Actions", "Läuft in deinen GitHub Actions": "Runs in your GitHub Actions",
  "Ein kleiner Workflow im Repo führt den Lauf aus. Lenzo schlägt ihn per Pull Request vor, du mergst ihn mit einem Klick. Kein eigener Server.":
    "A small workflow in your repo runs it. Lenzo proposes it as a pull request, you merge it with one click. No server of your own.",
  "Schlüssel": "Keys", "Dein Schlüssel bleibt bei dir": "Your key stays with you",
  "Der Zugang zum Agent liegt als Secret in deinem Repo auf GitHub. Lenzo sieht und speichert ihn nicht.":
    "The agent's key lives as a secret in your repo on GitHub. Lenzo never sees or stores it.",
  "Nur GitHub kennt den Wert": "Only GitHub knows the value",
  "Upgrades nach Zeitplan": "Upgrades on a schedule",
  "Lenzo prüft Pakete regelmässig und öffnet Pull Requests, wenn es etwas zu tun gibt.": "Lenzo checks packages regularly and opens pull requests when there's work to do.",
  "Mo": "Mon", "keine Updates": "no updates",
  "Nie direkt auf main": "Never straight to main",
  "Jeder Lauf hat seinen eigenen Branch. Gemergt wird nur, was du selbst freigibst.": "Every run gets its own branch. Only what you approve gets merged.",
  "PR #12 · wartet auf dein Review": "PR #12 · waiting for your review",

  // Stats and FAQ
  "Lenzo in Zahlen": "Lenzo in numbers", "Kosten für Lenzo in der Testphase": "Cost of Lenzo during the beta",
  "Runden zum Nachbessern": "Rounds of fixes", "bis 3": "up to 3", "Standard-Budget pro Lauf": "Default budget per run",
  "Merges ohne dein OK": "Merges without your OK",
  "Fragen, beantwortet.": "Questions, answered.", "Was du vor dem ersten Lauf wissen willst.": "What you want to know before your first run.",
  "Muss ich etwas installieren?": "Do I need to install anything?",
  "Nein. Alles läuft im Browser: mit GitHub anmelden, Repo auswählen, Auftrag schreiben. Den kleinen Workflow für dein Repo schlägt Lenzo per Pull Request vor, du mergst ihn mit einem Klick. Ein Terminal brauchst du nicht.":
    "No. Everything runs in the browser: sign in with GitHub, pick a repo, write a task. Lenzo proposes the small workflow for your repo as a pull request, and you merge it with one click. You don't need a terminal.",
  "Was kostet Lenzo?": "What does Lenzo cost?",
  "In der Testphase ist Lenzo gratis. Später gibt es Pläne mit mehr KI-Credits, den Preis siehst du vorher. Die Läufe brauchen deinen eigenen Zugang zu Claude oder Codex, zum Beispiel einen API-Key von Anthropic oder OpenAI. Das Budget pro Lauf stellst du selbst ein.":
    "Lenzo is free during the beta. Later there will be plans with more AI credits, and you'll see the price up front. Runs use your own access to Claude or Codex, for example an API key from Anthropic or OpenAI. You set the budget per run yourself.",
  "Wer kann Lenzo gerade nutzen?": "Who can use Lenzo right now?",
  "Lenzo ist im Moment nur auf Einladung offen. Wenn du dich anmeldest, kommst du samt deinem Auftrag auf die Warteliste.":
    "Lenzo is invite-only for now. When you sign up, you and your task go on the waitlist.",
  "Ändert Lenzo meinen main-Branch?": "Does Lenzo change my main branch?",
  "Nein. Jeder Lauf arbeitet auf einem eigenen Branch und endet als Pull Request. Gemergt wird nur von dir.":
    "No. Every run works on its own branch and ends as a pull request. Only you merge.",
  "Was passiert, wenn mein Repo keine Checks hat?": "What if my repo has no checks?",
  "Dann kann Lenzo nicht prüfen, ob alles noch funktioniert. Der Pull Request kommt als Entwurf und ist als «ungeprüft» markiert.":
    "Then Lenzo can't verify that everything still works. The pull request arrives as a draft and is marked “unchecked”.",
  "Wo läuft der Agent?": "Where does the agent run?",
  "In den GitHub Actions deines Repos. Lenzo richtet dafür einen kleinen Workflow per Pull Request ein, den du selbst mergst.":
    "In your repo's GitHub Actions. Lenzo sets up a small workflow for this as a pull request, which you merge yourself.",
  "Was sieht Lenzo von meinem Code?": "What does Lenzo see of my code?",
  "Nur die Repos, die du hinzufügst. Deinen Schlüssel für den Agent gibst du einmal bei der Einrichtung ein. Lenzo verschlüsselt ihn direkt für GitHub, legt ihn als Secret in deinem Repo ab und speichert ihn selbst nicht.":
    "Only the repos you add. You enter your agent key once during setup. Lenzo encrypts it straight for GitHub, stores it as a secret in your repo and never keeps it itself.",

  // Footer
  "Updates, die sich selbst einbauen.": "Updates that install themselves.",
  "Dashboard": "Dashboard", "Für Einzelentwickler": "For solo developers", "Für kleine Teams": "For small teams",
  "Mit GitHub Actions": "With GitHub Actions", "Unternehmen": "Company", "Quellcode": "Source code", "Fragen": "FAQ",
  "Rechtliches": "Legal", "Datenschutz": "Privacy", "Nutzungsbedingungen": "Terms", "Impressum": "Imprint",
  "Lenzo auf GitHub": "Lenzo on GitHub", "Zum Inhalt springen": "Skip to content",

  // Walkthrough
  "In vier Schritten": "In four steps", "So baust du mit Lenzo.": "How you build with Lenzo.",
  "Beschreib, was du willst": "Describe what you want", "Ein Satz reicht, so wie du es einer Person sagen würdest.": "One sentence is enough, just like you'd tell a person.",
  "Lenzo baut und prüft": "Lenzo builds and checks", "Du siehst jeden Schritt. Schreib ruhig weiter, neue Wünsche kommen danach dran.": "You see every step. Keep writing, new wishes come next.",
  "Schau dir die Vorschau an": "Check the preview", "Auf dem Computer, Tablet oder Handy. Gefällt dir etwas nicht, sag es im Chat.": "On desktop, tablet or phone. Don't like something? Say so in the chat.",
  "Mit einem Klick online": "Online in one click", "Veröffentlichen, fertig. Lenzo hält die Seite danach aktuell.": "Publish, done. Lenzo keeps the site up to date afterwards.",
  "Beispiel · Lenzo Builder": "Example · Lenzo Builder", "Fertig. Startseite mit Öffnungszeiten und Karte.": "Done. Home page with opening hours and a map.",
  "Kaffee, Kuchen, Sonne.": "Coffee, cake, sunshine.", "Mo–Fr": "Mon–Fri", "Sa–So": "Sat–Sun",
  "So geht's": "How it works", "Warteliste": "Waitlist", "Kontakt": "Contact",
  "Mach mir eine Website für mein Café mit Öffnungszeiten und Karte": "Build me a website for my café with opening hours and a map",
  "Fertig. Startseite mit Angebot, Öffnungszeiten und Karte.": "Done. Home page with menu, opening hours and a map.",
  "Veröffentlicht": "Published", "ist online": "is live", "KI-Kosten: {cost}": "AI cost: {cost}",
  "Karte": "Menu", "Über uns": "About", "Öffnungszeiten": "Opening hours", "Tisch reservieren": "Book a table",
  "Seit 2009 in Luzern": "In Lucerne since 2009", "Guter Kaffee. Hausgemachter Kuchen. Ein Platz an der Sonne.": "Good coffee. Homemade cake. A place in the sun.",
  "Frisch gerösteter Kaffee aus der Region, jeden Morgen frisches Gebäck und eine Terrasse am See.": "Freshly roasted local coffee, fresh pastries every morning and a terrace by the lake.",
  "Karte ansehen": "See the menu", "So findest du uns": "How to find us", "Kaffee": "Coffee", "Kuchen": "Cake", "Frühstück": "Breakfast",
  "Espresso, Cappuccino und Filterkaffee aus eigener Röstung.": "Espresso, cappuccino and filter coffee from our own roastery.",
  "Jeden Tag frisch: Rüebli, Schoggi und Saisonfrüchte.": "Fresh every day: carrot, chocolate and seasonal fruit.",
  "Ab 7 Uhr, bis 11 Uhr, am Wochenende den ganzen Tag.": "From 7 to 11 am, all day on weekends.",
  "Montag bis Freitag": "Monday to Friday", "Samstag": "Saturday", "Sonntag": "Sunday", "Mit Liebe gemacht": "Made with love",
  "…eine Website für mein Café in Luzern": "…a website for my café in Lucerne",
  "…ein Portfolio für meine Fotos": "…a portfolio for my photos",
  "…eine Seite für unseren Turnverein": "…a page for our gymnastics club",
  "Café": "Café",
  "Fotografin": "Photographer",
  "Verein": "Club",
  "Eine Website für mein Café in Luzern mit Speisekarte und Öffnungszeiten": "A website for my café in Lucerne with a menu and opening hours",
  "Ein Portfolio für meine Fotos mit Galerie und Kontaktformular": "A portfolio for my photos with a gallery and contact form",
  "Eine Seite für unseren Turnverein mit Terminen und Anmeldung": "A page for our gymnastics club with dates and sign-up",
  "Builder": "Builder",
  "Für Entwickler": "For developers",
  "Beispiele": "Examples",
  "FAQ": "FAQ",
  "Einloggen": "Log in",
  "Projekt starten": "Start a project",
  "Sag es. Lenzo bringt es in": "Say it. Lenzo brings it into",
  "Fokus": "focus",
  "Beschreib in einem Satz, was du brauchst. Lenzo baut die Website, prüft sie und zeigt dir die Vorschau.": "Describe what you need in one sentence. Lenzo builds the website, checks it and shows you the preview.",
  "Was soll Lenzo bauen?": "What should Lenzo build?",
  "Absenden": "Send",
  "Nach dem Absenden meldest du dich an. Lenzo baut, du siehst die Vorschau auf Desktop und Handy.": "After sending, you sign in. Lenzo builds, and you see the preview on desktop and phone.",
};
