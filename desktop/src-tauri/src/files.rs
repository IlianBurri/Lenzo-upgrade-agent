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
    /// An den Chat gehängte Ordner ausserhalb (Projekt, Ordner). Nur lesen, und nur, solange das Projekt offen ist.
    pub attached: Vec<(PathBuf, PathBuf)>,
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

    /// Wie `inside`, dazu die angehängten Ordner. Nur für Befehle, die lesen.
    pub fn readable(&self, path: &str) -> Result<PathBuf, String> {
        if let Ok(p) = PathBuf::from(path).canonicalize() {
            if self.0.lock().unwrap().attached.iter().any(|(_, d)| p.starts_with(d)) { return Ok(p); }
        }
        self.inside(path)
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
    g.attached.retain(|(x, _)| x != &p);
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
    let dir = root.readable(&path)?;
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
    let p = root.readable(&path)?;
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
/// Ein Ordner wird nie kopiert: ausserhalb des Projekts bleibt sein ganzer Pfad, und Lenzo gibt ihn zum Lesen frei.
#[tauri::command]
pub fn attach_file(root: State<Root>, path: String) -> Result<Attached, String> { attach(&root, &path) }

#[derive(Serialize, Debug, PartialEq)]
pub struct Attached { pub path: String, pub dir: bool }

fn attach(root: &Root, path: &str) -> Result<Attached, String> {
    let base = root.get()?;
    let src = PathBuf::from(path).canonicalize().map_err(|e| e.to_string())?;
    let meta = src.metadata().map_err(|e| e.to_string())?;
    if meta.is_dir() {
        if src == base { return Err("Das ist der Ordner des Projekts, den kennt der Agent schon.".into()); }
        if let Ok(r) = src.strip_prefix(&base) { return Ok(Attached { path: r.to_string_lossy().replace('\\', "/"), dir: true }); }
        let shown = src.to_string_lossy().into_owned();
        let mut g = root.0.lock().unwrap();
        if !g.attached.contains(&(base.clone(), src.clone())) { g.attached.push((base, src)); }
        return Ok(Attached { path: shown, dir: true });
    }
    if !meta.is_file() { return Err("Nur Dateien und Ordner lassen sich anhängen.".into()); }
    if meta.len() > MAX_ATTACH { return Err("Datei ist grösser als 50 MB.".into()); }
    let rel = |p: &std::path::Path| p.strip_prefix(&base).map(|r| Attached { path: r.to_string_lossy().replace('\\', "/"), dir: false }).map_err(|e| e.to_string());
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

/// Grösstes Foto vom Handy (die Seite verkleinert es vorher)
const MAX_PHOTO: usize = 2_000_000;

/// Ein Foto vom Handy nach .lenzo/anhaenge legen. Nur echte JPEG- und PNG-Bilder, der Name kommt von Lenzo.
#[tauri::command(async)]
pub fn phone_photo(root: State<Root>, dir: String, data: String) -> Result<String, String> { photo(&root.project(&dir)?, &data) }

fn photo(project: &std::path::Path, data: &str) -> Result<String, String> {
    if data.len() > MAX_PHOTO * 4 / 3 + 100 { return Err("Das Foto ist zu gross.".into()); }
    let bytes = crate::wiki::b64_decode(data)?;
    let ext = if bytes.starts_with(&[0xff, 0xd8, 0xff]) { "jpg" } else if bytes.starts_with(b"\x89PNG\r\n\x1a\n") { "png" } else { return Err("Das ist kein Foto.".into()); };
    let dir = project.join(".lenzo").join("anhaenge");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    // Im Projekt könnte jemand eine Verknüpfung nach aussen angelegt haben
    if dir.canonicalize().map_err(|e| e.to_string())? != project.canonicalize().map_err(|e| e.to_string())?.join(".lenzo").join("anhaenge") { return Err("Der Ordner für Anhänge zeigt aus dem Projekt hinaus.".into()); }
    let mut id = [0u8; 6];
    getrandom::getrandom(&mut id).map_err(|e| e.to_string())?;
    let name = format!("handy-{}.{ext}", id.iter().map(|b| format!("{b:02x}")).collect::<String>());
    fs::write(dir.join(&name), bytes).map_err(|e| e.to_string())?;
    // Persönliche Fotos sollen nicht aus Versehen mit gespeichert und hochgeladen werden
    crate::board::exclude(project, ".lenzo/anhaenge/handy-*", "Fotos vom Handy");
    Ok(format!(".lenzo/anhaenge/{name}"))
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn attached_folder_is_read_only() {
        let tmp = std::env::temp_dir().join(format!("lenzo-attach-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        for d in ["projekt/src", "aussen/tief", "fremd"] { fs::create_dir_all(tmp.join(d)).unwrap(); }
        fs::write(tmp.join("aussen/tief/a.txt"), "x").unwrap();
        fs::write(tmp.join("fremd/b.txt"), "x").unwrap();
        let tmp = tmp.canonicalize().unwrap();
        let at = |p: &str| tmp.join(p).to_string_lossy().into_owned();
        let root = Root::default();
        { let mut g = root.0.lock().unwrap(); g.open.push(tmp.join("projekt")); g.active = Some(tmp.join("projekt")); }

        assert!(root.readable(&at("aussen/tief/a.txt")).is_err(), "vor dem Anhängen gesperrt");
        assert_eq!(attach(&root, &at("aussen")).unwrap(), Attached { path: at("aussen"), dir: true });
        assert!(root.readable(&at("aussen/tief/a.txt")).is_ok());
        assert!(root.inside(&at("aussen/tief/a.txt")).is_err(), "schreiben bleibt gesperrt");
        assert!(root.readable(&at("aussen/../fremd/b.txt")).is_err(), "kein Ausweg über ..");
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(tmp.join("fremd"), tmp.join("aussen/link")).unwrap();
            assert!(root.readable(&at("aussen/link/b.txt")).is_err(), "kein Ausweg über Verknüpfungen");
        }
        assert_eq!(attach(&root, &at("projekt/src")).unwrap(), Attached { path: "src".into(), dir: true });
        assert!(attach(&root, &at("projekt")).is_err());
        fs::remove_dir_all(&tmp).unwrap();
    }

    #[test]
    fn photo_from_the_phone() {
        let tmp = std::env::temp_dir().join(format!("lenzo-foto-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();
        let jpg = crate::git::b64(&[0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
        let path = photo(&tmp, &format!("data:image/jpeg;base64,{jpg}")).unwrap();
        assert!(path.starts_with(".lenzo/anhaenge/handy-") && path.ends_with(".jpg"));
        assert_eq!(fs::read(tmp.join(&path)).unwrap(), [0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
        assert!(photo(&tmp, &crate::git::b64(b"#!/bin/sh")).is_err());
        assert!(photo(&tmp, &"A".repeat(MAX_PHOTO * 2)).is_err());
        let _ = fs::remove_dir_all(&tmp);
    }
}
