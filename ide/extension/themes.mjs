// Erzeugt die drei Lenzo-Themes (media/themes/*.json) aus je einer kleinen Palette. Läuft mit build.mjs.
// Gleiche Sprache wie die Website: Tinte und Grund, harte Kanten, Farbe nur, wo sie etwas bedeutet
// (Grün = durch/frei, Gelb = Warnung, Rot = Fehler/fragt). Gedämpfte Codefarben, keine Neonfarben.
import { mkdirSync, writeFileSync } from "node:fs";

const PALETTES = {
  "Lenzo Tinte": { type: "light", bg: "#ffffff", bg2: "#f5f6f7", bg3: "#eceef1", line: "#e1e4e8", fg: "#0d0f12", fg2: "#3d434d", muted: "#5f6570", accent: "#0d0f12", brand: "#2f68cc", sel: "#d7e3f8", green: "#0b6b49", amber: "#8a5300", red: "#b3302e",
    syn: { keyword: "#1d4fa8", string: "#2f6b3e", number: "#9a4d00", func: "#6a3d8f", type: "#0e6b74", comment: "#6b717c", variable: "#0d0f12", constant: "#9a4d00", tag: "#1d4fa8", attr: "#6a3d8f" } },
  "Lenzo Nacht": { type: "dark", bg: "#121416", bg2: "#17191c", bg3: "#22262a", line: "#2a2e33", fg: "#e9ebee", fg2: "#c3c8d0", muted: "#8f96a1", accent: "#5b92ea", brand: "#5b92ea", sel: "#28426b", green: "#3ccf8e", amber: "#f2b544", red: "#ff7a72",
    syn: { keyword: "#8fb4ff", string: "#9fd59a", number: "#f2b544", func: "#e2b8ff", type: "#7fd4d4", comment: "#7b828d", variable: "#e9ebee", constant: "#f2b544", tag: "#8fb4ff", attr: "#e2b8ff" } },
  "Lenzo Papier": { type: "light", bg: "#f7f4ee", bg2: "#efebe3", bg3: "#e6e1d6", line: "#ddd6c8", fg: "#1c1a17", fg2: "#4a453d", muted: "#6a6358", accent: "#1c1a17", brand: "#2f5fae", sel: "#e3d9c4", green: "#2f6b3e", amber: "#8a5300", red: "#a3362a",
    syn: { keyword: "#8a3b2a", string: "#3d6b2f", number: "#8a5300", func: "#2b4f8a", type: "#6b4c8a", comment: "#6f685d", variable: "#1c1a17", constant: "#8a5300", tag: "#8a3b2a", attr: "#2b4f8a" } },
};

const a = (hex, alpha) => hex + alpha; // #rrggbb + aa

