// Git im Projekt: Status, Unterschiede, Branches, Commit und Push über das lokale `git` (ohne Shell).
// Gepusht wird nie direkt auf main oder master. Ist ein GitHub-Konto verbunden, bekommt git den Schlüssel nur für diesen
// einen Aufruf über Umgebungsvariablen (nicht in der Befehlszeile, nicht in .git/config).
use crate::{files::Root, proc::NoWindow};
use serde::Serialize;
use std::{path::Path, process::Command};
use tauri::State;

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct GitFile { pub path: String, pub status: String }

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct GitStatus {
    pub is_repo: bool,
    pub branch: String,
    pub upstream: String,
    pub ahead: u32,
    pub behind: u32,
    pub files: Vec<GitFile>,
    pub remote: String,
}

const PROTECTED: [&str; 2] = ["main", "master"];

/// Base64 für den Header (ohne zusätzliche Abhängigkeit)
pub fn b64(input: &[u8]) -> String {
    const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::new();
    for chunk in input.chunks(3) {
        let b = [chunk[0], *chunk.get(1).unwrap_or(&0), *chunk.get(2).unwrap_or(&0)];
        let n = (b[0] as u32) << 16 | (b[1] as u32) << 8 | b[2] as u32;
        for i in 0..4 {
            if i <= chunk.len() { out.push(T[(n >> (18 - 6 * i) & 63) as usize] as char); } else { out.push('='); }
        }
    }
    out
}

/// git-Befehl im Ordner. Mit `token` darf git für github.com den Schlüssel benutzen (nur dieser Aufruf).
pub fn git(dir: &Path, args: &[&str], token: Option<&str>) -> Result<String, String> { git_with(dir, args, token, None, &[]) }

/// Wie `git`, mit Eingabe auf stdin und zusätzlichen Umgebungsvariablen (für das Board: hash-object, mktree, commit-tree)
pub fn git_with(dir: &Path, args: &[&str], token: Option<&str>, input: Option<&[u8]>, env: &[(&str, &str)]) -> Result<String, String> {
    use std::{io::Write, process::Stdio};
    let mut cmd = Command::new("git");
    cmd.args(args).current_dir(dir).env("GIT_TERMINAL_PROMPT", "0").no_window();
    for (k, v) in env { cmd.env(k, v); }
    if let Some(t) = token {
        let header = format!("AUTHORIZATION: basic {}", b64(format!("x-access-token:{t}").as_bytes()));
        cmd.env("GIT_CONFIG_COUNT", "1").env("GIT_CONFIG_KEY_0", "http.https://github.com/.extraheader").env("GIT_CONFIG_VALUE_0", header);
    }
    let start = |e: std::io::Error| format!("git konnte nicht gestartet werden: {e}. Ist Git installiert?");
    let out = match input {
        None => cmd.output().map_err(start)?,
        Some(bytes) => {
            let mut child = cmd.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().map_err(start)?;
            child.stdin.take().ok_or("git: keine Eingabe möglich")?.write_all(bytes).map_err(|e| e.to_string())?;
            child.wait_with_output().map_err(|e| e.to_string())?
        }
    };
    if out.status.success() {
        Ok(String::from_utf8_lossy(&out.stdout).into_owned())
    } else {
        let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
        Err(if err.is_empty() { "git ist mit einem Fehler beendet.".into() } else { err })
    }
}

/// Branch-Namen wie git sie erlaubt, ohne Tricks (kein führendes -, keine Leerzeichen, kein ..)
pub fn valid_branch(name: &str) -> bool {
    !name.is_empty() && name.len() <= 100 && !name.starts_with('-') && !name.starts_with('/') && !name.ends_with('/')
        && !name.contains("..") && !name.ends_with(".lock")
        && name.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '/' | '.'))
}

