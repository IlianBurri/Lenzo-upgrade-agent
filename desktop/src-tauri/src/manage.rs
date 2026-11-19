// Managen: veraltete Pakete im offenen Projekt. Gibt die JSON-Ausgabe von «npm outdated» an die Oberfläche (manage-store.ts).
use crate::{files::Root, proc::NoWindow};
use std::process::{Command, Stdio};
use tauri::State;

/// shortcut: nur npm, pnpm und yarn liefern ein anderes JSON-Format. Erweitern, sobald jemand ein solches Projekt verwaltet.
#[tauri::command]
pub async fn pkg_outdated(root: State<'_, Root>, dir: String) -> Result<String, String> {
    let dir = root.project(&dir)?;
    if !dir.join("package.json").is_file() { return Err("In diesem Projekt gibt es kein package.json. Managen geht zurzeit nur bei Node-Projekten.".into()); }
    tauri::async_runtime::spawn_blocking(move || {
        for program in ["npm", "npm.cmd"] {
            let out = Command::new(program).args(["outdated", "--json"]).current_dir(&dir)
                .stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).no_window().output();
            let Ok(o) = out else { continue };
            // npm outdated endet mit Code 1, sobald etwas veraltet ist: das ist kein Fehler
            let stdout = String::from_utf8_lossy(&o.stdout).trim().to_string();
            if stdout.starts_with('{') { return Ok(stdout); }
            if o.status.success() { return Ok("{}".into()); }
            let err = String::from_utf8_lossy(&o.stderr);
            return Err(format!("npm outdated hat nicht geklappt: {}", err.lines().find(|l| !l.trim().is_empty()).unwrap_or("unbekannter Fehler")));
        }
        Err("npm wurde nicht gefunden. Ist Node.js installiert?".into())
    }).await.map_err(|e| e.to_string())?
}
