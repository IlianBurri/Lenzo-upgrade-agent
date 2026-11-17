// GitHub: Anmelden im Browser per Code (Device Flow), Repos auflisten und klonen, Pull Request öffnen.
// Die Client-ID der GitHub-OAuth-App ist kein Geheimnis und kommt aus den Einstellungen. Der Schlüssel (Token)
// liegt im Schlüsselbund des Systems und geht nie an die Oberfläche.
use crate::{files::Root, git::git, keys};
use serde::Serialize;
use serde_json::{json, Value};
use std::path::PathBuf;
use tauri::State;

const UA: &str = "Lenzo-Desktop";

fn client_id_ok(id: &str) -> Result<&str, String> {
    let id = id.trim();
    if id.len() >= 10 && id.len() <= 40 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '_') { Ok(id) }
    else { Err("Das sieht nicht nach einer Client-ID einer GitHub-App aus (z. B. Ov23li…).".into()) }
}

fn token() -> Result<String, String> {
    keys::get("github")?.ok_or_else(|| "Noch nicht mit GitHub verbunden.".to_string())
}

fn api(method: reqwest::Method, path: &str, body: Option<Value>) -> Result<Value, String> {
    let t = token()?;
    let mut req = reqwest::blocking::Client::new().request(method, format!("https://api.github.com{path}"))
        .bearer_auth(t).header("User-Agent", UA).header("Accept", "application/vnd.github+json").header("X-GitHub-Api-Version", "2022-11-28");
    if let Some(b) = body { req = req.json(&b); }
    let res = req.send().map_err(|e| format!("GitHub nicht erreichbar: {e}"))?;
    let status = res.status();
    let v: Value = res.json().unwrap_or(Value::Null);
    if status.is_success() { return Ok(v); }
    if status.as_u16() == 401 { return Err("GitHub lehnt die Anmeldung ab. Bitte neu verbinden.".into()); }
    let msg = v["errors"][0]["message"].as_str().or(v["message"].as_str()).unwrap_or("unbekannter Fehler");
    Err(format!("GitHub: {msg}"))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceCode { device_code: String, user_code: String, verification_uri: String, interval: u64, expires_in: u64 }

/// Schritt 1: Code holen. Die Oberfläche zeigt `user_code` und öffnet `verification_uri`.
#[tauri::command]
pub async fn gh_device_start(client_id: String) -> Result<DeviceCode, String> {
    let id = client_id_ok(&client_id)?.to_string();
    tauri::async_runtime::spawn_blocking(move || {
        let v: Value = reqwest::blocking::Client::new().post("https://github.com/login/device/code")
            .header("Accept", "application/json").header("User-Agent", UA)
            .json(&json!({ "client_id": id, "scope": "repo read:user" }))
            .send().map_err(|e| format!("GitHub nicht erreichbar: {e}"))?.json().map_err(|e| e.to_string())?;
        if let Some(err) = v["error"].as_str() {
            return Err(if err == "device_flow_disabled" { "Bei dieser GitHub-App ist «Device Flow» nicht eingeschaltet.".into() } else { format!("GitHub: {err}") });
        }
        Ok(DeviceCode {
            device_code: v["device_code"].as_str().ok_or("Antwort ohne Code.")?.into(),
            user_code: v["user_code"].as_str().unwrap_or_default().into(),
            verification_uri: v["verification_uri"].as_str().unwrap_or("https://github.com/login/device").into(),
            interval: v["interval"].as_u64().unwrap_or(5),
            expires_in: v["expires_in"].as_u64().unwrap_or(900),
        })
    }).await.map_err(|e| e.to_string())?
}

/// Schritt 2: nachfragen, ob du im Browser bestätigt hast. "ok", "warten" oder "langsamer"; sonst Fehler.
#[tauri::command]
pub async fn gh_device_poll(client_id: String, device_code: String) -> Result<String, String> {
    let id = client_id_ok(&client_id)?.to_string();
    tauri::async_runtime::spawn_blocking(move || {
        let v: Value = reqwest::blocking::Client::new().post("https://github.com/login/oauth/access_token")
            .header("Accept", "application/json").header("User-Agent", UA)
            .json(&json!({ "client_id": id, "device_code": device_code, "grant_type": "urn:ietf:params:oauth:grant-type:device_code" }))
            .send().map_err(|e| format!("GitHub nicht erreichbar: {e}"))?.json().map_err(|e| e.to_string())?;
        if let Some(t) = v["access_token"].as_str() {
            keys::entry("github")?.set_password(t).map_err(|e| format!("Schlüssel konnte nicht gespeichert werden: {e}"))?;
            return Ok("ok".into());
        }
        match v["error"].as_str() {
            Some("authorization_pending") => Ok("warten".into()),
            Some("slow_down") => Ok("langsamer".into()),
            Some("expired_token") => Err("Der Code ist abgelaufen. Bitte neu starten.".into()),
            Some("access_denied") => Err("Im Browser abgelehnt.".into()),
            Some(e) => Err(format!("GitHub: {e}")),
            None => Err("Unerwartete Antwort von GitHub.".into()),
        }
    }).await.map_err(|e| e.to_string())?
}

/// Angemeldeter Benutzer (Login-Name) oder None
#[tauri::command]
pub async fn gh_user() -> Result<Option<String>, String> {
    if keys::get("github")?.is_none() { return Ok(None); }
    tauri::async_runtime::spawn_blocking(|| api(reqwest::Method::GET, "/user", None).map(|v| v["login"].as_str().map(String::from)))
        .await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn gh_logout() -> Result<(), String> {
    match keys::entry("github")?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Repo { full_name: String, description: String, private: bool, updated_at: String, language: String }

/// Deine Repos, zuletzt geänderte zuerst (bis 300)
#[tauri::command]
pub async fn gh_repos() -> Result<Vec<Repo>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let mut out = Vec::new();
        for page in 1..=3 {
            let v = api(reqwest::Method::GET, &format!("/user/repos?per_page=100&sort=updated&page={page}"), None)?;
            let list = v.as_array().cloned().unwrap_or_default();
            let n = list.len();
            out.extend(list.into_iter().map(|r| Repo {
                full_name: r["full_name"].as_str().unwrap_or_default().into(),
                description: r["description"].as_str().unwrap_or_default().into(),
                private: r["private"].as_bool().unwrap_or(false),
                updated_at: r["updated_at"].as_str().unwrap_or_default().into(),
                language: r["language"].as_str().unwrap_or_default().into(),
            }));
            if n < 100 { break; }
        }
        Ok(out)
    }).await.map_err(|e| e.to_string())?
}

