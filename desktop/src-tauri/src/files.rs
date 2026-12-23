// Dateizugriff nur innerhalb der geöffneten Projekte (die Oberfläche bekommt keine freien Pfade).
// Mehrere Projekte können gleichzeitig offen sein; eins davon ist das aktive (das gerade sichtbare).
use serde::Serialize;
use std::{fs, path::{Path, PathBuf}, sync::Mutex};
use tauri::State;

#[derive(Default)]
pub struct Projects {
    pub active: Option<PathBuf>,
    pub open: Vec<PathBuf>,
    /// Arbeitskopien der Agenten (Projekt, Kopie). Nur copies.rs trägt sie ein, sie gelten, solange das Projekt offen ist.
    pub copies: Vec<(PathBuf, PathBuf)>,
}

#[derive(Default)]
pub struct Root(pub Mutex<Projects>);

impl Root {
    /// Das aktive Projekt
    pub fn get(&self) -> Result<PathBuf, String> {
        self.0.lock().unwrap().active.clone().ok_or_else(|| "Kein Ordner geöffnet.".to_string())
    }

    /// Ein bestimmtes offenes Projekt (für Agenten und Terminals, die fest zu einem Projekt gehören)
    pub fn project(&self, dir: &str) -> Result<PathBuf, String> {
        let p = PathBuf::from(dir).canonicalize().map_err(|e| e.to_string())?;
        let g = self.0.lock().unwrap();
        if g.open.contains(&p) || g.copies.iter().any(|(_, c)| c == &p) { Ok(p) } else { Err("Dieses Projekt ist nicht offen.".into()) }
    }

    pub fn add_copy(&self, project: &Path, copy: &Path) {
        let mut g = self.0.lock().unwrap();
        let pair = (project.to_path_buf(), copy.to_path_buf());
        if !g.copies.contains(&pair) { g.copies.push(pair); }
    }

    /// Ein Projekt wurde verschoben (Entwurf gespeichert): alter Pfad raus, neuer rein und aktiv
    pub fn replace(&self, old: &PathBuf, new: PathBuf) {
        let mut g = self.0.lock().unwrap();
        g.open.retain(|p| p != old);
        g.open.push(new.clone());
        g.active = Some(new);
    }

    /// Löst den Pfad auf und prüft, dass er in einem offenen Projekt liegt. Existiert die Datei noch nicht, zählt ihr Elternordner.
    fn inside(&self, path: &str) -> Result<PathBuf, String> {
        let mut open = self.0.lock().unwrap().open.clone();
        if open.is_empty() { return Err("Kein Ordner geöffnet.".into()); }
        open.extend(self.0.lock().unwrap().copies.iter().map(|(_, c)| c.clone()));
        let p = PathBuf::from(path);
        let resolved = match p.canonicalize() {
            Ok(c) => c,
            Err(_) => {
                let parent = p.parent().ok_or("Ungültiger Pfad.")?.canonicalize().map_err(|e| e.to_string())?;
                parent.join(p.file_name().ok_or("Ungültiger Pfad.")?)
            }
        };
        if open.iter().any(|r| resolved.starts_with(r)) { Ok(resolved) } else { Err("Pfad liegt ausserhalb des Projektordners.".into()) }
    }
}

#[derive(Serialize)]
pub struct Entry {
    name: String,
    path: String,
    dir: bool,
}

/// Projekt schliessen: danach greifen keine Befehle mehr auf seinen Ordner zu
#[tauri::command(async)]
pub fn close_root(app: tauri::AppHandle, root: State<Root>, path: String) {
    let p = PathBuf::from(&path).canonicalize().unwrap_or_else(|_| PathBuf::from(&path));
    crate::preview::stop_for(&app, &p, None);
    let mut g = root.0.lock().unwrap();
    g.open.retain(|x| x != &p);
    g.copies.retain(|(x, _)| x != &p);
    if g.active.as_ref() == Some(&p) { g.active = g.open.last().cloned(); }
}

/// Öffnet ein Projekt (oder holt ein offenes nach vorne) und macht es zum aktiven
#[tauri::command]
pub fn set_root(root: State<Root>, path: String) -> Result<String, String> {
    let p = PathBuf::from(&path).canonicalize().map_err(|e| e.to_string())?;
    if !p.is_dir() { return Err("Das ist kein Ordner.".into()); }
    let mut g = root.0.lock().unwrap();
    if !g.open.contains(&p) { g.open.push(p.clone()); }
    g.active = Some(p.clone());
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

/// Grösse, ab der ein Protokoll in eine .old-Datei wandert und neu beginnt
const MAX_LOG: u64 = 5_000_000;

/// Hängt eine Zeile an eine Datei im Projekt (für .lenzo/protokoll.jsonl). Der Ordner wird bei Bedarf angelegt.
#[tauri::command]
pub fn append_line(root: State<Root>, path: String, line: String) -> Result<(), String> {
    use std::io::Write;
    if line.contains('\n') || line.len() > 8000 { return Err("Ungültige Zeile.".into()); }
    let p = PathBuf::from(&path);
    if let Some(parent) = p.parent() {
        // Elternordner im Projekt anlegen (inside prüft den Pfad danach)
        if !parent.exists() { fs::create_dir_all(root.inside(&parent.to_string_lossy())?).map_err(|e| e.to_string())?; }
    }
    let p = root.inside(&path)?;
    if p.metadata().map(|m| m.len() > MAX_LOG).unwrap_or(false) {
        let _ = fs::rename(&p, p.with_extension("old.jsonl"));
    }
    let mut f = fs::OpenOptions::new().create(true).append(true).open(&p).map_err(|e| e.to_string())?;
    writeln!(f, "{line}").map_err(|e| e.to_string())
}

#[tauri::command]
pub fn create_dir(root: State<Root>, path: String) -> Result<(), String> {
    fs::create_dir_all(root.inside(&path)?).map_err(|e| e.to_string())
}
