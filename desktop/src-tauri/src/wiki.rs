// «Wissen»: dein persönliches Wiki und deine Planung, wie Obsidian. Alles liegt als Markdown in einem Ordner auf deinem
// Rechner (Standard: ~/Lenzo Wissen), lesbar auch ohne Lenzo und mit Git oder einem Cloud-Ordner sicherbar.
// Bilder und Dateien liegen in _anhaenge/, Gelöschtes kommt in .papierkorb/. Nichts geht an lenzo.fun oder ins Team.
use serde::Serialize;
use serde_json::json;
use std::{
    fs,
    path::{Component, Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Manager};

pub const ATTACH: &str = "_anhaenge";
const TRASH: &str = ".papierkorb";
const MAX_ASSET: u64 = 15_000_000;

fn config(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join("wissen.json"))
}

const WELCOME: &str = "# Willkommen in deinem Wissen\n\nHier sammelst du Notizen, Pläne und Entscheidungen zu deinen Projekten. Alles liegt als Markdown-Datei in diesem Ordner, du kannst es auch ohne Lenzo lesen.\n\n- Tippe `/` für Überschriften, Listen, Tabellen, Bilder und mehr.\n- Verlinke Seiten mit `[[Seitenname]]`.\n- Bilder und Dateien einfach ins Fenster ziehen.\n";

/// Ordner des Wissens (legt ihn beim ersten Mal mit einer Startseite an)
pub fn root(app: &AppHandle) -> Result<PathBuf, String> {
    let saved = config(app).ok().and_then(|p| fs::read_to_string(p).ok())
        .and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok())
        .and_then(|v| v["root"].as_str().map(PathBuf::from));
    let dir = match saved {
        Some(d) => d,
        None => app.path().home_dir().map_err(|e| e.to_string())?.join("Lenzo Wissen"),
    };
    if !dir.exists() {
        fs::create_dir_all(dir.join(ATTACH)).map_err(|e| format!("Ordner für das Wissen konnte nicht angelegt werden: {e}"))?;
        fs::write(dir.join("Start.md"), WELCOME).map_err(|e| e.to_string())?;
    }
    Ok(dir)
}

/// Pfad im Wissen: nur relativ, ohne «..», ohne versteckte Ordner (ausser dem Papierkorb intern)
pub fn safe_join(root: &Path, rel: &str) -> Result<PathBuf, String> {
    let rel = rel.trim().replace('\\', "/");
    let p = Path::new(rel.trim_start_matches("./"));
    if rel.is_empty() || p.is_absolute() || rel.len() > 400 { return Err("Ungültiger Pfad.".into()); }
    for c in p.components() {
        match c {
            Component::Normal(s) if !s.to_string_lossy().starts_with('.') => {}
            _ => return Err("Ungültiger Pfad.".into()),
        }
    }
    Ok(root.join(p))
}

#[tauri::command]
pub fn wiki_root(app: AppHandle) -> Result<String, String> { Ok(root(&app)?.to_string_lossy().into_owned()) }

#[tauri::command]
pub fn wiki_set_root(app: AppHandle, path: String) -> Result<String, String> {
    let dir = PathBuf::from(&path);
    if !dir.is_dir() { return Err("Diesen Ordner gibt es nicht.".into()); }
    let cfg = config(&app)?;
    fs::create_dir_all(cfg.parent().ok_or("Kein App-Ordner.")?).map_err(|e| e.to_string())?;
    fs::write(cfg, json!({ "root": dir }).to_string()).map_err(|e| e.to_string())?;
    Ok(root(&app)?.to_string_lossy().into_owned())
}

#[derive(Serialize, Debug, PartialEq)]
pub struct WikiEntry { pub path: String, pub dir: bool, pub modified: u64 }

pub fn tree(base: &Path) -> Vec<WikiEntry> {
    let mut out = Vec::new();
    let mut stack = vec![base.to_path_buf()];
    while let Some(d) = stack.pop() {
        let Ok(entries) = fs::read_dir(&d) else { continue };
        for e in entries.flatten() {
            let name = e.file_name().to_string_lossy().into_owned();
            if name.starts_with('.') || name == ATTACH || name == "node_modules" { continue; }
            let path = e.path();
            let rel = path.strip_prefix(base).map(|r| r.to_string_lossy().replace('\\', "/")).unwrap_or(name.clone());
            let modified = e.metadata().and_then(|m| m.modified()).ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_secs()).unwrap_or(0);
            let Ok(kind) = e.file_type() else { continue };
            if kind.is_dir() { out.push(WikiEntry { path: rel, dir: true, modified }); stack.push(path); }
            else if name.to_lowercase().ends_with(".md") { out.push(WikiEntry { path: rel, dir: false, modified }); }
        }
    }
    out.sort_by(|a, b| a.path.to_lowercase().cmp(&b.path.to_lowercase()));
    out
}

