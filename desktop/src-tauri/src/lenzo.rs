// Verbindung zu lenzo.fun: Der persönliche MCP-Schlüssel (in Lenzo unter «Bauplan» angelegt) landet in einer
// MCP-Konfiguration im App-Ordner. Der Claude-Chat bekommt sie mit und kann so den Bauplan lesen und ergänzen.
use serde_json::json;
use std::{fs, path::PathBuf};
use tauri::{AppHandle, Manager};

const MCP_URL: &str = "https://lenzo.fun/api/mcp";
const PREFIX: &str = "relvo_mcp_";

pub fn config_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join("lenzo-mcp.json"))
}

/// Pfad der Konfiguration, falls verbunden
pub fn config_if_connected(app: &AppHandle) -> Option<PathBuf> {
    config_path(app).ok().filter(|p| p.exists())
}

/// Der gespeicherte Schlüssel (für Agents, die ihn als Umgebungsvariable statt als Konfigurationsdatei nehmen)
pub fn key(app: &AppHandle) -> Option<String> {
    let cfg: serde_json::Value = serde_json::from_str(&fs::read_to_string(config_if_connected(app)?).ok()?).ok()?;
    let auth = cfg["mcpServers"]["lenzo"]["headers"]["Authorization"].as_str()?;
    auth.strip_prefix("Bearer ").filter(|k| valid_key(k)).map(String::from)
}

fn valid_key(key: &str) -> bool {
    key.strip_prefix(PREFIX)
        .is_some_and(|rest| rest.len() >= 16 && rest.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_'))
}

#[tauri::command]
pub fn lenzo_connected(app: AppHandle) -> bool {
    config_if_connected(&app).is_some()
}

/// Kopfzeile für lenzo.fun (Updater): nur mit verbundenem Konto
#[tauri::command]
pub fn lenzo_auth(app: AppHandle) -> Option<String> {
    key(&app).map(|k| format!("Bearer {k}"))
}

#[tauri::command]
pub fn lenzo_connect(app: AppHandle, key: String) -> Result<(), String> {
    let key = key.trim();
    if !valid_key(key) {
        return Err(format!("Das ist kein Lenzo-Schlüssel. Er beginnt mit {PREFIX} und steht in Lenzo unter «Bauplan» → «Agent live verbinden»."));
    }
    let path = config_path(&app)?;
    fs::create_dir_all(path.parent().ok_or("Kein App-Ordner.")?).map_err(|e| e.to_string())?;
    let cfg = json!({ "mcpServers": { "lenzo": { "type": "http", "url": MCP_URL, "headers": { "Authorization": format!("Bearer {key}") } } } });
    fs::write(&path, cfg.to_string()).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn lenzo_disconnect(app: AppHandle) -> Result<(), String> {
    match fs::remove_file(config_path(&app)?) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
        _ => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::valid_key;

    #[test]
    fn checks_key_shape() {
        assert!(valid_key("relvo_mcp_abcdefghijklmnop-_12"));
        assert!(!valid_key("relvo_mcp_kurz"));
        assert!(!valid_key("sk-ant-abcdefghijklmnopqrstuvwxyz"));
        assert!(!valid_key("relvo_mcp_abcdefghijklmnop\" --evil"));
    }
}
