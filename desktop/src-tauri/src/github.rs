// GitHub: Anmelden mit Gerätecode, Repos auflisten und klonen, Pull Request öffnen. Ohne Lenzo-Server:
// die App spricht direkt mit GitHub. Der Schlüssel (Token) liegt im Schlüsselbund des Systems und geht nie
// an die Oberfläche.
use crate::{files::Root, git::git, keys, oauth};
use serde::Serialize;
use serde_json::{json, Value};
use std::{path::PathBuf, sync::Mutex};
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

/// Client-ID der OAuth-App «Lenzo» auf GitHub (mit «Enable Device Flow»). Sie ist öffentlich und steht darum hier.
/// Wer Lenzo mit einer eigenen App baut, setzt LENZO_GITHUB_CLIENT_ID. Ein geheimer App-Schlüssel ist für den
/// Gerätecode nicht nötig, darum braucht die Anmeldung keinen Lenzo-Server.
const CLIENT_ID: &str = match option_env!("LENZO_GITHUB_CLIENT_ID") {
    Some(id) if !id.is_empty() => id,
    _ => "Ov23lijrR5wMew6cEx6p",
};

/// Gerätecode, auf den gerade gewartet wird (nur einer gleichzeitig)
static PENDING: Mutex<Option<(String, u64)>> = Mutex::new(None);

fn http() -> Result<reqwest::blocking::Client, String> {
    reqwest::blocking::Client::builder().timeout(std::time::Duration::from_secs(20)).user_agent(UA).build().map_err(|e| e.to_string())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceCode { user_code: String, verification_uri: String }

/// Anmelden, Schritt 1: GitHub gibt einen kurzen Code, den du auf github.com/login/device eingibst.
/// Die Seite öffnet sich im Browser. Danach wartet gh_login_wait, bis du bestätigt hast.
#[tauri::command]
pub async fn gh_login_start() -> Result<DeviceCode, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let v: Value = http()?.post("https://github.com/login/device/code").header("Accept", "application/json")
            .form(&[("client_id", CLIENT_ID), ("scope", "repo read:user")]).send().map_err(|e| format!("GitHub nicht erreichbar: {e}"))?
            .json().map_err(|e| e.to_string())?;
        let code = v["device_code"].as_str().ok_or_else(|| v["error_description"].as_str().unwrap_or("GitHub hat keinen Code geschickt.").to_string())?;
        *PENDING.lock().map_err(|e| e.to_string())? = Some((code.to_string(), v["interval"].as_u64().unwrap_or(5)));
        let out = DeviceCode {
            user_code: v["user_code"].as_str().unwrap_or_default().into(),
            verification_uri: v["verification_uri"].as_str().unwrap_or("https://github.com/login/device").into(),
        };
        let _ = oauth::open_external(&out.verification_uri);
        Ok(out)
    }).await.map_err(|e| e.to_string())?
}

/// Anmelden, Schritt 2: wartet, bis du den Code auf GitHub bestätigt hast (höchstens 15 Minuten).
/// Der Schlüssel kommt in den Schlüsselbund, zurück kommt der Login-Name.
#[tauri::command]
pub async fn gh_login_wait() -> Result<String, String> {
    let (code, mut every) = PENDING.lock().map_err(|e| e.to_string())?.clone().ok_or("Zuerst den Code holen.")?;
    tauri::async_runtime::spawn_blocking(move || {
        let http = http()?;
        let until = std::time::Instant::now() + std::time::Duration::from_secs(15 * 60);
        while std::time::Instant::now() < until {
            std::thread::sleep(std::time::Duration::from_secs(every));
            // Abgebrochen oder neu gestartet: dieser Durchlauf hört auf
            if PENDING.lock().map_err(|e| e.to_string())?.as_ref().map(|p| &p.0) != Some(&code) { return Err("Abgebrochen.".into()); }
            let v: Value = http.post("https://github.com/login/oauth/access_token").header("Accept", "application/json")
                .form(&[("client_id", CLIENT_ID), ("device_code", code.as_str()), ("grant_type", "urn:ietf:params:oauth:grant-type:device_code")])
                .send().map_err(|e| format!("GitHub nicht erreichbar: {e}"))?.json().map_err(|e| e.to_string())?;
            if let Some(token) = v["access_token"].as_str() {
                *PENDING.lock().map_err(|e| e.to_string())? = None;
                keys::entry("github")?.set_password(token).map_err(|e| format!("Schlüssel konnte nicht gespeichert werden: {e}"))?;
                return api(reqwest::Method::GET, "/user", None).map(|u| u["login"].as_str().unwrap_or_default().to_string());
            }
            match v["error"].as_str() {
                Some("authorization_pending") => {}
                Some("slow_down") => every += 5,
                Some("expired_token") => return Err("Der Code ist abgelaufen. Bitte nochmal anmelden.".into()),
                Some("access_denied") => return Err("Auf GitHub abgelehnt.".into()),
                _ => return Err(v["error_description"].as_str().unwrap_or("GitHub-Anmeldung fehlgeschlagen.").to_string()),
            }
        }
        Err("Zeit abgelaufen. Bitte nochmal anmelden.".into())
    }).await.map_err(|e| e.to_string())?
}

