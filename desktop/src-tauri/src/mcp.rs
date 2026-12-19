// Eigene MCP-Server: in den Einstellungen angelegt, im Datenordner der App gespeichert (mcp-servers.json).
// Beim Start eines Chats bekommt Claude Code nur die Server, die für diesen Agenten gelten (Auswahl in der Oberfläche).
// Ob ein Agent die Werkzeuge ohne Rückfrage benutzen darf, entscheiden seine Rechte («Verbundene Apps»).
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::{collections::BTreeMap, fs, path::PathBuf};
use tauri::{AppHandle, Manager};

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct McpServer {
    pub name: String,
    /// "stdio" (Programm auf diesem Rechner) oder "http" (Server im Netz)
    pub kind: String,
    #[serde(default)]
    pub command: String,
    #[serde(default)]
    pub args: Vec<String>,
    #[serde(default)]
    pub url: String,
    #[serde(default)]
    pub env: BTreeMap<String, String>,
    #[serde(default)]
    pub headers: BTreeMap<String, String>,
    #[serde(default = "yes")]
    pub enabled: bool,
    /// IDs der Agenten, die den Server bekommen. Leer = alle.
    #[serde(default)]
    pub agents: Vec<String>,
    /// Anmeldung im Browser (OAuth, oauth.rs). Der Schlüssel liegt im Schlüsselbund, nicht in dieser Datei.
    #[serde(default)]
    pub oauth: bool,
    /// Schlüssel einer anderen Anmeldung benutzen. Erlaubt ist nur "github" (Einstellungen → GitHub).
    #[serde(default)]
    pub token_from: Option<String>,
}
fn yes() -> bool { true }

fn store_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join("mcp-servers.json"))
}

fn check(s: &McpServer) -> Result<(), String> {
    let ok_name = !s.name.is_empty() && s.name.len() <= 40 && s.name.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == '_');
    if !ok_name { return Err(format!("Name «{}»: nur Kleinbuchstaben, Ziffern, - und _ (höchstens 40 Zeichen).", s.name)); }
    if s.name == "lenzo" { return Err("Der Name «lenzo» ist für die Lenzo-Verbindung reserviert.".into()); }
    let ok_key = |k: &String| !k.is_empty() && k.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-');
    if !s.env.keys().all(ok_key) || !s.headers.keys().all(ok_key) { return Err(format!("{}: ungültiger Name einer Variable oder eines Headers.", s.name)); }
    if let Some(t) = &s.token_from {
        if t != "github" { return Err(format!("{}: unbekannte Anmeldung «{t}».", s.name)); }
    }
    match s.kind.as_str() {
        "stdio" => {
            if s.command.trim().is_empty() { return Err(format!("{}: Befehl fehlt.", s.name)); }
            if s.command.starts_with('-') { return Err(format!("{}: Der Befehl darf nicht mit - beginnen.", s.name)); }
        }
        "http" => {
            let u = s.url.trim();
            let local = u.starts_with("http://localhost") || u.starts_with("http://127.0.0.1");
            if !(u.starts_with("https://") || local) { return Err(format!("{}: Die Adresse muss mit https:// beginnen (oder http://localhost).", s.name)); }
        }
        _ => return Err(format!("{}: unbekannte Art.", s.name)),
    }
    Ok(())
}