/// Ausgabe von `git status --porcelain=v1 -b` lesen
pub fn parse_status(text: &str) -> GitStatus {
    let mut s = GitStatus { is_repo: true, ..Default::default() };
    for line in text.lines() {
        if let Some(head) = line.strip_prefix("## ") {
            let (names, counts) = head.split_once(" [").unwrap_or((head, ""));
            let (branch, upstream) = names.split_once("...").unwrap_or((names, ""));
            s.branch = branch.trim_start_matches("No commits yet on ").to_string();
            s.upstream = upstream.to_string();
            for part in counts.trim_end_matches(']').split(", ") {
                if let Some(n) = part.strip_prefix("ahead ") { s.ahead = n.parse().unwrap_or(0); }
                if let Some(n) = part.strip_prefix("behind ") { s.behind = n.parse().unwrap_or(0); }
            }
        } else if line.len() > 3 {
            let code = &line[..2];
            let path = line[3..].rsplit(" -> ").next().unwrap_or(&line[3..]).trim_matches('"').to_string();
            let status = match code.trim() {
                "??" => "neu", "A" | "AM" => "hinzugefügt", "D" | " D" => "gelöscht", "R" | "RM" => "umbenannt", _ => "geändert",
            };
            s.files.push(GitFile { path, status: status.into() });
        }
    }
    s
}

fn github_token() -> Option<String> { crate::keys::get("github").ok().flatten() }
pub fn token_for(dir: &Path) -> Option<String> {
    let remote = git(dir, &["remote", "get-url", "origin"], None).unwrap_or_default();
    if remote.contains("github.com") { github_token() } else { None }
}

#[tauri::command]
pub fn git_status(root: State<Root>, dir: String) -> Result<GitStatus, String> {
    let dir = root.project(&dir)?;
    if git(&dir, &["rev-parse", "--is-inside-work-tree"], None).is_err() { return Ok(GitStatus::default()); }
    let mut s = parse_status(&git(&dir, &["status", "--porcelain=v1", "-b", "-uall"], None)?);
    s.remote = git(&dir, &["remote", "get-url", "origin"], None).unwrap_or_default().trim().to_string();
    Ok(s)
}

#[tauri::command]
pub fn git_init(root: State<Root>, dir: String) -> Result<(), String> {
    let dir = root.project(&dir)?;
    git(&dir, &["init", "-b", "main"], None).map(|_| ())
}

/// Unterschiede einer Datei (neue Dateien als ganz hinzugefügt). Höchstens 200 kB.
#[tauri::command]
pub fn git_diff(root: State<Root>, dir: String, path: String) -> Result<String, String> {
    let dir = root.project(&dir)?;
    if path.starts_with('-') || path.contains("..") { return Err("Ungültiger Pfad.".into()); }
    let tracked = git(&dir, &["ls-files", "--error-unmatch", "--", &path], None).is_ok();
    let has_head = git(&dir, &["rev-parse", "--verify", "HEAD"], None).is_ok();
    let mut out = if tracked && has_head {
        git(&dir, &["diff", "HEAD", "--", &path], None)?
    } else {
        let text = std::fs::read_to_string(dir.join(&path)).unwrap_or_else(|_| "(keine Textdatei)".into());
        text.lines().map(|l| format!("+{l}\n")).collect()
    };
    out.truncate(out.floor_char_boundary(200_000));
    Ok(out)
}

/// Stand einer Datei im letzten Commit (für «alt ↔ neu» im Editor). Neue Dateien: leer.
#[tauri::command]
pub fn git_show_head(root: State<Root>, dir: String, path: String) -> Result<String, String> {
    let dir = root.project(&dir)?;
    if path.starts_with('-') || path.contains("..") || path.starts_with('/') { return Err("Ungültiger Pfad.".into()); }
    if git(&dir, &["rev-parse", "--verify", "HEAD"], None).is_err() { return Err("Noch kein Commit in diesem Projekt.".into()); }
    let path = path.replace('\\', "/");
    Ok(git(&dir, &["show", &format!("HEAD:{path}")], None).unwrap_or_default())
}

/// Kurzfassung aller Änderungen für den KI-Vorschlag einer Commit-Nachricht (höchstens 30 kB)
#[tauri::command]
pub fn git_diff_summary(root: State<Root>, dir: String) -> Result<String, String> {
    let dir = root.project(&dir)?;
    let stat = git(&dir, &["status", "--short", "-uall"], None)?;
    let mut diff = git(&dir, &["diff", "HEAD"], None).unwrap_or_default();
    diff.truncate(diff.floor_char_boundary(30_000));
    Ok(format!("{stat}\n{diff}"))
}

#[tauri::command]
pub fn git_branches(root: State<Root>, dir: String) -> Result<Vec<String>, String> {
    let dir = root.project(&dir)?;
    Ok(git(&dir, &["branch", "--format=%(refname:short)"], None)?.lines().map(String::from).collect())
}