/// Wartende Anmeldung abbrechen
#[tauri::command]
pub fn gh_login_cancel() -> Result<(), String> {
    *PENDING.lock().map_err(|e| e.to_string())? = None;
    Ok(())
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

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PullInfo {
    number: u64, title: String, author: String, branch: String, base: String, url: String, sha: String,
    /// offen, gemergt oder zu
    state: &'static str,
    draft: bool,
    /// ja, konflikt, gesperrt (GitHub verlangt noch etwas) oder rechnet (GitHub weiss es noch nicht)
    merge: &'static str,
    /// Der Branch liegt im selben Repo, nicht in einer fremden Kopie
    own: bool,
    files: u64, added: u64, removed: u64,
    checks: Vec<Check>,
}

fn pull_from(p: &Value, checks: Vec<Check>) -> PullInfo {
    let s = |v: &Value| v.as_str().unwrap_or("").to_string();
    PullInfo {
        number: p["number"].as_u64().unwrap_or(0), title: s(&p["title"]), author: s(&p["user"]["login"]), branch: s(&p["head"]["ref"]), base: s(&p["base"]["ref"]), url: s(&p["html_url"]), sha: s(&p["head"]["sha"]),
        state: if p["merged"] == true { "gemergt" } else if p["state"] == "open" { "offen" } else { "zu" },
        draft: p["draft"] == true,
        merge: match (p["mergeable"].as_bool(), p["mergeable_state"].as_str()) {
            (None, _) => "rechnet", (Some(false), _) => "konflikt", (_, Some("blocked")) => "gesperrt", _ => "ja",
        },
        own: p["head"]["repo"]["full_name"].is_string() && p["head"]["repo"]["full_name"] == p["base"]["repo"]["full_name"],
        files: p["changed_files"].as_u64().unwrap_or(0), added: p["additions"].as_u64().unwrap_or(0), removed: p["deletions"].as_u64().unwrap_or(0), checks,
    }
}

/// Ein Pull Request mit den Prüfungen genau seines letzten Stands auf GitHub
#[tauri::command]
pub async fn gh_pr(root: State<'_, Root>, dir: String, number: u64) -> Result<PullInfo, String> {
    let dir = root.project(&dir)?;
    tauri::async_runtime::spawn_blocking(move || {
        let repo = origin_repo(&dir)?;
        let p = api(reqwest::Method::GET, &format!("/repos/{repo}/pulls/{number}"), None)?;
        let sha = p["head"]["sha"].as_str().unwrap_or("");
        let runs = api(reqwest::Method::GET, &format!("/repos/{repo}/commits/{sha}/check-runs?per_page=100"), None)?;
        let status = api(reqwest::Method::GET, &format!("/repos/{repo}/commits/{sha}/status?per_page=100"), None)?;
        Ok(pull_from(&p, checks_from(&runs, &status)))
    }).await.map_err(|e| e.to_string())?
}

const MOVED: &str = "Der Pull Request hat sich inzwischen geändert. Schau ihn dir nochmals an.";
/// Darf genau dieser Stand hinein? Ok(true): er ist es schon.
fn may_merge(p: &PullInfo, sha: &str) -> Result<bool, String> {
    if p.state == "gemergt" { return Ok(true); }
    if p.state != "offen" { return Err("Dieser Pull Request ist geschlossen.".into()); }
    if sha.is_empty() || p.sha != sha { return Err(MOVED.into()); }
    if p.draft { return Err("Dieser Pull Request ist noch ein Entwurf. Gib ihn zuerst auf GitHub frei.".into()); }
    if p.merge == "konflikt" { return Err("Dieser Pull Request passt nicht mehr zum Haupt-Branch. Lass zuerst die Konflikte lösen.".into()); }
    Ok(false)
}
/// Was das Repo erlaubt. Ein Merge-Commit zuerst: so bleiben die einzelnen Schritte sichtbar.
fn merge_method(repo: &Value) -> &'static str {
    if repo["allow_merge_commit"] != false { "merge" } else if repo["allow_squash_merge"] != false { "squash" } else { "rebase" }
}

