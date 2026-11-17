// Icon und Farbe für Dateien und Ordner im Code-Tab, nach Name und Endung
import {
  Atom, BookOpen, Braces, Database, File, FileCode, FileCog, FileImage, FileJson, FileLock, FileSpreadsheet, FileTerminal, FileText, FileType,
  Folder, FolderCog, FolderGit2, FolderLock, FolderOpen, Hash, Package, Palette, type LucideIcon,
} from "lucide-react";

export interface FileIcon { icon: LucideIcon; color: string }

const C = { blue: "#5ea2ef", yellow: "#e5c15c", green: "#6cc28a", orange: "#e8935a", violet: "#a98bef", pink: "#e57fa8", teal: "#4fc1c0", red: "#e06c6c", gray: "var(--muted)" };

const BY_NAME: Record<string, FileIcon> = {
  "package.json": { icon: Package, color: C.green },
  "package-lock.json": { icon: FileLock, color: C.gray },
  "cargo.toml": { icon: Package, color: C.orange },
  "cargo.lock": { icon: FileLock, color: C.gray },
  "readme.md": { icon: BookOpen, color: C.blue },
  ".gitignore": { icon: FileCog, color: C.orange },
  ".env": { icon: FileLock, color: C.yellow },
  "dockerfile": { icon: FileCog, color: C.blue },
};

const BY_EXT: Record<string, FileIcon> = {
  ts: { icon: FileCode, color: C.blue }, mts: { icon: FileCode, color: C.blue },
  tsx: { icon: Atom, color: C.teal }, jsx: { icon: Atom, color: C.teal },
  js: { icon: FileCode, color: C.yellow }, mjs: { icon: FileCode, color: C.yellow }, cjs: { icon: FileCode, color: C.yellow },
  rs: { icon: FileCode, color: C.orange }, py: { icon: FileCode, color: C.blue }, go: { icon: FileCode, color: C.teal },
  java: { icon: FileCode, color: C.red }, swift: { icon: FileCode, color: C.orange }, php: { icon: FileCode, color: C.violet },
  html: { icon: FileCode, color: C.orange }, vue: { icon: FileCode, color: C.green }, svelte: { icon: FileCode, color: C.orange },
  css: { icon: Hash, color: C.violet }, scss: { icon: Hash, color: C.pink },
  json: { icon: FileJson, color: C.yellow }, toml: { icon: Braces, color: C.gray }, yaml: { icon: Braces, color: C.pink }, yml: { icon: Braces, color: C.pink },
  md: { icon: FileText, color: C.blue }, mdx: { icon: FileText, color: C.blue }, txt: { icon: FileText, color: C.gray },
  png: { icon: FileImage, color: C.violet }, jpg: { icon: FileImage, color: C.violet }, jpeg: { icon: FileImage, color: C.violet },
  gif: { icon: FileImage, color: C.violet }, webp: { icon: FileImage, color: C.violet }, ico: { icon: FileImage, color: C.violet },
  svg: { icon: Palette, color: C.orange },
  woff: { icon: FileType, color: C.gray }, woff2: { icon: FileType, color: C.gray }, ttf: { icon: FileType, color: C.gray },
  csv: { icon: FileSpreadsheet, color: C.green }, sql: { icon: Database, color: C.teal }, db: { icon: Database, color: C.teal },
  sh: { icon: FileTerminal, color: C.green }, ps1: { icon: FileTerminal, color: C.blue }, lock: { icon: FileLock, color: C.gray },
};

const SPECIAL_DIRS: Record<string, FileIcon> = {
  ".git": { icon: FolderGit2, color: C.orange }, ".github": { icon: FolderGit2, color: C.gray },
  ".lenzo": { icon: FolderCog, color: "var(--accent)" }, ".claude": { icon: FolderCog, color: "var(--accent)" }, ".vscode": { icon: FolderCog, color: C.blue },
  node_modules: { icon: FolderLock, color: C.gray }, target: { icon: FolderLock, color: C.gray }, dist: { icon: FolderLock, color: C.gray },
};

export function fileIcon(name: string): FileIcon {
  const n = name.toLowerCase();
  if (BY_NAME[n]) return BY_NAME[n];
  if (n.startsWith(".env")) return BY_NAME[".env"];
  const ext = n.includes(".") ? n.slice(n.lastIndexOf(".") + 1) : "";
  return BY_EXT[ext] ?? { icon: File, color: C.gray };
}

export function folderIcon(name: string, open: boolean): FileIcon {
  return SPECIAL_DIRS[name.toLowerCase()] ?? { icon: open ? FolderOpen : Folder, color: "var(--accent)" };
}