#[tauri::command]
pub fn git_switch(root: State<Root>, dir: String, name: String, create: bool) -> Result<(), String> {
    let dir = root.project(&dir)?;
    if !valid_branch(&name) { return Err("Ungültiger Branch-Name. Erlaubt: Buchstaben, Ziffern, - _ / .".into()); }
    let args: Vec<&str> = if create { vec!["switch", "-c", &name] } else { vec!["switch", &name] };
    git(&dir, &args, None).map(|_| ())
}

/// Alles hinzufügen und committen
#[tauri::command]
pub fn git_commit(root: State<Root>, dir: String, message: String) -> Result<String, String> {
    let dir = root.project(&dir)?;
    let msg = message.trim();
    if msg.is_empty() { return Err("Die Commit-Nachricht fehlt.".into()); }
    git(&dir, &["add", "-A"], None)?;
    git(&dir, &["commit", "-m", msg], None).map_err(|e| if e.contains("user.email") || e.contains("Please tell me who you are") {
        "Git kennt deinen Namen noch nicht. Im Terminal einmal: git config --global user.name \"Dein Name\" und git config --global user.email \"du@beispiel.ch\"".to_string()
    } else { e })
}

/// Aktuellen Branch zu origin pushen. Nie direkt auf main oder master.
#[tauri::command]
pub fn git_push(root: State<Root>, dir: String) -> Result<String, String> {
    let dir = root.project(&dir)?;
    let branch = git(&dir, &["rev-parse", "--abbrev-ref", "HEAD"], None)?.trim().to_string();
    if PROTECTED.contains(&branch.as_str()) {
        return Err(format!("Auf «{branch}» wird nicht direkt gepusht. Leg zuerst einen eigenen Branch an."));
    }
    let token = token_for(&dir);
    git(&dir, &["push", "-u", "origin", "HEAD"], token.as_deref()).map(|_| branch)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn base64_like_the_standard() {
        assert_eq!(b64(b"x-access-token:abc"), "eC1hY2Nlc3MtdG9rZW46YWJj");
        assert_eq!(b64(b"a"), "YQ==");
        assert_eq!(b64(b"ab"), "YWI=");
    }

    #[test]
    fn branch_names() {
        assert!(valid_branch("lenzo/login-seite"));
        assert!(!valid_branch("--force"));
        assert!(!valid_branch("a..b"));
        assert!(!valid_branch("mit leerzeichen"));
        assert!(!valid_branch(""));
    }

    #[test]
    fn real_repo_status_commit_and_branch() {
        let dir = std::env::temp_dir().join(format!("lenzo-git-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        git(&dir, &["init", "-b", "main"], None).unwrap();
        std::fs::write(dir.join("a.txt"), "hallo\n").unwrap();
        let s = parse_status(&git(&dir, &["status", "--porcelain=v1", "-b", "-uall"], None).unwrap());
        assert_eq!(s.branch, "main");
        assert_eq!(s.files[0].status, "neu");
        git(&dir, &["add", "-A"], None).unwrap();
        git(&dir, &["-c", "user.name=Test", "-c", "user.email=t@t.ch", "commit", "-m", "Erster Stand"], Some("geheim")).unwrap();
        git(&dir, &["switch", "-c", "lenzo/test"], None).unwrap();
        let s = parse_status(&git(&dir, &["status", "--porcelain=v1", "-b"], None).unwrap());
        assert_eq!((s.branch.as_str(), s.files.len()), ("lenzo/test", 0));
        // Der Schlüssel landet nicht in der Konfiguration des Repos
        assert!(!std::fs::read_to_string(dir.join(".git/config")).unwrap().contains("extraheader"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn reads_status() {
        let s = parse_status("## lenzo/login...origin/lenzo/login [ahead 2, behind 1]\n M src/app.ts\n?? neu.txt\nR  alt.ts -> neu.ts\n D weg.md\n");
        assert_eq!((s.branch.as_str(), s.upstream.as_str(), s.ahead, s.behind), ("lenzo/login", "origin/lenzo/login", 2, 1));
        let f: Vec<_> = s.files.iter().map(|f| (f.path.as_str(), f.status.as_str())).collect();
        assert_eq!(f, [("src/app.ts", "geändert"), ("neu.txt", "neu"), ("neu.ts", "umbenannt"), ("weg.md", "gelöscht")]);
        assert_eq!(parse_status("## No commits yet on main\n").branch, "main");
    }
}
