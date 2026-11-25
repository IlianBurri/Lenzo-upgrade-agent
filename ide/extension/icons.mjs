// Baut das Symbol-Design von Lenzo IDE (Product Icon Theme): VS-Code-Symbole an denselben Stellen, aber gezeichnet
// mit Lucide (ISC-Lizenz, dieselben Linien wie auf lenzo.fun). Was hier fehlt, zeigt VS Code mit seinen eigenen Symbolen.
// Ergebnis: media/icons/lenzo-product-icons.json und media/icons/lucide.woff
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

// VS-Code-Symbol (codicon) → Lucide
const MAP = {
  // Aktivitätsleiste und Konto
  "files": "files", "search": "search", "source-control": "git-branch", "debug-alt": "bug-play", "debug-alt-small": "bug-play",
  "extensions": "blocks", "account": "circle-user-round", "settings-gear": "settings", "gear": "settings", "remote-explorer": "monitor-dot",
  "beaker": "flask-conical", "remote": "plug", "bell": "bell", "bell-dot": "bell-dot", "home": "house", "menu": "menu",
  // Kopfzeilen von Ansichten und Editoren
  "close": "x", "chevron-right": "chevron-right", "chevron-down": "chevron-down", "chevron-up": "chevron-up", "chevron-left": "chevron-left",
  "ellipsis": "ellipsis", "kebab-vertical": "ellipsis-vertical", "add": "plus", "refresh": "refresh-cw", "check": "check",
  "collapse-all": "chevrons-down-up", "expand-all": "chevrons-up-down", "new-file": "file-plus", "new-folder": "folder-plus",
  "split-horizontal": "columns-2", "split-vertical": "rows-2", "screen-full": "maximize-2", "screen-normal": "minimize-2",
  "layout-sidebar-left": "panel-left", "layout-sidebar-right": "panel-right", "layout-panel": "panel-bottom",
  "layout-sidebar-left-off": "panel-left-close", "layout-sidebar-right-off": "panel-right-close", "layout-panel-off": "panel-bottom-close",
  "layout": "layout-template", "go-to-file": "file-search", "filter": "list-filter", "clear-all": "list-x", "list-tree": "list-tree",
  "list-flat": "list", "pin": "pin", "pinned": "pin", "lock": "lock", "unlock": "lock-open", "eye": "eye", "eye-closed": "eye-off",
  "arrow-left": "arrow-left", "arrow-right": "arrow-right", "arrow-up": "arrow-up", "arrow-down": "arrow-down",
  "link": "link", "link-external": "external-link", "copy": "copy", "save": "save", "edit": "pencil", "trash": "trash-2",
  "history": "history", "sync": "refresh-ccw", "gripper": "grip-vertical",
  // Meldungen
  "error": "circle-x", "warning": "triangle-alert", "info": "info", "pass": "circle-check", "circle-slash": "ban",
  // Git
  "git-commit": "git-commit-horizontal", "git-pull-request": "git-pull-request", "git-merge": "git-merge", "git-compare": "git-compare",
  "git-branch": "git-branch", "repo-forked": "git-fork", "discard": "undo-2", "diff": "file-diff", "tag": "tag",
  "cloud": "cloud", "cloud-upload": "cloud-upload", "cloud-download": "cloud-download",
  // Terminal, Ausführen, Debuggen
  "terminal": "square-terminal", "play": "play", "run": "play", "run-all": "circle-play", "debug-start": "play", "debug-pause": "pause",
  "debug-stop": "square", "debug-restart": "rotate-ccw", "debug-continue": "step-forward", "debug-step-over": "redo-dot",
  "debug-step-into": "arrow-down-to-dot", "debug-step-out": "arrow-up-from-dot", "debug-disconnect": "unplug", "record": "circle-dot",
  // Dateien und Suche
  "file": "file", "folder": "folder", "folder-opened": "folder-open", "file-code": "file-code", "json": "braces", "markdown": "file-text",
  "word-wrap": "wrap-text", "case-sensitive": "case-sensitive", "whole-word": "whole-word", "regex": "regex", "replace": "replace",
  "replace-all": "replace-all", "search-stop": "search-x", "code": "code",
  // Sonstiges
  "comment": "message-square", "comment-discussion": "messages-square", "globe": "globe", "server": "server", "database": "database",
  "package": "package", "library": "library", "book": "book-open", "key": "key-round", "person": "user", "organization": "users",
  "bookmark": "bookmark", "star-empty": "star", "calendar": "calendar", "tools": "wrench",
};

const FONT = "node_modules/lucide-static/font";
const info = JSON.parse(readFileSync(`${FONT}/info.json`, "utf8"));
const iconDefinitions = {};
for (const [codicon, lucide] of Object.entries(MAP)) {
  const glyph = info[lucide];
  if (!glyph) throw new Error(`Lucide-Symbol fehlt: ${lucide} (für ${codicon})`);
  iconDefinitions[codicon] = { fontCharacter: glyph.encodedCode };
}

mkdirSync("media/icons", { recursive: true });
copyFileSync(`${FONT}/lucide.woff`, "media/icons/lucide.woff");
copyFileSync("node_modules/lucide-static/LICENSE", "media/icons/LICENSE-lucide.txt");
writeFileSync("media/icons/lenzo-product-icons.json", `${JSON.stringify({
  fonts: [{ id: "lucide", src: [{ path: "./lucide.woff", format: "woff" }], weight: "normal", style: "normal" }],
  iconDefinitions,
}, null, 2)}\n`);
console.log(`Symbole: ${Object.keys(iconDefinitions).length} VS-Code-Symbole mit Lucide gezeichnet`);
