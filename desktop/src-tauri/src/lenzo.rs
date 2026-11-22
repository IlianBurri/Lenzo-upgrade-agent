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

/// Abgleich der Einstellungen über lenzo.fun (GET holt, PUT legt ab). Nur mit verbundenem Konto.
/// Gibt Status und Antwort zurück: 409 heisst, ein anderes Gerät war schneller (Antwort enthält dessen Stand).
fn sync_call(app: &AppHandle, body: Option<serde_json::Value>) -> Result<(u16, serde_json::Value), String> {
    let key = key(app).ok_or("Nicht mit dem Lenzo-Konto verbunden.")?;
    let client = reqwest::blocking::Client::builder().timeout(std::time::Duration::from_secs(15)).build().map_err(|e| e.to_string())?;
    let url = "https://lenzo.fun/api/desktop/sync";
    // Beim Holen meldet sich das Gerät für die Übersicht im Web (Name, Version, zufällige ID)
    let req = match body {
        Some(b) => client.put(url).json(&b),
        None => client.get(url).query(&[("device", device_id(app).unwrap_or_default()), ("name", device_name()), ("version", app.package_info().version.to_string())]),
    };
    let res = req.bearer_auth(key).send().map_err(|e| format!("lenzo.fun nicht erreichbar: {e}"))?;
    let status = res.status().as_u16();
    let v: serde_json::Value = res.json().unwrap_or(serde_json::Value::Null);
    if (200..300).contains(&status) || status == 409 { Ok((status, v)) } else { Err(v["error"].as_str().map(String::from).unwrap_or_else(|| format!("lenzo.fun antwortet {status}"))) }
}

/// Zufällige Geräte-ID, einmal erzeugt und im App-Ordner gemerkt
fn device_id(app: &AppHandle) -> Option<String> {
    let path = app.path().app_data_dir().ok()?.join("device-id.txt");
    if let Ok(id) = fs::read_to_string(&path) { if id.trim().len() == 32 { return Some(id.trim().into()) } }
    let mut buf = [0u8; 16];
    getrandom::getrandom(&mut buf).ok()?;
    let id: String = buf.iter().map(|b| format!("{b:02x}")).collect();
    fs::create_dir_all(path.parent()?).ok()?;
    fs::write(&path, &id).ok()?;
    Some(id)
}

fn device_name() -> String {
    std::env::var("COMPUTERNAME").or_else(|_| std::env::var("HOSTNAME")).unwrap_or_else(|_| "Computer".into())
}

#[tauri::command]
pub async fn sync_get(app: AppHandle) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || sync_call(&app, None).map(|(_, v)| v)).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn sync_put(app: AppHandle, data: serde_json::Value, base: String) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || sync_call(&app, Some(json!({ "data": data, "base": base }))).map(|(s, v)| json!({ "status": s, "body": v })))
        .await.map_err(|e| e.to_string())?
}

/// Bauplan aus dem Web (lenzo.fun → Bauplan), um ihn in ein Projekt zu übernehmen
#[tauri::command]
pub async fn lenzo_blueprint(app: AppHandle) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let key = key(&app).ok_or("Nicht mit dem Lenzo-Konto verbunden. Einstellungen → Konto.")?;
        let res = reqwest::blocking::Client::builder().timeout(std::time::Duration::from_secs(15)).build().map_err(|e| e.to_string())?
            .get("https://lenzo.fun/api/desktop/blueprint").bearer_auth(key).send().map_err(|e| format!("lenzo.fun nicht erreichbar: {e}"))?;
        let status = res.status();
        let v: serde_json::Value = res.json().unwrap_or(serde_json::Value::Null);
        if status.is_success() { Ok(v) } else { Err(v["error"].as_str().map(String::from).unwrap_or_else(|| format!("lenzo.fun antwortet {status}"))) }
    }).await.map_err(|e| e.to_string())?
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