/// Mergen, nur auf deinen Knopfdruck und nur genau den Stand, den du gesehen hast (`sha`). GitHub prüft das nochmals.
#[tauri::command]
pub async fn gh_pr_merge(root: State<'_, Root>, dir: String, number: u64, sha: String) -> Result<(), String> {
    let dir = root.project(&dir)?;
    tauri::async_runtime::spawn_blocking(move || {
        let repo = origin_repo(&dir)?;
        let p = pull_from(&api(reqwest::Method::GET, &format!("/repos/{repo}/pulls/{number}"), None)?, vec![]);
        if may_merge(&p, &sha)? { return Ok(()); }
        let method = merge_method(&api(reqwest::Method::GET, &format!("/repos/{repo}"), None)?);
        api(reqwest::Method::PUT, &format!("/repos/{repo}/pulls/{number}/merge"), Some(json!({ "sha": sha, "merge_method": method }))).map(|_| ())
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

#[derive(Serialize, Debug, PartialEq)]
pub struct Check { id: u64, name: String, state: &'static str, url: String, log: bool, summary: String }
#[derive(Serialize)]
pub struct Checks { branch: String, sha: String, checks: Option<Vec<Check>> }

/// Prüfungen (Check Runs) und ältere Commit-Status in einer Liste
fn checks_from(runs: &Value, status: &Value) -> Vec<Check> {
    let s = |v: &Value| v.as_str().unwrap_or("").to_string();
    let mut out: Vec<Check> = runs["check_runs"].as_array().into_iter().flatten().map(|r| Check {
        id: r["id"].as_u64().unwrap_or(0),
        name: s(&r["name"]),
        state: match (r["status"].as_str(), r["conclusion"].as_str()) {
            (Some("completed"), Some("success")) => "gut",
            (Some("completed"), Some("failure" | "timed_out" | "action_required" | "startup_failure")) => "rot",
            (Some("completed"), _) => "egal",
            _ => "laeuft",
        },
        url: s(&r["html_url"]),
        log: r["app"]["slug"] == "github-actions",
        summary: [s(&r["output"]["title"]), s(&r["output"]["summary"])].join("\n").trim().chars().take(4000).collect(),
    }).collect();
    out.extend(status["statuses"].as_array().into_iter().flatten().map(|r| Check {
        id: r["id"].as_u64().unwrap_or(0),
        name: s(&r["context"]),
        state: match r["state"].as_str() { Some("success") => "gut", Some("failure" | "error") => "rot", _ => "laeuft" },
        url: s(&r["target_url"]),
        log: false,
        summary: s(&r["description"]),
    }));
    out
}

/// Prüfungen des letzten Stands, der vom aktuellen Branch auf GitHub liegt
#[tauri::command]
pub async fn gh_checks(root: State<'_, Root>, dir: String) -> Result<Checks, String> {
    let dir = root.project(&dir)?;
    tauri::async_runtime::spawn_blocking(move || {
        let repo = origin_repo(&dir)?;
        let branch = git(&dir, &["rev-parse", "--abbrev-ref", "HEAD"], None)?.trim().to_string();
        let Ok(sha) = git(&dir, &["rev-parse", "--verify", "-q", &format!("refs/remotes/origin/{branch}")], None) else { return Ok(Checks { branch, sha: String::new(), checks: None }) };
        let sha = sha.trim().to_string();
        let runs = api(reqwest::Method::GET, &format!("/repos/{repo}/commits/{sha}/check-runs?per_page=100"), None)?;
        let status = api(reqwest::Method::GET, &format!("/repos/{repo}/commits/{sha}/status?per_page=100"), None)?;
        Ok(Checks { branch, sha, checks: Some(checks_from(&runs, &status)) })
    }).await.map_err(|e| e.to_string())?
}

/// Ausgabe einer GitHub Action, die letzten 400 kB
#[tauri::command]
pub async fn gh_check_log(root: State<'_, Root>, dir: String, id: u64) -> Result<String, String> {
    let dir = root.project(&dir)?;
    tauri::async_runtime::spawn_blocking(move || {
        let repo = origin_repo(&dir)?;
        // GitHub leitet auf einen anderen Server weiter, dorthin schickt reqwest den Schlüssel nicht mit
        let res = reqwest::blocking::Client::new().get(format!("https://api.github.com/repos/{repo}/actions/jobs/{id}/logs"))
            .bearer_auth(token()?).header("User-Agent", UA).header("X-GitHub-Api-Version", "2022-11-28")
            .send().map_err(|e| format!("GitHub nicht erreichbar: {e}"))?;
        if !res.status().is_success() { return Err(format!("GitHub antwortet {} auf die Ausgabe.", res.status())); }
        let text = res.text().map_err(|e| e.to_string())?;
        Ok(text[text.ceil_char_boundary(text.len().saturating_sub(400_000))..].to_string())
    }).await.map_err(|e| e.to_string())?
}

#[derive(Serialize)]
pub struct Issue { number: u64, title: String, author: String, body: String, labels: Vec<String>, url: String }

/// GitHub führt Pull Requests auch als Issues, die fallen hier weg
fn issues_from(list: &Value) -> Vec<Issue> {
    list.as_array().into_iter().flatten().filter(|i| i["pull_request"].is_null()).map(|i| Issue {
        number: i["number"].as_u64().unwrap_or(0),
        title: i["title"].as_str().unwrap_or("").into(),
        author: i["user"]["login"].as_str().unwrap_or("").into(),
        body: i["body"].as_str().unwrap_or("").chars().take(20_000).collect(),
        labels: i["labels"].as_array().into_iter().flatten().filter_map(|l| l["name"].as_str().map(String::from)).collect(),
        url: i["html_url"].as_str().unwrap_or("").into(),
    }).collect()
}

/// Offene Issues des Repos, neueste zuerst (aus den letzten 100 Einträgen)
#[tauri::command]
pub async fn gh_issues(root: State<'_, Root>, dir: String) -> Result<Vec<Issue>, String> {
    let dir = root.project(&dir)?;
    tauri::async_runtime::spawn_blocking(move || {
        let repo = origin_repo(&dir)?;
        Ok(issues_from(&api(reqwest::Method::GET, &format!("/repos/{repo}/issues?state=open&per_page=100"), None)?))
    }).await.map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_checks_and_issues() {
        let run = |status: &str, end: Value, app: &str| json!({ "id": 7, "name": "Tests", "status": status, "conclusion": end, "html_url": "https://x", "app": { "slug": app }, "output": { "title": "T", "summary": null } });
        let c = checks_from(&json!({ "check_runs": [run("completed", json!("failure"), "github-actions"), run("in_progress", Value::Null, "vercel"), run("completed", json!("skipped"), "a"), run("completed", json!("success"), "a")] }),
            &json!({ "statuses": [{ "id": 1, "context": "Vercel", "state": "error", "target_url": null, "description": "kaputt" }] }));
        assert_eq!(c.iter().map(|x| x.state).collect::<Vec<_>>(), ["rot", "laeuft", "egal", "gut", "rot"]);
        assert!(c[0].log && !c[1].log && c[0].summary == "T" && c[4].summary == "kaputt");
        let i = issues_from(&json!([{ "number": 3, "title": "A", "body": null, "user": { "login": "x" }, "labels": [{ "name": "bug" }] }, { "number": 4, "title": "PR", "pull_request": {} }]));
        assert_eq!((i.len(), i[0].number, i[0].labels.clone()), (1, 3, vec!["bug".to_string()]));
    }

    #[test]
    fn merges_only_what_you_saw() {
        let pr = |change: Value| {
            let mut p = json!({ "number": 12, "title": "A", "state": "open", "merged": false, "mergeable": true, "mergeable_state": "clean", "head": { "sha": "abc", "ref": "lenzo/a", "repo": { "full_name": "a/b" } }, "base": { "ref": "main", "repo": { "full_name": "a/b" } }, "changed_files": 6, "additions": 184, "deletions": 23 });
            for (k, v) in change.as_object().unwrap() { p[k] = v.clone(); }
            pull_from(&p, vec![])
        };
        assert_eq!(may_merge(&pr(json!({})), "abc"), Ok(false));
        assert_eq!(may_merge(&pr(json!({})), "alt"), Err(MOVED.into()));
        assert_eq!(may_merge(&pr(json!({})), ""), Err(MOVED.into()));
        // Zweimal getippt: schon erledigt ist kein Fehler
        assert_eq!(may_merge(&pr(json!({ "state": "closed", "merged": true })), "alt"), Ok(true));
        assert!(may_merge(&pr(json!({ "state": "closed" })), "abc").is_err());
        assert!(may_merge(&pr(json!({ "draft": true })), "abc").is_err());
        assert!(may_merge(&pr(json!({ "mergeable": false })), "abc").is_err());
        assert_eq!(pr(json!({ "mergeable": null })).merge, "rechnet");
        assert_eq!(pr(json!({ "mergeable_state": "blocked" })).merge, "gesperrt");
        assert!(pr(json!({})).own && !pr(json!({ "head": { "sha": "abc", "ref": "x", "repo": { "full_name": "fremd/b" } } })).own && !pr(json!({ "head": { "sha": "abc", "ref": "x", "repo": null } })).own);
        assert_eq!(merge_method(&json!({})), "merge");
        assert_eq!(merge_method(&json!({ "allow_merge_commit": false, "allow_squash_merge": true })), "squash");
        assert_eq!(merge_method(&json!({ "allow_merge_commit": false, "allow_squash_merge": false })), "rebase");
    }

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
