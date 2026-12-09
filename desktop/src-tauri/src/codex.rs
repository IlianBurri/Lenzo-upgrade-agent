// Zweites Chat-Backend: das lokale `codex`-CLI. Anders als claude läuft es nicht dauerhaft, sondern pro Nachricht
// (`codex exec --json`, ab der zweiten mit `resume <Thread>`). Die Anmeldung bleibt bei Codex selbst.
// Die Lenzo-Werkzeuge kommen nur für diesen Aufruf per `-c` dazu, der Schlüssel per Umgebungsvariable:
// die Codex-Konfiguration des Nutzers wird nicht verändert.
use crate::{files::Root, lenzo, proc::NoWindow};
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    io::{self, BufRead, BufReader, Write},
    path::Path,
    process::{Child, Command, Stdio},
    sync::{
        atomic::{AtomicU32, Ordering},
        Arc, Mutex,
    },
    thread,
};
use tauri::{AppHandle, Emitter, Manager, State};

const KEY_VAR: &str = "LENZO_MCP_KEY";

struct Chat {
    mode: String,
    model: String,
    effort: String,
    web: bool,
    sandbox: String,
    dir: std::path::PathBuf,
    thread_id: Arc<Mutex<Option<String>>>,
    child: Option<Child>,
}

#[derive(Default)]
pub struct Sessions {
    map: Mutex<HashMap<u32, Chat>>,
    next: AtomicU32,
}

/// `sandbox`: was die Rechte des Agenten erlauben (read-only, workspace-write, full). Der Modus «plan» liest immer nur.
fn args(mode: &str, model: &str, effort: &str, web: bool, sandbox: &str, thread_id: Option<&str>, lenzo: bool) -> Vec<String> {
    let mut a: Vec<String> = ["exec", "--json", "--skip-git-repo-check", "-c", "approval_policy=never"].map(String::from).into();
    if !model.is_empty() {
        a.extend(["-m".into(), model.into()]);
    }
    // Denkstärke aus der Modellauswahl, auf die Stufen von Codex abgebildet
    if let Some(e) = crate::model::codex_effort(effort) {
        a.extend(["-c".into(), format!("model_reasoning_effort={e}")]);
    }
    // Websuche nur für Agenten mit Browser-Zugriff (bei Codex standardmässig aus)
    if web {
        a.extend(["-c".into(), "tools.web_search=true".into()]);
    }
    match (mode, sandbox) {
        ("plan", _) | (_, "read-only") => a.extend(["-s".into(), "read-only".into()]),
        ("bypassPermissions" | "default", "full") => a.push("--dangerously-bypass-approvals-and-sandbox".into()),
        _ => a.extend(["-s".into(), "workspace-write".into()]),
    }
    if lenzo {
        // Ohne Anführungszeichen: nicht als TOML lesbare Werte nimmt Codex wörtlich (und cmd.exe verschluckt nichts)
        for c in [
            "mcp_servers.lenzo.url=https://lenzo.fun/api/mcp".to_string(),
            format!("mcp_servers.lenzo.bearer_token_env_var={KEY_VAR}"),
            "mcp_servers.lenzo.default_tools_approval_mode=approve".to_string(),
        ] {
            a.extend(["-c".into(), c]);
        }
    }
    if let Some(id) = thread_id {
        a.extend(["resume".into(), id.into()]);
    }
    a
}

/// npm legt unter Windows `codex.cmd` an, ein Installer `codex.exe`
fn spawn_codex(args: &[String], dir: &Path, key: Option<&str>) -> io::Result<Child> {
    let mut last = io::Error::from(io::ErrorKind::NotFound);
    for program in ["codex", "codex.cmd"] {
        let mut cmd = Command::new(program);
        cmd.args(args).current_dir(dir).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).no_window();
        if let Some(k) = key {
            cmd.env(KEY_VAR, k);
        }
        match cmd.spawn() {
            Err(e) if e.kind() == io::ErrorKind::NotFound => last = e,
            r => return r,
        }
    }
    Err(last)
}

// Die Argumente kommen einzeln aus der Oberfläche (invoke)
#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub fn codex_start(root: State<Root>, sessions: State<Sessions>, dir: String, mode: String, model: String, web: bool, sandbox: String, effort: Option<String>, resume: Option<String>) -> Result<u32, String> {
    crate::model::check(&model)?;
    let effort = effort.unwrap_or_default();
    crate::model::effort(&effort)?;
    if !matches!(mode.as_str(), "plan" | "default" | "acceptEdits" | "bypassPermissions") {
        return Err("Unbekannter Modus.".into());
    }
    if !matches!(sandbox.as_str(), "read-only" | "workspace-write" | "full") {
        return Err("Unbekannte Sandbox.".into());
    }
    let thread = crate::model::session(resume.as_deref())?.map(String::from);
    let dir = root.project(&dir)?;
    let id = sessions.next.fetch_add(1, Ordering::Relaxed) + 1;
    sessions.map.lock().unwrap().insert(id, Chat { mode, model, effort, web, sandbox, dir, thread_id: Arc::new(Mutex::new(thread)), child: None });
    Ok(id)
}

