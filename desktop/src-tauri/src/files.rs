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

/// Grösste Datei, die an den Chat gehängt wird (in Bytes)
const MAX_ATTACH: u64 = 50_000_000;

/// Hängt eine Datei an den Chat: liegt sie schon im Projekt, bleibt sie dort, sonst kommt eine Kopie nach .lenzo/anhaenge.
/// Gibt den Pfad relativ zum Projekt zurück, so kann der Agent sie ohne Zugriff ausserhalb des Ordners lesen.
#[tauri::command]
pub fn attach_file(root: State<Root>, path: String) -> Result<String, String> {
    let base = root.get()?;
    let src = PathBuf::from(&path).canonicalize().map_err(|e| e.to_string())?;
    let meta = src.metadata().map_err(|e| e.to_string())?;
    if !meta.is_file() { return Err("Nur Dateien lassen sich anhängen.".into()); }
    if meta.len() > MAX_ATTACH { return Err("Datei ist grösser als 50 MB.".into()); }
    let rel = |p: &std::path::Path| p.strip_prefix(&base).map(|r| r.to_string_lossy().replace('\\', "/")).map_err(|e| e.to_string());
    if src.starts_with(&base) { return rel(&src); }
    let dir = base.join(".lenzo").join("anhaenge");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let name = src.file_name().ok_or("Ungültiger Dateiname.")?.to_string_lossy().into_owned();
    let (stem, ext) = match name.rsplit_once('.') { Some((s, e)) if !s.is_empty() => (s.to_string(), format!(".{e}")), _ => (name.clone(), String::new()) };
    let mut target = dir.join(&name);
    let mut n = 2;
    while target.exists() { target = dir.join(format!("{stem}-{n}{ext}")); n += 1; }
    fs::copy(&src, &target).map_err(|e| e.to_string())?;
    rel(&target)
}

#[tauri::command]
pub fn create_dir(root: State<Root>, path: String) -> Result<(), String> {
    fs::create_dir_all(root.inside(&path)?).map_err(|e| e.to_string())
}