#[tauri::command]
pub fn wiki_tree(app: AppHandle) -> Result<Vec<WikiEntry>, String> { Ok(tree(&root(&app)?)) }

#[tauri::command]
pub fn wiki_read(app: AppHandle, path: String) -> Result<String, String> {
    fs::read_to_string(safe_join(&root(&app)?, &path)?).map_err(|_| "Seite nicht gefunden.".into())
}

#[tauri::command]
pub fn wiki_write(app: AppHandle, path: String, content: String) -> Result<(), String> {
    if !path.to_lowercase().ends_with(".md") { return Err("Seiten sind .md-Dateien.".into()); }
    let p = safe_join(&root(&app)?, &path)?;
    if let Some(parent) = p.parent() { fs::create_dir_all(parent).map_err(|e| e.to_string())?; }
    fs::write(p, content).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn wiki_mkdir(app: AppHandle, path: String) -> Result<(), String> {
    fs::create_dir_all(safe_join(&root(&app)?, &path)?).map_err(|e| e.to_string())
}

/// Umbenennen oder verschieben (Seite oder Ordner). Gibt es das Ziel schon, bleibt alles, wie es ist.
#[tauri::command]
pub fn wiki_move(app: AppHandle, from: String, to: String) -> Result<(), String> {
    let base = root(&app)?;
    let (a, b) = (safe_join(&base, &from)?, safe_join(&base, &to)?);
    if b.exists() { return Err("Dort gibt es schon eine Seite mit diesem Namen.".into()); }
    if let Some(parent) = b.parent() { fs::create_dir_all(parent).map_err(|e| e.to_string())?; }
    fs::rename(a, b).map_err(|e| e.to_string())
}

/// Löschen heisst: in den Papierkorb des Wissens (lässt sich von Hand zurückholen)
pub fn trash(base: &Path, rel: &str) -> Result<PathBuf, String> {
    let src = safe_join(base, rel)?;
    if !src.exists() { return Err("Gibt es nicht.".into()); }
    let stamp = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let name = src.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let dst = base.join(TRASH).join(format!("{stamp}-{name}"));
    fs::create_dir_all(base.join(TRASH)).map_err(|e| e.to_string())?;
    fs::rename(&src, &dst).map_err(|e| e.to_string())?;
    Ok(dst)
}

#[tauri::command]
pub fn wiki_trash(app: AppHandle, path: String) -> Result<(), String> { trash(&root(&app)?, &path).map(|_| ()) }

fn b64_decode(s: &str) -> Result<Vec<u8>, String> {
    let s = s.split_once(',').map(|(head, rest)| if head.contains("base64") { rest } else { s }).unwrap_or(s);
    let val = |c: u8| -> Option<u32> { Some(match c { b'A'..=b'Z' => c - b'A', b'a'..=b'z' => c - b'a' + 26, b'0'..=b'9' => c - b'0' + 52, b'+' | b'-' => 62, b'/' | b'_' => 63, _ => return None } as u32) };
    let bytes: Vec<u8> = s.bytes().filter(|c| !c.is_ascii_whitespace() && *c != b'=').collect();
    let mut out = Vec::with_capacity(bytes.len() * 3 / 4);
    for chunk in bytes.chunks(4) {
        let mut n = 0u32;
        for (i, &c) in chunk.iter().enumerate() { n |= val(c).ok_or("Ungültige Daten.")? << (18 - 6 * i); }
        out.push((n >> 16) as u8);
        if chunk.len() > 2 { out.push((n >> 8) as u8); }
        if chunk.len() > 3 { out.push(n as u8); }
    }
    Ok(out)
}

/// Dateiname, der im Anhang-Ordner noch frei ist (bild.png, bild-2.png, …)
fn free_name(dir: &Path, name: &str) -> String {
    let clean: String = name.chars().map(|c| if c.is_alphanumeric() || matches!(c, '.' | '-' | '_') { c } else { '-' }).collect();
    let clean = if clean.trim_matches(['-', '.']).is_empty() { "datei".to_string() } else { clean };
    let (stem, ext) = clean.rsplit_once('.').map(|(s, e)| (s.to_string(), format!(".{e}"))).unwrap_or((clean.clone(), String::new()));
    (1..).map(|i| if i == 1 { format!("{stem}{ext}") } else { format!("{stem}-{i}{ext}") }).find(|n| !dir.join(n).exists()).unwrap()
}

/// Datei anhängen (Inhalt als Base64 aus der Oberfläche). Gibt den Pfad im Wissen zurück: _anhaenge/name
#[tauri::command]
pub fn wiki_attach(app: AppHandle, name: String, data: String) -> Result<String, String> {
    let bytes = b64_decode(&data)?;
    if bytes.len() as u64 > MAX_ASSET * 2 { return Err("Die Datei ist grösser als 30 MB.".into()); }
    let dir = root(&app)?.join(ATTACH);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let n = free_name(&dir, &name);
    fs::write(dir.join(&n), bytes).map_err(|e| e.to_string())?;
    Ok(format!("{ATTACH}/{n}"))
}

/// Datei vom Rechner anhängen (ins Fenster gezogen): wird nach _anhaenge kopiert
#[tauri::command]
pub fn wiki_attach_path(app: AppHandle, path: String) -> Result<String, String> {
    let src = PathBuf::from(&path);
    let len = src.metadata().map_err(|_| "Datei nicht gefunden.".to_string())?.len();
    if !src.is_file() || len > MAX_ASSET * 2 { return Err("Nur Dateien bis 30 MB.".into()); }
    let dir = root(&app)?.join(ATTACH);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let n = free_name(&dir, &src.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default());
    fs::copy(&src, dir.join(&n)).map_err(|e| e.to_string())?;
    Ok(format!("{ATTACH}/{n}"))
}

/// Bild oder Datei aus dem Wissen als data:-URL (für die Anzeige im Editor)
#[tauri::command]
pub fn wiki_asset(app: AppHandle, path: String) -> Result<String, String> {
    let p = safe_join(&root(&app)?, &path)?;
    let len = p.metadata().map_err(|_| "Datei nicht gefunden.".to_string())?.len();
    if len > MAX_ASSET { return Err("Zu gross für die Vorschau.".into()); }
    let ext = p.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
    let mime = match ext.as_str() { "png" => "image/png", "jpg" | "jpeg" => "image/jpeg", "gif" => "image/gif", "webp" => "image/webp", "svg" => "image/svg+xml", "pdf" => "application/pdf", _ => "application/octet-stream" };
    Ok(format!("data:{mime};base64,{}", crate::git::b64(&fs::read(p).map_err(|e| e.to_string())?)))
}

/// Volltextsuche über alle Seiten
#[tauri::command]
pub async fn wiki_search(app: AppHandle, query: String) -> Result<Vec<crate::llm::Hit>, String> {
    let base = root(&app)?;
    if query.trim().is_empty() { return Ok(vec![]); }
    tauri::async_runtime::spawn_blocking(move || crate::llm::search(&base, &query)).await.map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn paths_stay_inside() {
        let r = Path::new("/home/a/Wissen");
        assert_eq!(safe_join(r, "Lenzo/Plan.md").unwrap(), r.join("Lenzo/Plan.md"));
        assert_eq!(safe_join(r, "./Start.md").unwrap(), r.join("Start.md"));
        for bad in ["../geheim.md", "/etc/passwd", "a/../../b.md", ".papierkorb/x.md", "", "a/.git/config"] {
            assert!(safe_join(r, bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn tree_trash_attach() {
        let dir = std::env::temp_dir().join(format!("lenzo-wiki-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("Lenzo")).unwrap();
        fs::create_dir_all(dir.join(ATTACH)).unwrap();
        fs::write(dir.join("Start.md"), "# Start").unwrap();
        fs::write(dir.join("Lenzo/Plan.md"), "# Plan").unwrap();
        fs::write(dir.join("Lenzo/bild.png"), "x").unwrap();
        fs::write(dir.join(ATTACH).join("a.png"), "x").unwrap();
        let t: Vec<(String, bool)> = tree(&dir).into_iter().map(|e| (e.path, e.dir)).collect();
        assert_eq!(t, vec![("Lenzo".into(), true), ("Lenzo/Plan.md".into(), false), ("Start.md".into(), false)]);
        let moved = trash(&dir, "Lenzo/Plan.md").unwrap();
        assert!(moved.exists() && !dir.join("Lenzo/Plan.md").exists());
        assert!(!tree(&dir).iter().any(|e| e.path.contains("papierkorb")));
        assert_eq!(free_name(&dir.join(ATTACH), "a.png"), "a-2.png");
        assert_eq!(free_name(&dir.join(ATTACH), "Mein Bild (1).png"), "Mein-Bild--1-.png");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn decodes_base64() {
        assert_eq!(b64_decode("SGFsbG8gV2VsdA==").unwrap(), b"Hallo Welt");
        assert_eq!(b64_decode("data:image/png;base64,SGk=").unwrap(), b"Hi");
        assert_eq!(b64_decode(&crate::git::b64(&[0, 255, 7, 8, 9])).unwrap(), vec![0, 255, 7, 8, 9]);
    }
}