pub fn load(app: &AppHandle) -> Vec<McpServer> {
    store_path(app).ok().and_then(|p| fs::read_to_string(p).ok()).and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

#[tauri::command]
pub fn mcp_list(app: AppHandle) -> Vec<McpServer> { load(&app) }

#[tauri::command]
pub fn mcp_save(app: AppHandle, servers: Vec<McpServer>) -> Result<(), String> {
    let mut seen = std::collections::HashSet::new();
    for s in &servers {
        check(s)?;
        if !seen.insert(&s.name) { return Err(format!("Den Namen «{}» gibt es zweimal.", s.name)); }
    }
    let path = store_path(&app)?;
    fs::create_dir_all(path.parent().ok_or("Kein App-Ordner.")?).map_err(|e| e.to_string())?;
    fs::write(path, serde_json::to_string_pretty(&servers).map_err(|e| e.to_string())?).map_err(|e| e.to_string())
}

/// Konfiguration im Format von Claude Code (--mcp-config) für die genannten, eingeschalteten Server
/// `token` liefert den Schlüssel für Server mit Anmeldung; ohne Schlüssel bleibt so ein Server weg.
fn config_for(servers: &[McpServer], names: &[String], token: impl Fn(&str) -> Option<String>) -> Option<Value> {
    let mut map = Map::new();
    for s in servers.iter().filter(|s| s.enabled && names.contains(&s.name) && check(s).is_ok()) {
        let v = if s.kind == "http" {
            let mut headers = s.headers.clone();
            if s.oauth || s.token_from.is_some() {
                // Eigene Anmeldung (oauth) oder die von GitHub; ohne Schlüssel bleibt der Server weg
                let key = if s.token_from.as_deref() == Some("github") { "github:" } else { "" };
                let Some(t) = token(&format!("{key}{}", s.name)) else { continue };
                headers.insert("Authorization".into(), format!("Bearer {t}"));
            }
            json!({ "type": "http", "url": s.url.trim(), "headers": headers })
        } else {
            json!({ "type": "stdio", "command": s.command.trim(), "args": s.args, "env": s.env })
        };
        map.insert(s.name.clone(), v);
    }
    (!map.is_empty()).then(|| json!({ "mcpServers": map }))
}

/// Schreibt die Konfiguration für eine Sitzung und gibt ihren Pfad zurück (None, wenn kein Server passt)
pub fn session_config(app: &AppHandle, session: u32, names: &[String], browser: bool, wissen: bool, vault: Option<&std::path::Path>) -> Result<Option<PathBuf>, String> {
    let token = |name: &str| match name.strip_prefix("github:") {
        Some(_) => crate::keys::get("github").ok().flatten(),
        None => crate::oauth::ensure_token(name),
    };
    let mut cfg = config_for(&load(app), names, token).unwrap_or_else(|| json!({ "mcpServers": {} }));
    // Browser-Steuerung (browsectl.rs): Lenzo selbst als MCP-Server, spricht über die lokale Brücke mit dem offenen Fenster
    if let (true, Some((port, key)), Ok(exe)) = (browser, crate::browsectl::bridge(), std::env::current_exe()) {
        cfg["mcpServers"]["lenzo-browser"] = json!({ "type": "stdio", "command": exe.to_string_lossy(), "args": ["--mcp", "browser"],
            "env": { "LENZO_BROWSER_PORT": port.to_string(), "LENZO_BROWSER_TOKEN": key } });
    }
    // Wissen (wissen_tools.rs): suchen, lesen, Tickets auflisten und anlegen, direkt im Ordner des Wissens
    if let (true, Ok(root), Ok(exe)) = (wissen, crate::wiki::root(app), std::env::current_exe()) {
        cfg["mcpServers"]["lenzo-wissen"] = json!({ "type": "stdio", "command": exe.to_string_lossy(), "args": ["--mcp", "wissen"],
            "env": { "LENZO_WISSEN_ROOT": root.to_string_lossy() } });
    }
    // Obsidian-Vault des Projekts (obsidian.rs): suchen, lesen frei, schreiben nur mit Freigabe
    if let (Some(v), Ok(exe)) = (vault, std::env::current_exe()) {
        cfg["mcpServers"]["lenzo-obsidian"] = json!({ "type": "stdio", "command": exe.to_string_lossy(), "args": ["--mcp", "obsidian"],
            "env": { "LENZO_OBSIDIAN_ROOT": v.to_string_lossy() } });
    }
    if cfg["mcpServers"].as_object().is_none_or(|m| m.is_empty()) { return Ok(None); }
    let path = app.path().app_data_dir().map_err(|e| e.to_string())?.join(format!("mcp-session-{session}.json"));
    fs::write(&path, cfg.to_string()).map_err(|e| e.to_string())?;
    Ok(Some(path))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn stdio(name: &str) -> McpServer {
        McpServer { name: name.into(), kind: "stdio".into(), command: "npx".into(), args: vec!["@playwright/mcp@latest".into()], url: String::new(), env: BTreeMap::new(), headers: BTreeMap::new(), enabled: true, agents: vec![], oauth: false, token_from: None }
    }

    #[test]
    fn checks_names_and_addresses() {
        assert!(check(&stdio("playwright")).is_ok());
        assert!(check(&stdio("Böse Name")).is_err());
        assert!(check(&stdio("lenzo")).is_err());
        let mut h = stdio("gh");
        h.kind = "http".into();
        h.url = "http://example.com".into();
        assert!(check(&h).is_err());
        h.url = "https://api.githubcopilot.com/mcp/".into();
        assert!(check(&h).is_ok());
        let mut bad = stdio("x");
        bad.command = "--evil".into();
        assert!(check(&bad).is_err());
    }

    #[test]
    fn config_only_has_chosen_enabled_servers() {
        let mut off = stdio("aus");
        off.enabled = false;
        let cfg = config_for(&[stdio("playwright"), off, stdio("context7")], &["playwright".into(), "aus".into()], |_| None).unwrap();
        let servers = cfg["mcpServers"].as_object().unwrap();
        assert_eq!(servers.keys().collect::<Vec<_>>(), ["playwright"]);
        assert!(config_for(&[stdio("a")], &[], |_| None).is_none());
        // Server mit Anmeldung: mit Schlüssel als Header dabei, ohne Schlüssel weggelassen
        let mut notion = stdio("notion");
        notion.kind = "http".into();
        notion.url = "https://mcp.notion.com/mcp".into();
        notion.oauth = true;
        let with = config_for(&[notion.clone()], &["notion".into()], |_| Some("abc".into())).unwrap();
        assert_eq!(with["mcpServers"]["notion"]["headers"]["Authorization"], "Bearer abc");
        assert!(config_for(&[notion], &["notion".into()], |_| None).is_none());
        // GitHub: Schlüssel der GitHub-Anmeldung, nur diese Quelle erlaubt
        let mut gh = stdio("github");
        gh.kind = "http".into();
        gh.url = "https://api.githubcopilot.com/mcp/".into();
        gh.token_from = Some("github".into());
        let cfg = config_for(&[gh.clone()], &["github".into()], |n| (n == "github:github").then(|| "gho_x".into())).unwrap();
        assert_eq!(cfg["mcpServers"]["github"]["headers"]["Authorization"], "Bearer gho_x");
        gh.token_from = Some("fremd".into());
        assert!(check(&gh).is_err());
    }
}