function theme(name, p) {
  const dark = p.type === "dark";
  const onAccent = dark ? "#0b0d10" : "#ffffff";
  const colors = {
    foreground: p.fg, descriptionForeground: p.muted, errorForeground: p.red, focusBorder: p.accent, "widget.border": p.line, "sash.hoverBorder": p.accent,
    "editor.background": p.bg, "editor.foreground": p.fg, "editorLineNumber.foreground": p.muted, "editorLineNumber.activeForeground": p.fg,
    "editorCursor.foreground": p.brand, "editor.selectionBackground": p.sel, "editor.inactiveSelectionBackground": a(p.sel, "99"), "editor.lineHighlightBackground": a(p.bg3, "80"), "editor.lineHighlightBorder": "#00000000",
    "editor.findMatchBackground": a(p.amber, "55"), "editor.findMatchHighlightBackground": a(p.amber, "30"), "editorIndentGuide.background1": p.line, "editorIndentGuide.activeBackground1": p.muted, "editorWhitespace.foreground": p.line, "editorRuler.foreground": p.line,
    "editorError.foreground": p.red, "editorWarning.foreground": p.amber, "editorInfo.foreground": p.brand,
    "editorGutter.addedBackground": p.green, "editorGutter.modifiedBackground": p.brand, "editorGutter.deletedBackground": p.red,
    "diffEditor.insertedTextBackground": a(p.green, "26"), "diffEditor.removedTextBackground": a(p.red, "26"), "diffEditor.insertedLineBackground": a(p.green, "14"), "diffEditor.removedLineBackground": a(p.red, "14"),
    "editorWidget.background": p.bg2, "editorWidget.border": p.line, "editorSuggestWidget.background": p.bg2, "editorSuggestWidget.border": p.line, "editorSuggestWidget.selectedBackground": p.bg3, "editorHoverWidget.background": p.bg2, "editorHoverWidget.border": p.line,
    "sideBar.background": p.bg2, "sideBar.foreground": p.fg2, "sideBar.border": p.line, "sideBarTitle.foreground": p.fg, "sideBarSectionHeader.background": p.bg2, "sideBarSectionHeader.foreground": p.fg, "sideBarSectionHeader.border": p.line,
    "activityBar.background": p.bg2, "activityBar.foreground": p.fg, "activityBar.inactiveForeground": p.muted, "activityBar.border": p.line, "activityBar.activeBorder": p.accent, "activityBarBadge.background": p.brand, "activityBarBadge.foreground": "#ffffff",
    "titleBar.activeBackground": p.bg2, "titleBar.activeForeground": p.fg, "titleBar.inactiveBackground": p.bg2, "titleBar.inactiveForeground": p.muted, "titleBar.border": p.line,
    "commandCenter.background": p.bg, "commandCenter.border": p.line, "commandCenter.foreground": p.fg2,
    "statusBar.background": p.bg2, "statusBar.foreground": p.fg2, "statusBar.border": p.line, "statusBar.noFolderBackground": p.bg2, "statusBar.debuggingBackground": p.amber, "statusBar.debuggingForeground": "#0d0f12", "statusBarItem.hoverBackground": p.bg3, "statusBarItem.remoteBackground": p.bg2, "statusBarItem.remoteForeground": p.fg2,
    "statusBarItem.warningBackground": p.amber, "statusBarItem.warningForeground": dark ? "#0d0f12" : "#ffffff",
    "tab.activeBackground": p.bg, "tab.inactiveBackground": p.bg2, "tab.activeForeground": p.fg, "tab.inactiveForeground": p.muted, "tab.border": p.line, "tab.activeBorderTop": p.accent, "tab.activeBorder": p.bg, "tab.hoverBackground": p.bg3,
    "editorGroupHeader.tabsBackground": p.bg2, "editorGroupHeader.tabsBorder": p.line, "editorGroup.border": p.line,
    "panel.background": p.bg, "panel.border": p.line, "panelTitle.activeBorder": p.accent, "panelTitle.activeForeground": p.fg, "panelTitle.inactiveForeground": p.muted,
    "terminal.background": p.bg, "terminal.foreground": p.fg, "terminalCursor.foreground": p.brand,
    "terminal.ansiBlack": dark ? "#2a2e33" : "#0d0f12", "terminal.ansiRed": p.red, "terminal.ansiGreen": p.green, "terminal.ansiYellow": p.amber, "terminal.ansiBlue": p.syn.keyword, "terminal.ansiMagenta": p.syn.func, "terminal.ansiCyan": p.syn.type, "terminal.ansiWhite": dark ? "#c3c8d0" : "#6b717c",
    "terminal.ansiBrightBlack": p.muted, "terminal.ansiBrightRed": p.red, "terminal.ansiBrightGreen": p.green, "terminal.ansiBrightYellow": p.amber, "terminal.ansiBrightBlue": p.brand, "terminal.ansiBrightMagenta": p.syn.attr, "terminal.ansiBrightCyan": p.syn.type, "terminal.ansiBrightWhite": dark ? "#ffffff" : "#3d434d",
    "button.background": p.accent, "button.foreground": onAccent, "button.hoverBackground": p.fg2, "button.secondaryBackground": p.bg3, "button.secondaryForeground": p.fg, "button.border": "#00000000",
    "input.background": p.bg, "input.border": p.line, "input.foreground": p.fg, "input.placeholderForeground": p.muted, "inputOption.activeBorder": p.accent,
    "dropdown.background": p.bg, "dropdown.border": p.line, "dropdown.foreground": p.fg, "checkbox.background": p.bg, "checkbox.border": p.line,
    "list.activeSelectionBackground": p.bg3, "list.activeSelectionForeground": p.fg, "list.inactiveSelectionBackground": p.bg3, "list.hoverBackground": a(p.bg3, "b3"), "list.focusOutline": p.accent, "list.highlightForeground": p.brand,
    "badge.background": p.bg3, "badge.foreground": p.fg, "progressBar.background": p.brand,
    "scrollbarSlider.background": a(p.muted, "33"), "scrollbarSlider.hoverBackground": a(p.muted, "55"), "scrollbarSlider.activeBackground": a(p.muted, "77"),
    "quickInput.background": p.bg, "quickInputList.focusBackground": p.bg3, "quickInputList.focusForeground": p.fg, "menu.background": p.bg, "menu.foreground": p.fg, "menu.selectionBackground": p.bg3, "menu.selectionForeground": p.fg, "menu.border": p.line,
    "notifications.background": p.bg, "notifications.border": p.line, "notificationCenterHeader.background": p.bg2,
    "textLink.foreground": p.brand, "textLink.activeForeground": p.brand, "textCodeBlock.background": p.bg2,
    "testing.iconPassed": p.green, "testing.iconFailed": p.red,
    "gitDecoration.modifiedResourceForeground": p.brand, "gitDecoration.untrackedResourceForeground": p.green, "gitDecoration.addedResourceForeground": p.green, "gitDecoration.deletedResourceForeground": p.red, "gitDecoration.ignoredResourceForeground": p.muted,
    "keybindingLabel.background": p.bg2, "keybindingLabel.border": p.line, "keybindingLabel.foreground": p.fg,
  };
  const s = p.syn;
  const tokenColors = [
    { scope: ["comment", "punctuation.definition.comment"], settings: { foreground: s.comment, fontStyle: "italic" } },
    { scope: ["keyword", "storage", "storage.type", "keyword.control", "keyword.operator.new", "keyword.operator.expression"], settings: { foreground: s.keyword } },
    { scope: ["string", "string.template", "punctuation.definition.string"], settings: { foreground: s.string } },
    { scope: ["constant.numeric", "constant.language", "constant.character", "support.constant"], settings: { foreground: s.number } },
    { scope: ["entity.name.function", "support.function", "meta.function-call.generic", "variable.function"], settings: { foreground: s.func } },
    { scope: ["entity.name.type", "entity.name.class", "support.class", "support.type", "entity.other.inherited-class"], settings: { foreground: s.type } },
    { scope: ["variable", "meta.definition.variable.name", "variable.other.readwrite"], settings: { foreground: s.variable } },
    { scope: ["variable.other.constant", "variable.other.enummember"], settings: { foreground: s.constant } },
    { scope: ["entity.name.tag"], settings: { foreground: s.tag } },
    { scope: ["entity.other.attribute-name"], settings: { foreground: s.attr } },
    { scope: ["markup.heading", "entity.name.section"], settings: { foreground: s.keyword, fontStyle: "bold" } },
    { scope: ["markup.inserted"], settings: { foreground: p.green } },
    { scope: ["markup.deleted", "invalid"], settings: { foreground: p.red } },
  ];
  return { name, type: p.type, semanticHighlighting: true, colors, tokenColors };
}

mkdirSync(new URL("./media/themes/", import.meta.url), { recursive: true });
for (const [name, p] of Object.entries(PALETTES)) {
  const file = name.toLowerCase().replace(/\s+/g, "-");
  writeFileSync(new URL(`./media/themes/${file}.json`, import.meta.url), JSON.stringify(theme(name, p), null, 2) + "\n");
}
console.log("Themes:", Object.keys(PALETTES).join(", "));
