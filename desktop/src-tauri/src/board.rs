// Gemeinsames Board eines Projekts (ProjectBoard.tsx, Regeln in board.ts). Ein Ticket ist eine Markdown-Datei in
// .lenzo/board/. Geteilt wird über eine eigene Referenz «refs/lenzo/board» auf origin, ohne den Arbeitsordner, den Index
// oder den aktuellen Branch anzufassen: die Dateien kommen mit hash-object/mktree/commit-tree direkt in einen Commit, und
// nur diese Referenz wird gepusht (nie main). Weil sie kein Branch ist, startet sie keine CI und kein Vercel-Deploy, und
// GitHub schlägt keinen Pull Request vor. Lokal steht .lenzo/board/ in .git/info/exclude, damit Agenten-Commits es nicht
// mitnehmen.
use crate::{files::Root, git::{git, git_with, token_for}};
use serde::Serialize;
use std::{collections::HashMap, fs, path::{Path, PathBuf}};
use tauri::State;

const DIR: &str = ".lenzo/board";
const SHARED: &str = "refs/lenzo/board";
const TRACK: &str = "refs/lenzo/origin-board";
/// Meldungen von git auf Englisch, damit wir sie erkennen (sonst übersetzt git sie je nach Sprache des Systems)
const C: [(&str, &str); 1] = [("LC_ALL", "C")];
const MAX_FILE: usize = 200_000;
const MAX_FILES: usize = 2_000;

/// Nur einfache Namen wie «MEN-12.md»: keine Ordner, keine versteckten Dateien
fn valid(name: &str) -> bool {
    name.len() <= 80 && name.ends_with(".md") && !name.starts_with(['.', '-'])
        && name.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
}

fn board_dir(dir: &Path) -> PathBuf { dir.join(DIR) }
fn is_repo(dir: &Path) -> bool { git(dir, &["rev-parse", "--is-inside-work-tree"], None).is_ok() }

/// Etwas lokal von git ausnehmen (info/exclude, wird nicht committet)
pub(crate) fn exclude(dir: &Path, what: &str, why: &str) {
    if !is_repo(dir) { return; }
    let Ok(rel) = git(dir, &["rev-parse", "--git-path", "info/exclude"], None) else { return };
    let path = dir.join(rel.trim());
    let text = fs::read_to_string(&path).unwrap_or_default();
    if text.lines().any(|l| l.trim() == what) { return; }
    if let Some(parent) = path.parent() { let _ = fs::create_dir_all(parent); }
    let sep = if text.is_empty() || text.ends_with('\n') { "" } else { "\n" };
    let _ = fs::write(&path, format!("{text}{sep}# {why}\n{what}\n"));
}
fn exclude_board(dir: &Path) { exclude(dir, ".lenzo/board/", "Board von Lenzo (wird über refs/lenzo/board geteilt)"); }

#[tauri::command]
pub fn board_read(root: State<Root>, dir: String) -> Result<HashMap<String, String>, String> {
    let dir = root.project(&dir)?;
    let mut out = HashMap::new();
    let Ok(list) = fs::read_dir(board_dir(&dir)) else { return Ok(out) };
    for e in list.filter_map(|e| e.ok()).take(MAX_FILES) {
        let name = e.file_name().to_string_lossy().into_owned();
        if !valid(&name) { continue; }
        if let Ok(text) = fs::read_to_string(e.path()) { if text.len() <= MAX_FILE { out.insert(name, text); } }
    }
    Ok(out)
}

#[tauri::command]
pub fn board_write(root: State<Root>, dir: String, name: String, content: String) -> Result<(), String> {
    let dir = root.project(&dir)?;
    if !valid(&name) { return Err("Ungültiger Name für ein Ticket.".into()); }
    if content.len() > MAX_FILE { return Err("Das Ticket ist zu gross.".into()); }
    fs::create_dir_all(board_dir(&dir)).map_err(|e| e.to_string())?;
    exclude_board(&dir);
    fs::write(board_dir(&dir).join(name), content).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn board_remove(root: State<Root>, dir: String, name: String) -> Result<(), String> {
    let dir = root.project(&dir)?;
    if !valid(&name) { return Err("Ungültiger Name für ein Ticket.".into()); }
    match fs::remove_file(board_dir(&dir).join(name)) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
        _ => Ok(()),
    }
}

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct BoardRemote {
    /// Gibt es ein origin zum Teilen?
    pub remote: bool,
    /// Letzter bekannter Stand von refs/lenzo/board ("" = noch nie geteilt)
    pub head: String,
    pub files: HashMap<String, String>,
}