fn valid_full_name(n: &str) -> bool {
    let mut parts = n.split('/');
    let ok = |p: Option<&str>| p.is_some_and(|p| !p.is_empty() && !p.starts_with('.') && !p.starts_with('-') && p.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.')));
    ok(parts.next()) && ok(parts.next()) && parts.next().is_none()
}

/// Klont ein Repo in einen neuen Unterordner von `parent` und gibt den Pfad zurück
#[tauri::command]
pub async fn gh_clone(full_name: String, parent: String) -> Result<String, String> {
    if !valid_full_name(&full_name) { return Err("Ungültiger Repo-Name.".into()); }
    let parent = PathBuf::from(parent).canonicalize().map_err(|e| e.to_string())?;
    if !parent.is_dir() { return Err("Das ist kein Ordner.".into()); }
    let name = full_name.split('/').nth(1).unwrap_or("repo").to_string();
    let dest = parent.join(&name);
    if dest.exists() { return Err(format!("Im gewählten Ordner gibt es «{name}» schon.")); }
    let t = keys::get("github")?;
    tauri::async_runtime::spawn_blocking(move || {
        let url = format!("https://github.com/{full_name}.git");
        git(&parent, &["clone", "--", &url, &name], t.as_deref())?;
        Ok(dest.to_string_lossy().into_owned())
    }).await.map_err(|e| e.to_string())?
}

/// owner/repo aus der Adresse von origin (https oder ssh)
pub fn repo_from_remote(url: &str) -> Option<String> {
    let rest = url.trim().strip_prefix("https://github.com/").or_else(|| url.trim().strip_prefix("git@github.com:"))?;
    let name = rest.trim_end_matches('/').trim_end_matches(".git").to_string();
    valid_full_name(&name).then_some(name)
}

/// Pull Request vom aktuellen Branch in den Standard-Branch des Repos. Gibt die Adresse zurück.
#[tauri::command]
pub async fn gh_create_pr(root: State<'_, Root>, dir: String, title: String, body: String) -> Result<String, String> {
    let dir = root.project(&dir)?;
    tauri::async_runtime::spawn_blocking(move || {
        let remote = git(&dir, &["remote", "get-url", "origin"], None)?;
        let repo = repo_from_remote(&remote).ok_or("origin zeigt nicht auf ein GitHub-Repo.")?;
        let head = git(&dir, &["rev-parse", "--abbrev-ref", "HEAD"], None)?.trim().to_string();
        let info = api(reqwest::Method::GET, &format!("/repos/{repo}"), None)?;
        let base = info["default_branch"].as_str().unwrap_or("main").to_string();
        if head == base { return Err("Du bist auf dem Haupt-Branch. Leg zuerst einen eigenen Branch an und pushe ihn.".into()); }
        let title = if title.trim().is_empty() { head.clone() } else { title.trim().chars().take(200).collect() };
        let pr = api(reqwest::Method::POST, &format!("/repos/{repo}/pulls"), Some(json!({ "title": title, "head": head, "base": base, "body": body })))?;
        pr["html_url"].as_str().map(String::from).ok_or_else(|| "GitHub hat keine Adresse zurückgegeben.".into())
    }).await.map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_and_remotes() {
        assert!(valid_full_name("IlianBurri/Lenzo-upgrade-agent"));
        assert!(!valid_full_name("../etc"));
        assert!(!valid_full_name("a/b/c"));
        assert!(!valid_full_name("-x/y"));
        assert_eq!(repo_from_remote("https://github.com/IlianBurri/Lenzo-upgrade-agent.git\n").as_deref(), Some("IlianBurri/Lenzo-upgrade-agent"));
        assert_eq!(repo_from_remote("git@github.com:a/b.git").as_deref(), Some("a/b"));
        assert_eq!(repo_from_remote("https://gitlab.com/a/b.git"), None);
        assert!(client_id_ok("Ov23liAbCdEf123456").is_ok());
        assert!(client_id_ok("x; rm").is_err());
    }
}
