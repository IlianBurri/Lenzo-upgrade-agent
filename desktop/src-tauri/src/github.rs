// GitHub: Anmelden per Knopfdruck im Browser, Repos auflisten und klonen, Pull Request öffnen.
// Die Client-ID kommt von lenzo.fun, das auch den Code tauscht. Der Schlüssel (Token) liegt im
// Schlüsselbund des Systems und geht nie an die Oberfläche.
use crate::{files::Root, git::git, keys, oauth};
use serde::Serialize;
use serde_json::{json, Value};
use std::path::PathBuf;
use tauri::State;

const UA: &str = "Lenzo-Desktop";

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

const LENZO: &str = "https://lenzo.fun";

/// Anmelden per Knopfdruck: Browser öffnet GitHub, nach «Authorize» kommt der Code an einen kurzen Empfänger
/// auf 127.0.0.1, lenzo.fun tauscht ihn mit dem geheimen App-Schlüssel gegen den Zugang. Gibt den Login-Namen zurück.
#[tauri::command]
pub async fn gh_login_browser() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let http = reqwest::blocking::Client::builder().timeout(std::time::Duration::from_secs(20)).user_agent(UA).build().map_err(|e| e.to_string())?;
        let cfg: Value = http.get(format!("{LENZO}/api/desktop/github/config")).send().map_err(|e| format!("lenzo.fun nicht erreichbar: {e}"))?.json().map_err(|e| e.to_string())?;
        let client_id = cfg["clientId"].as_str().ok_or_else(|| cfg["error"].as_str().unwrap_or("Keine Client-ID von lenzo.fun.").to_string())?.to_string();
        let listener = oauth::loopback()?;
        let redirect = format!("http://127.0.0.1:{}/callback", listener.port);
        let (verifier, state) = (oauth::random(48)?, oauth::random(24)?);
        let mut url = tauri::Url::parse("https://github.com/login/oauth/authorize").map_err(|e| e.to_string())?;
        url.query_pairs_mut().append_pair("client_id", &client_id).append_pair("redirect_uri", &redirect).append_pair("scope", "repo read:user")
            .append_pair("state", &state).append_pair("code_challenge", &oauth::challenge(&verifier)).append_pair("code_challenge_method", "S256");
        oauth::open_external(url.as_str())?;
        let code = oauth::wait_for_code(listener, &state)?;
        let res = http.post(format!("{LENZO}/api/desktop/github/token")).json(&json!({ "code": code, "redirectUri": redirect, "codeVerifier": verifier }))
            .send().map_err(|e| format!("lenzo.fun nicht erreichbar: {e}"))?;
        let v: Value = res.json().unwrap_or(Value::Null);
        let token = v["accessToken"].as_str().ok_or_else(|| v["error"].as_str().unwrap_or("Kein Schlüssel erhalten.").to_string())?;
        keys::entry("github")?.set_password(token).map_err(|e| format!("Schlüssel konnte nicht gespeichert werden: {e}"))?;
        api(reqwest::Method::GET, "/user", None).map(|u| u["login"].as_str().unwrap_or_default().to_string())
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

fn origin_repo(dir: &std::path::Path) -> Result<String, String> {
    let remote = git(dir, &["remote", "get-url", "origin"], None)?;
    repo_from_remote(&remote).ok_or_else(|| "origin zeigt nicht auf ein GitHub-Repo.".to_string())
}

#[derive(Serialize)]
pub struct Pull { number: u64, title: String, author: String, branch: String, url: String }

/// Offene Pull Requests des Repos (höchstens 30)
#[tauri::command]
pub async fn gh_pulls(root: State<'_, Root>, dir: String) -> Result<Vec<Pull>, String> {
    let dir = root.project(&dir)?;
    tauri::async_runtime::spawn_blocking(move || {
        let repo = origin_repo(&dir)?;
        let list = api(reqwest::Method::GET, &format!("/repos/{repo}/pulls?state=open&per_page=30"), None)?;
        Ok(list.as_array().cloned().unwrap_or_default().iter().map(|p| Pull {
            number: p["number"].as_u64().unwrap_or(0),
            title: p["title"].as_str().unwrap_or("").into(),
            author: p["user"]["login"].as_str().unwrap_or("").into(),
            branch: p["head"]["ref"].as_str().unwrap_or("").into(),
            url: p["html_url"].as_str().unwrap_or("").into(),
        }).collect())
    }).await.map_err(|e| e.to_string())?
}

/// Unterschiede eines Pull Requests als Text (für das Review). Gekürzt auf 150 000 Zeichen.
#[tauri::command]
pub async fn gh_pr_diff(root: State<'_, Root>, dir: String, number: u64) -> Result<String, String> {
    let dir = root.project(&dir)?;
    tauri::async_runtime::spawn_blocking(move || {
        let repo = origin_repo(&dir)?;
        let res = reqwest::blocking::Client::new().get(format!("https://api.github.com/repos/{repo}/pulls/{number}"))
            .bearer_auth(token()?).header("User-Agent", UA).header("Accept", "application/vnd.github.diff").header("X-GitHub-Api-Version", "2022-11-28")
            .send().map_err(|e| format!("GitHub nicht erreichbar: {e}"))?;
        if !res.status().is_success() { return Err(format!("GitHub antwortet {} auf den Diff.", res.status())); }
        Ok(res.text().map_err(|e| e.to_string())?.chars().take(150_000).collect())
    }).await.map_err(|e| e.to_string())?
}

/// Review als Kommentar in den Pull Request schreiben (nur auf Knopfdruck). Gibt die Adresse des Kommentars zurück.
#[tauri::command]
pub async fn gh_pr_comment(root: State<'_, Root>, dir: String, number: u64, body: String) -> Result<String, String> {
    let dir = root.project(&dir)?;
    if body.trim().is_empty() || body.len() > 60_000 { return Err("Der Kommentar ist leer oder zu lang.".into()); }
    tauri::async_runtime::spawn_blocking(move || {
        let repo = origin_repo(&dir)?;
        let c = api(reqwest::Method::POST, &format!("/repos/{repo}/issues/{number}/comments"), Some(json!({ "body": body })))?;
        c["html_url"].as_str().map(String::from).ok_or_else(|| "GitHub hat keine Adresse zurückgegeben.".into())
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
    }
}