fn files_at(dir: &Path, head: &str) -> HashMap<String, String> {
    let mut out = HashMap::new();
    let Ok(list) = git(dir, &["ls-tree", "--name-only", head], None) else { return out };
    for name in list.lines().filter(|n| valid(n)).take(MAX_FILES) {
        if let Ok(text) = git(dir, &["show", &format!("{head}:{name}")], None) { if text.len() <= MAX_FILE { out.insert(name.to_string(), text); } }
    }
    out
}

/// Stand des Boards auf origin. Mit `fetch` zuerst holen (Netz), sonst der zuletzt geholte Stand.
fn remote_at(dir: &Path, fetch: bool) -> Result<BoardRemote, String> {
    if !is_repo(dir) || git(dir, &["remote", "get-url", "origin"], None).is_err() { return Ok(BoardRemote::default()); }
    if fetch {
        let token = token_for(dir);
        if let Err(e) = git_with(dir, &["fetch", "--no-tags", "origin", &format!("+{SHARED}:{TRACK}")], token.as_deref(), None, &C) {
            // Noch nie geteilt: die Referenz gibt es auf origin nicht
            if e.to_lowercase().contains("couldn't find remote ref") {
                let _ = git(dir, &["update-ref", "-d", TRACK], None);
                return Ok(BoardRemote { remote: true, ..Default::default() });
            }
            return Err(format!("Board konnte nicht geholt werden: {e}"));
        }
    }
    let head = git(dir, &["rev-parse", "--verify", "-q", &format!("{TRACK}^{{commit}}")], None).map(|s| s.trim().to_string()).unwrap_or_default();
    let files = if head.is_empty() { HashMap::new() } else { files_at(dir, &head) };
    Ok(BoardRemote { remote: true, head, files })
}

#[tauri::command]
pub fn board_remote(root: State<Root>, dir: String, fetch: bool) -> Result<BoardRemote, String> { remote_at(&root.project(&dir)?, fetch) }

/// Das zusammengeführte Board als neuen Commit auf origin bringen. `parent` ist der Stand, auf dem das Zusammenführen
/// beruht. Hat inzwischen jemand anderes geteilt, lehnt origin ab (kein Erzwingen): dann holt die Oberfläche neu und
/// versucht es noch einmal.
fn publish_at(dir: &Path, files: &HashMap<String, String>, parent: &str) -> Result<String, String> {
    if !is_repo(dir) { return Err("Dieses Projekt ist kein Git-Repository.".into()); }
    let mut names: Vec<&String> = files.keys().filter(|n| valid(n)).collect();
    names.sort();
    let mut listing = String::new();
    for name in names {
        let sha = git_with(dir, &["hash-object", "-w", "--stdin"], None, Some(files[name].as_bytes()), &[])?;
        listing.push_str(&format!("100644 blob {}\t{name}\n", sha.trim()));
    }
    let tree = git_with(dir, &["mktree"], None, Some(listing.as_bytes()), &[])?.trim().to_string();
    if !parent.is_empty() {
        let old = git(dir, &["rev-parse", &format!("{parent}^{{tree}}")], None).unwrap_or_default();
        if old.trim() == tree { return Ok(parent.to_string()); }
    }
    // Ohne eingerichteten Namen in git trotzdem committen können
    let name = git(dir, &["config", "user.name"], None).unwrap_or_default();
    let email = git(dir, &["config", "user.email"], None).unwrap_or_default();
    let mut env: Vec<(&str, &str)> = vec![];
    if name.trim().is_empty() { env.extend([("GIT_AUTHOR_NAME", "Lenzo"), ("GIT_COMMITTER_NAME", "Lenzo")]); }
    if email.trim().is_empty() { env.extend([("GIT_AUTHOR_EMAIL", "lenzo@localhost"), ("GIT_COMMITTER_EMAIL", "lenzo@localhost")]); }
    let mut args = vec!["commit-tree", tree.as_str(), "-m", "Board"];
    if !parent.is_empty() { args.extend(["-p", parent]); }
    let commit = git_with(dir, &args, None, None, &env)?.trim().to_string();
    let token = token_for(dir);
    git_with(dir, &["push", "origin", &format!("{commit}:{SHARED}")], token.as_deref(), None, &C).map_err(|e| {
        if e.contains("rejected") || e.contains("non-fast-forward") || e.contains("fetch first") { "inzwischen-geaendert".to_string() } else { format!("Board konnte nicht geteilt werden: {e}") }
    })?;
    let _ = git(dir, &["update-ref", TRACK, &commit], None);
    Ok(commit)
}

