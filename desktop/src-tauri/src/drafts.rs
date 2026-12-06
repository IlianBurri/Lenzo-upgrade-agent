// Neue Projekte starten als Entwurf im Datenordner der App. Erst «Speichern unter» legt fest, wo der Ordner hinkommt.
use crate::files::Root;
use std::{fs, io, path::{Path, PathBuf}, time::{SystemTime, UNIX_EPOCH}};
use tauri::{AppHandle, Manager, State};

fn drafts_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let d = app.path().app_data_dir().map_err(|e| e.to_string())?.join("Entwuerfe");
    fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    d.canonicalize().map_err(|e| e.to_string())
}

/// Legt einen leeren Entwurfsordner an und gibt seinen Pfad zurück
#[tauri::command]
pub fn create_draft(app: AppHandle) -> Result<String, String> {
    let secs = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let base = drafts_dir(&app)?;
    let mut dir = base.join(format!("projekt-{secs}"));
    let mut n = 2;
    while dir.exists() { dir = base.join(format!("projekt-{secs}-{n}")); n += 1; }
    fs::create_dir(&dir).map_err(|e| e.to_string())?;
    Ok(dir.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn is_draft(app: AppHandle, path: String) -> bool {
    match (drafts_dir(&app), PathBuf::from(path).canonicalize()) {
        (Ok(d), Ok(p)) => p != d && p.starts_with(&d),
        _ => false,
    }
}

fn copy_dir(from: &Path, to: &Path) -> io::Result<()> {
    fs::create_dir_all(to)?;
    for e in fs::read_dir(from)? {
        let e = e?;
        let target = to.join(e.file_name());
        let kind = e.file_type()?;
        if kind.is_dir() { copy_dir(&e.path(), &target)?; }
        else if kind.is_file() { fs::copy(e.path(), target)?; }
        // Verknüpfungen werden nicht mitkopiert
    }
    Ok(())
}

/// Verschiebt den geöffneten Entwurf nach `dest` (ein neuer Ordner, der noch nicht existiert) und öffnet ihn dort
#[tauri::command]
pub fn save_project_as(app: AppHandle, root: State<Root>, dest: String) -> Result<String, String> {
    let current = root.get()?;
    if !is_draft(app.clone(), current.to_string_lossy().into_owned()) {
        return Err("Nur Entwürfe lassen sich so speichern.".into());
    }
    let dest = PathBuf::from(dest);
    if dest.exists() { return Err("Dort gibt es schon einen Ordner oder eine Datei mit diesem Namen.".into()); }
    let parent = dest.parent().ok_or("Ungültiger Speicherort.")?;
    if !parent.is_dir() { return Err("Der übergeordnete Ordner existiert nicht.".into()); }
    if dest.starts_with(&current) { return Err("Der Entwurf kann nicht in sich selbst gespeichert werden.".into()); }
    // Umbenennen geht nur auf demselben Laufwerk, sonst kopieren und den Entwurf danach löschen
    if fs::rename(&current, &dest).is_err() {
        copy_dir(&current, &dest).map_err(|e| format!("Kopieren fehlgeschlagen: {e}"))?;
        fs::remove_dir_all(&current).map_err(|e| e.to_string())?;
    }
    let p = dest.canonicalize().map_err(|e| e.to_string())?;
    crate::chats::moved(&app, &current, &p);
    root.replace(&current, p.clone());
    Ok(p.to_string_lossy().into_owned())
}
