// Datei- und Ordnerauswahl mit Lenzo als Eltern-Fenster. Das Dialog-Plugin setzt das Eltern-Fenster beim Öffnen unter
// Linux nicht; der Dialog wird dann ein eigenes Fenster, und Fenster-Manager wie Hyprland holen Lenzo aus dem Vollbild.
use tauri::{AppHandle, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

#[tauri::command]
pub async fn pick_paths(app: AppHandle, window: WebviewWindow, directory: bool, multiple: bool, title: Option<String>) -> Result<Option<Vec<String>>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut d = app.dialog().file().set_parent(&window);
        if let Some(t) = title { d = d.set_title(t); }
        let paths = match (directory, multiple) {
            (true, false) => d.blocking_pick_folder().map(|p| vec![p]),
            (true, true) => d.blocking_pick_folders(),
            (false, false) => d.blocking_pick_file().map(|p| vec![p]),
            (false, true) => d.blocking_pick_files(),
        };
        paths.map(|v| v.into_iter().filter_map(|p| p.into_path().ok()).map(|p| p.to_string_lossy().into_owned()).collect())
    })
    .await
    .map_err(|e| e.to_string())
}

/// «Speichern unter» mit Lenzo als Eltern-Fenster. None = abgebrochen.
#[tauri::command]
pub async fn pick_save(app: AppHandle, window: WebviewWindow, title: Option<String>, name: Option<String>) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut d = app.dialog().file().set_parent(&window);
        if let Some(t) = title { d = d.set_title(t); }
        if let Some(n) = name { d = d.set_file_name(n); }
        d.blocking_save_file().and_then(|p| p.into_path().ok()).map(|p| p.to_string_lossy().into_owned())
    })
    .await
    .map_err(|e| e.to_string())
}
