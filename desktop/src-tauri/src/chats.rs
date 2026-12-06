// Gespeicherte Chats: eine Datei pro Chat im Datenordner der App, nicht im Projekt. So geraten private Gespräche nie in ein Git-Repo.
// Aufbau: Chats/<Schlüssel des Projekts>/<Chat>.json. Den Inhalt bestimmt die Oberfläche (chatStore.ts).
use serde::{Deserialize, Serialize};
use std::{fs, io::Write, path::{Path, PathBuf}};
use tauri::{AppHandle, Manager};

const MAX_CHAT: usize = 15_000_000;

/// Kopf eines Chats für die Liste (der Verlauf wird dafür nicht übernommen)
#[derive(Serialize, Deserialize)]
pub struct Info {
    id: String,
    /// Agent, dem der Chat gehört ("" = allgemeiner Chat)
    agent: String,
    title: String,
    /// Letzte Änderung in Millisekunden
    at: u64,
}

/// Fester Schlüssel für einen Projektordner (FNV-1a): gleich über Neustarts und Versionen hinweg
pub fn key(project: &Path) -> String {
    let h = project.to_string_lossy().bytes().fold(0xcbf2_9ce4_8422_2325_u64, |h, b| (h ^ u64::from(b)).wrapping_mul(0x0100_0000_01b3));
    format!("{h:016x}")
}

fn base(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join("Chats"))
}

/// Ordner der Chats eines Projekts. Es wird nur im Datenordner der App gelesen und geschrieben, darum muss das Projekt
/// nicht offen sein: beim Schliessen wird der letzte Stand noch gespeichert.
fn folder(app: &AppHandle, project: &str) -> Result<PathBuf, String> {
    let p = PathBuf::from(project);
    Ok(base(app)?.join(key(&p.canonicalize().unwrap_or(p))))
}

/// Datei eines Chats. Nur einfache Namen, damit nichts ausserhalb des Ordners landet.
fn file(dir: &Path, id: &str) -> Result<PathBuf, String> {
    let ok = !id.is_empty() && id.len() <= 64 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
    if ok { Ok(dir.join(format!("{id}.json"))) } else { Err("Ungültiger Chat.".into()) }
}

fn list(dir: &Path, agent: &str) -> Vec<Info> {
    let mut out: Vec<Info> = fs::read_dir(dir).into_iter().flatten().flatten()
        .filter(|e| e.path().extension().is_some_and(|x| x == "json"))
        .filter_map(|e| serde_json::from_str::<Info>(&fs::read_to_string(e.path()).ok()?).ok())
        .filter(|i| i.agent == agent)
        .collect();
    out.sort_by_key(|i| std::cmp::Reverse(i.at));
    out
}

/// Erst daneben schreiben, dann umbenennen: ein Absturz lässt nie einen halben Chat zurück. Nur für dich lesbar.
fn write(path: &Path, content: &str) -> std::io::Result<()> {
    if let Some(d) = path.parent() { fs::create_dir_all(d)?; }
    let tmp = path.with_extension("tmp");
    let mut o = fs::OpenOptions::new();
    o.create(true).write(true).truncate(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut o, 0o600);
    let mut f = o.open(&tmp)?;
    f.write_all(content.as_bytes())?;
    drop(f);
    fs::rename(&tmp, path)
}

#[tauri::command]
pub fn chats_list(app: AppHandle, dir: String, agent: String) -> Result<Vec<Info>, String> {
    Ok(list(&folder(&app, &dir)?, &agent))
}

#[tauri::command]
pub fn chats_read(app: AppHandle, dir: String, id: String) -> Result<String, String> {
    fs::read_to_string(file(&folder(&app, &dir)?, &id)?).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn chats_save(app: AppHandle, dir: String, id: String, content: String) -> Result<(), String> {
    if content.len() > MAX_CHAT { return Err("Der Chat ist zu gross zum Speichern.".into()); }
    serde_json::from_str::<Info>(&content).map_err(|_| "Ungültiger Chat.".to_string())?;
    write(&file(&folder(&app, &dir)?, &id)?, &content).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn chats_delete(app: AppHandle, dir: String, id: String) -> Result<(), String> {
    fs::remove_file(file(&folder(&app, &dir)?, &id)?).map_err(|e| e.to_string())
}

/// Entwurf gespeichert: die Chats ziehen mit an den neuen Ort (ein Fehler dabei hält das Speichern nicht auf)
pub fn moved(app: &AppHandle, old: &Path, new: &Path) {
    if let Ok(b) = base(app) { let _ = fs::rename(b.join(key(old)), b.join(key(new))); }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn saves_lists_and_guards_names() {
        let dir = std::env::temp_dir().join(format!("lenzo-chats-{}", std::process::id()));
        let chat = |id: &str, agent: &str, at: u64| format!(r#"{{"version":1,"id":"{id}","agent":"{agent}","title":"T {id}","at":{at},"items":[{{"kind":"user","text":"Grüezi"}}]}}"#);
        for (id, agent, at) in [("a-1", "noah", 5), ("a-2", "noah", 9), ("b-1", "", 7)] {
            write(&file(&dir, id).unwrap(), &chat(id, agent, at)).unwrap();
        }
        write(&file(&dir, "a-1").unwrap(), &chat("a-1", "noah", 12)).unwrap();
        fs::write(dir.join("kaputt.json"), "{").unwrap();
        assert_eq!(list(&dir, "noah").iter().map(|i| i.id.as_str()).collect::<Vec<_>>(), ["a-1", "a-2"]);
        assert_eq!(list(&dir, "").len(), 1);
        assert!(list(&dir.join("fehlt"), "").is_empty());
        for bad in ["", "../x", "a/b", "a.b", "ä"] { assert!(file(&dir, bad).is_err(), "{bad}"); }
        #[cfg(unix)]
        assert_eq!(std::os::unix::fs::PermissionsExt::mode(&fs::metadata(dir.join("a-1.json")).unwrap().permissions()) & 0o777, 0o600);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn project_key_is_stable() {
        assert_eq!(key(Path::new("a")), "af63dc4c8601ec8c");
        assert_ne!(key(Path::new("/x/a")), key(Path::new("/x/b")));
    }
}
