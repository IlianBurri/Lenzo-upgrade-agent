// Dateizugriff nur innerhalb des geöffneten Ordners (die Oberfläche bekommt keine freien Pfade).
use serde::Serialize;
use std::{fs, path::PathBuf, sync::Mutex};
use tauri::State;

#[derive(Default)]
pub struct Root(pub Mutex<Option<PathBuf>>);

impl Root {
    pub fn get(&self) -> Result<PathBuf, String> {
        self.0.lock().unwrap().clone().ok_or_else(|| "Kein Ordner geöffnet.".to_string())
    }

    /// Löst den Pfad auf und prüft, dass er im geöffneten Ordner liegt. Existiert die Datei noch nicht, zählt ihr Elternordner.
    fn inside(&self, path: &str) -> Result<PathBuf, String> {
        let root = self.get()?;
        let p = PathBuf::from(path);
        let resolved = match p.canonicalize() {
            Ok(c) => c,
            Err(_) => {
                let parent = p.parent().ok_or("Ungültiger Pfad.")?.canonicalize().map_err(|e| e.to_string())?;
                parent.join(p.file_name().ok_or("Ungültiger Pfad.")?)
            }
        };
        if resolved.starts_with(&root) { Ok(resolved) } else { Err("Pfad liegt ausserhalb des Projektordners.".into()) }
    }
}

#[derive(Serialize)]
pub struct Entry {
    name: String,
    path: String,
    dir: bool,
}

#[tauri::command]
pub fn set_root(root: State<Root>, path: String) -> Result<String, String> {
    let p = PathBuf::from(&path).canonicalize().map_err(|e| e.to_string())?;
    if !p.is_dir() { return Err("Das ist kein Ordner.".into()); }
    *root.0.lock().unwrap() = Some(p.clone());
    Ok(p.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn list_dir(root: State<Root>, path: String) -> Result<Vec<Entry>, String> {
    let dir = root.inside(&path)?;
    let mut out: Vec<Entry> = fs::read_dir(dir)
        .map_err(|e| e.to_string())?
        .filter_map(|e| e.ok())
        // shortcut: feste Ausblendliste, später .gitignore lesen
        .filter(|e| !matches!(e.file_name().to_str(), Some(".git" | "node_modules" | "target")))
        .map(|e| Entry {
            name: e.file_name().to_string_lossy().into_owned(),
            path: e.path().to_string_lossy().into_owned(),
            dir: e.file_type().map(|t| t.is_dir()).unwrap_or(false),
        })
        .collect();
    out.sort_by(|a, b| b.dir.cmp(&a.dir).then(a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    Ok(out)
}

/// Größte Datei, die im Editor geöffnet wird (in Bytes)
const MAX_READ: u64 = 20_000_000;

#[tauri::command]
pub fn read_file(root: State<Root>, path: String) -> Result<String, String> {
    let p = root.inside(&path)?;
    if p.metadata().map_err(|e| e.to_string())?.len() > MAX_READ {
        return Err("Datei ist grösser als 20 MB.".into());
    }
    fs::read_to_string(p).map_err(|_| "Keine Textdatei oder nicht lesbar.".to_string())
}

#[tauri::command]
pub fn write_file(root: State<Root>, path: String, content: String) -> Result<(), String> {
    fs::write(root.inside(&path)?, content).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn create_dir(root: State<Root>, path: String) -> Result<(), String> {
    fs::create_dir_all(root.inside(&path)?).map_err(|e| e.to_string())
}