#[tauri::command]
pub fn board_publish(root: State<Root>, dir: String, files: HashMap<String, String>, parent: String) -> Result<String, String> {
    publish_at(&root.project(&dir)?, &files, &parent)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_plain_ticket_names() {
        assert!(valid("MEN-12.md"));
        assert!(valid("T-1.md"));
        assert!(!valid("../x.md"));
        assert!(!valid("a/b.md"));
        assert!(!valid(".hidden.md"));
        assert!(!valid("-x.md"));
        assert!(!valid("MEN 12.md"));
        assert!(!valid("MEN-12.txt"));
    }

    fn run(dir: &Path, args: &[&str]) { git(dir, args, None).unwrap(); }

    #[test]
    fn share_get_and_refuse_stale_without_touching_the_work_tree() {
        let base = std::env::temp_dir().join(format!("lenzo-board-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let (origin, a, b) = (base.join("origin.git"), base.join("a"), base.join("b"));
        for d in [&a, &b] { fs::create_dir_all(d).unwrap(); }
        run(&base, &["init", "-q", "--bare", origin.to_str().unwrap()]);
        for d in [&a, &b] {
            run(d, &["init", "-q", "-b", "main"]);
            run(d, &["remote", "add", "origin", origin.to_str().unwrap()]);
            run(d, &["config", "user.name", "T"]);
            run(d, &["config", "user.email", "t@t"]);
        }
        fs::write(a.join("app.txt"), "code").unwrap();

        // Noch nie geteilt: leer, aber mit origin
        let r = remote_at(&a, true).unwrap();
        assert!(r.remote && r.head.is_empty() && r.files.is_empty());

        let files = HashMap::from([("T-1.md".to_string(), "---\ntyp: ticket\n---\n".to_string())]);
        let head = publish_at(&a, &files, "").unwrap();
        assert!(!head.is_empty());
        // Nochmals dasselbe: kein neuer Commit
        assert_eq!(publish_at(&a, &files, &head).unwrap(), head);

        // Der andere sieht es
        let rb = remote_at(&b, true).unwrap();
        assert_eq!(rb.head, head);
        assert_eq!(rb.files.get("T-1.md").map(String::as_str), Some("---\ntyp: ticket\n---\n"));

        // B teilt weiter, A teilt danach auf dem alten Stand: wird abgelehnt
        let more = HashMap::from([("T-1.md".to_string(), "b".to_string())]);
        publish_at(&b, &more, &rb.head).unwrap();
        let stale = HashMap::from([("T-1.md".to_string(), "a".to_string())]);
        assert_eq!(publish_at(&a, &stale, &head).unwrap_err(), "inzwischen-geaendert");

        // Kein Branch auf origin, Arbeitsordner unverändert
        assert_eq!(git(&a, &["ls-remote", "--heads", "origin"], None).unwrap().trim(), "");
        assert_eq!(git(&a, &["status", "--porcelain"], None).unwrap().trim(), "?? app.txt");
        exclude_board(&a);
        fs::create_dir_all(a.join(DIR)).unwrap();
        fs::write(a.join(DIR).join("T-1.md"), "x").unwrap();
        assert_eq!(git(&a, &["status", "--porcelain", "-uall"], None).unwrap().trim(), "?? app.txt");
        let _ = fs::remove_dir_all(&base);
    }
}