#[tauri::command]
pub fn codex_send(app: AppHandle, sessions: State<Sessions>, id: u32, text: String) -> Result<(), String> {
    let key = lenzo::key(&app);
    let mut map = sessions.map.lock().unwrap();
    let chat = map.get_mut(&id).ok_or("Sitzung nicht gefunden.")?;
    let dir = chat.dir.clone();
    if chat.child.is_some() {
        return Err("Codex arbeitet noch.".into());
    }
    let resume = chat.thread_id.lock().unwrap().clone();
    let mut child = spawn_codex(&args(&chat.mode, &chat.model, &chat.effort, chat.web, &chat.sandbox, resume.as_deref(), key.is_some()), &dir, key.as_deref())
        .map_err(|e| format!("codex konnte nicht gestartet werden: {e}. Ist Codex installiert und angemeldet (codex login)?"))?;
    // Der Auftrag geht über stdin: keine Längengrenze, kein Quoting über cmd.exe
    let mut stdin = child.stdin.take().unwrap();
    let stdout = child.stdout.take().unwrap();
    let stderr = child.stderr.take().unwrap();
    chat.child = Some(child);
    let thread_id = chat.thread_id.clone();
    drop(map);

    let a = app.clone();
    thread::spawn(move || {
        let _ = stdin.write_all(text.as_bytes());
        drop(stdin);
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            if let Ok(v) = serde_json::from_str::<Value>(&line) {
                if v["type"] == "thread.started" {
                    *thread_id.lock().unwrap() = v["thread_id"].as_str().map(String::from);
                }
            }
            let _ = a.emit("codex", json!({ "id": id, "line": line }));
        }
        // Prozess zu Ende: Ergebnis holen, falls die Sitzung noch existiert
        let child = a.state::<Sessions>().map.lock().unwrap().get_mut(&id).and_then(|c| c.child.take());
        if let Some(mut child) = child {
            let ok = child.wait().map(|s| s.success()).unwrap_or(false);
            let _ = a.emit("codex", json!({ "id": id, "turnEnd": true, "ok": ok }));
        }
    });
    thread::spawn(move || {
        for line in BufReader::new(stderr).lines().map_while(Result::ok) {
            let _ = app.emit("codex", json!({ "id": id, "err": line }));
        }
    });
    Ok(())
}

#[tauri::command]
pub fn codex_stop(sessions: State<Sessions>, id: u32) {
    if let Some(mut chat) = sessions.map.lock().unwrap().remove(&id) {
        if let Some(mut child) = chat.child.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::args;

    #[test]
    fn builds_args() {
        let a = args("plan", "", "", false, "full", None, false);
        assert!(a.windows(2).any(|w| w == ["-s", "read-only"]));
        assert!(!a.iter().any(|x| x.contains("lenzo")) && !a.contains(&"resume".to_string()));
        assert!(!a.iter().any(|x| x.contains("web_search")));
        assert!(args("plan", "", "", true, "full", None, false).iter().any(|x| x == "tools.web_search=true"));
        assert!(args("default", "", "max", false, "full", None, false).iter().any(|x| x == "model_reasoning_effort=high"));

        let b = args("bypassPermissions", "", "", false, "full", Some("t-1"), true);
        assert!(b.contains(&"--dangerously-bypass-approvals-and-sandbox".to_string()));
        assert!(b.iter().any(|x| x == "mcp_servers.lenzo.bearer_token_env_var=LENZO_MCP_KEY"));
        // Optionen vor «resume», sonst liest Codex sie nicht
        assert_eq!(&b[b.len() - 2..], ["resume", "t-1"]);
        assert!(!b.iter().any(|x| x.contains("relvo_mcp_")));
    }

    #[test]
    fn sandbox_follows_rights() {
        let has = |a: &[String], s: &str| a.windows(2).any(|w| w[0] == "-s" && w[1] == s);
        assert!(has(&args("default", "", "", false, "read-only", None, false), "read-only"));
        assert!(has(&args("default", "", "", false, "workspace-write", None, false), "workspace-write"));
        assert!(args("default", "", "", false, "full", None, false).contains(&"--dangerously-bypass-approvals-and-sandbox".to_string()));
        assert!(has(&args("plan", "", "", false, "full", None, false), "read-only"));
    }

    #[test]
    fn passes_model_only_when_set() {
        let with = args("plan", "gpt-5.5", "", false, "full", None, false);
        assert_eq!(with.windows(2).find(|w| w[0] == "-m").map(|w| w[1].as_str()), Some("gpt-5.5"));
        assert!(!args("plan", "", "", false, "full", None, false).contains(&"-m".to_string()));
    }
}
