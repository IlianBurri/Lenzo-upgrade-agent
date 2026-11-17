// Vorhandene Claude-Skills finden (~/.claude/skills und Skills aus Plugins) und einzelne davon ins Projekt legen.
// Gelesen wird nur der Kopf der SKILL.md; beim Installieren kommt der ganze Skill-Ordner mit (Skripte, Vorlagen).
use crate::files::Root;
use serde::Serialize;
use std::{fs, io, path::{Path, PathBuf}};
use tauri::{AppHandle, Manager, State};

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ClaudeSkill {
    pub name: String,
    pub description: String,
    /// "Deine Skills" oder der Name des Plugins
    pub origin: String,
    /// Ordner mit der SKILL.md
    pub path: String,
}

fn claude_dir(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().home_dir().map_err(|e| e.to_string())?.join(".claude"))
}

/// name und description aus dem YAML-Kopf. Mehrzeilige Werte (> oder |) werden zu einer Zeile.
pub fn front_matter(text: &str) -> (Option<String>, Option<String>) {
    let mut lines = text.lines();
    if lines.next().map(str::trim) != Some("---") { return (None, None); }
    let (mut name, mut desc) = (None, None);
    let mut current: Option<&str> = None;
    let mut block = String::new();
    let finish = |key: Option<&str>, block: &mut String, name: &mut Option<String>, desc: &mut Option<String>| {
        let v = block.trim().to_string();
        if !v.is_empty() {
            match key { Some("name") => *name = Some(v), Some("description") => *desc = Some(v), _ => {} }
        }
        block.clear();
    };
    for line in lines {
        if line.trim() == "---" { break; }
        let indented = line.starts_with(' ') || line.starts_with('\t');
        if indented && current.is_some() { block.push(' '); block.push_str(line.trim()); continue; }
        finish(current, &mut block, &mut name, &mut desc);
        current = None;
        if let Some((k, v)) = line.split_once(':') {
            let key = k.trim();
            if key == "name" || key == "description" {
                current = Some(if key == "name" { "name" } else { "description" });
                let v = v.trim();
                if !matches!(v, ">" | "|" | ">-" | "|-") { block.push_str(v.trim_matches(|c| c == '"' || c == '\'')); }
            }
        }
    }
    finish(current, &mut block, &mut name, &mut desc);
    (name, desc)
}

fn walk(dir: &Path, depth: u8, out: &mut Vec<PathBuf>) {
    if depth == 0 || out.len() >= 2000 { return; }
    let Ok(entries) = fs::read_dir(dir) else { return };
    for e in entries.flatten() {
        let p = e.path();
        let Ok(kind) = e.file_type() else { continue };
        if kind.is_dir() {
            if !matches!(e.file_name().to_str(), Some("node_modules" | ".git")) { walk(&p, depth - 1, out); }
        } else if e.file_name() == "SKILL.md" {
            out.push(p);
        }
    }
}

fn origin_of(skill_dir: &Path, own: &Path) -> String {
    if skill_dir.starts_with(own) { return "Deine Skills".into(); }
    // .../<plugin>/skills/<skill>/ → Name des Plugins
    let parts: Vec<_> = skill_dir.components().map(|c| c.as_os_str().to_string_lossy().into_owned()).collect();
    match parts.iter().rposition(|c| c == "skills") {
        Some(i) if i > 0 => parts[i - 1].clone(),
        _ => "Plugin".into(),
    }
}

#[tauri::command]
pub fn claude_skills(app: AppHandle) -> Result<Vec<ClaudeSkill>, String> {
    let base = claude_dir(&app)?;
    let own = base.join("skills");
    let mut files = Vec::new();
    walk(&own, 3, &mut files);
    walk(&base.join("plugins"), 9, &mut files);
    let mut out: Vec<ClaudeSkill> = files.iter().filter_map(|f| {
        let dir = f.parent()?;
        let head: String = fs::read_to_string(f).ok()?.chars().take(4000).collect();
        let (name, desc) = front_matter(&head);
        let name = name.unwrap_or_else(|| dir.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default());
        Some(ClaudeSkill { name, description: desc.unwrap_or_default(), origin: origin_of(dir, &own), path: dir.to_string_lossy().into_owned() })
    }).collect();
    out.sort_by(|a, b| (a.origin != "Deine Skills").cmp(&(b.origin != "Deine Skills")).then(a.origin.cmp(&b.origin)).then(a.name.cmp(&b.name)));
    out.dedup_by(|a, b| a.name == b.name && a.origin == b.origin);
    Ok(out)
}

fn copy_dir(from: &Path, to: &Path, budget: &mut u64) -> io::Result<()> {
    fs::create_dir_all(to)?;
    for e in fs::read_dir(from)? {
        let e = e?;
        let kind = e.file_type()?;
        let target = to.join(e.file_name());
        if kind.is_dir() { copy_dir(&e.path(), &target, budget)?; }
        else if kind.is_file() {
            let len = e.metadata()?.len();
            if len > *budget { return Err(io::Error::other("Der Skill-Ordner ist grösser als 20 MB.")); }
            *budget -= len;
            fs::copy(e.path(), target)?;
        }
    }
    Ok(())
}

/// Ordnername im Projekt: Kleinbuchstaben, Ziffern und Bindestriche
pub fn safe_id(id: &str) -> Option<String> {
    let s: String = id.to_lowercase().chars().map(|c| if c.is_ascii_alphanumeric() { c } else { '-' }).collect();
    let s = s.trim_matches('-').chars().take(64).collect::<String>();
    (!s.is_empty()).then_some(s)
}

/// Legt einen vorhandenen Claude-Skill (ganzer Ordner) als .claude/skills/<id> ins geöffnete Projekt
#[tauri::command]
pub fn install_claude_skill(app: AppHandle, root: State<Root>, dir: String, src: String, id: String) -> Result<(), String> {
    let base = claude_dir(&app)?.canonicalize().map_err(|e| e.to_string())?;
    let src = PathBuf::from(src).canonicalize().map_err(|e| e.to_string())?;
    if !src.starts_with(&base) || !src.join("SKILL.md").is_file() {
        return Err("Das ist kein Claude-Skill aus ~/.claude.".into());
    }
    let id = safe_id(&id).ok_or("Ungültiger Name des Skills.")?;
    let dest = root.project(&dir)?.join(".claude").join("skills").join(id);
    if dest.exists() { fs::remove_dir_all(&dest).map_err(|e| e.to_string())?; }
    copy_dir(&src, &dest, &mut 20_000_000).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_front_matter() {
        let (n, d) = front_matter("---\nname: user-research\ndescription: Plan and run research.\n---\n# X");
        assert_eq!(n.as_deref(), Some("user-research"));
        assert_eq!(d.as_deref(), Some("Plan and run research."));
        let (n, d) = front_matter("---\nname: \"x\"\ndescription: >\n  zwei\n  Zeilen\nother: 1\n---\n");
        assert_eq!(n.as_deref(), Some("x"));
        assert_eq!(d.as_deref(), Some("zwei Zeilen"));
        assert_eq!(front_matter("# ohne Kopf"), (None, None));
    }

    #[test]
    fn origin_and_ids() {
        let own = Path::new("/h/.claude/skills");
        assert_eq!(origin_of(Path::new("/h/.claude/skills/tofu"), own), "Deine Skills");
        assert_eq!(origin_of(Path::new("/h/.claude/plugins/x/searchfit-seo/skills/broken-links"), own), "searchfit-seo");
        assert_eq!(safe_id("../Böse Skill"), Some("b-se-skill".into()));
        assert_eq!(safe_id("///"), None);
    }
}
