// Glas in der Seitenleiste: der echte Schreibtisch scheint unscharf durch, wie bei Finder oder Notizen.
// Mac: Vibrancy mit dem Material «Seitenleiste». Windows 11: Mica. Windows 10 und Linux haben dafür nichts, das
// systemeigen aussieht; dort bleibt die Seitenleiste flach. Das Fenster ist auf Mac und Windows durchsichtig
// (tauri.macos.conf.json, tauri.windows.conf.json), die Oberfläche malt alles ausser der Seitenleiste selbst.
use std::sync::OnceLock;
use tauri::{App, Manager};

static MODE: OnceLock<&'static str> = OnceLock::new();

/// Legt das Glas unter das Hauptfenster. Klappt es nicht, bleibt alles flach.
pub fn apply(app: &App) {
    let Some(_window) = app.get_webview_window("main") else { return };
    #[cfg(target_os = "macos")]
    {
        use window_vibrancy::{apply_vibrancy, NSVisualEffectMaterial, NSVisualEffectState};
        if apply_vibrancy(&_window, NSVisualEffectMaterial::Sidebar, Some(NSVisualEffectState::FollowsWindowActiveState), None).is_ok() {
            let _ = MODE.set("native");
        }
    }
    #[cfg(target_os = "windows")]
    {
        // Mica gibt es erst ab Windows 11, unter Windows 10 kommt ein Fehler zurück
        if window_vibrancy::apply_mica(&_window, None).is_ok() {
            let _ = MODE.set("native");
        }
    }
}

/// «native», wenn das System das Glas malt, sonst «none». Die Oberfläche setzt danach data-glass auf <html>.
#[tauri::command]
pub fn glass_mode() -> &'static str {
    MODE.get().copied().unwrap_or("none")
}
