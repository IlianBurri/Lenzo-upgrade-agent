// Startet das lokale `claude`-CLI als Dauerprozess (stream-json) und reicht dessen Zeilen an die Oberfläche weiter.
// Das Abo des Nutzers wird dadurch benutzt, die App speichert keine Schlüssel.
use crate::{files::Root, lenzo, proc::NoWindow};
use serde_json::json;
use std::{
    collections::HashMap,
    io::{BufRead, BufReader, Write},
    process::{Child, ChildStdin, Command, Stdio},
    sync::{
        atomic::{AtomicU32, Ordering},
        Mutex,
    },
    thread,
};
use tauri::{AppHandle, Emitter, State};


struct Session {
    stdin: ChildStdin,
    child: Child,
}

#[derive(Default)]
pub struct Sessions {
    map: Mutex<HashMap<u32, Session>>,
    next: AtomicU32,
}

#[tauri::command]
pub fn chat_start(app: AppHandle, root: State<Root>, sessions: State<Sessions>, mode: String, model: String) -> Result<u32, String> {
    if !matches!(mode.as_str(), "plan" | "acceptEdits" | "bypassPermissions") {
        return Err("Unbekannter Modus.".into());
    }
    crate::model::check(&model)?;
    let mut cmd = Command::new("claude");
    if !model.is_empty() {
        cmd.args(["--model", &model]);
    }
    cmd.args([
        "-p", "--input-format", "stream-json", "--output-format", "stream-json",
        "--verbose", "--include-partial-messages", "--permission-mode", &mode,
    ]);
    // Mit Lenzo verbunden: Bauplan-Werkzeuge dazu, ohne Rückfrage erlaubt (sie berühren nur den eigenen Bauplan)
    if let Some(cfg) = lenzo::config_if_connected(&app) {
        cmd.arg("--mcp-config").arg(cfg).args(["--allowedTools", "mcp__lenzo__get_blueprint,mcp__lenzo__update_blueprint"]);
    }
    let mut child = cmd
        .current_dir(root.get()?)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .no_window()
        .spawn()
        .map_err(|e| format!("claude konnte nicht gestartet werden: {e}. Ist Claude Code installiert und angemeldet?"))?;

    let id = sessions.next.fetch_add(1, Ordering::Relaxed) + 1;
    let stdout = child.stdout.take().unwrap();
    let stderr = child.stderr.take().unwrap();
    let stdin = child.stdin.take().unwrap();

    let a = app.clone();
    thread::spawn(move || {
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            let _ = a.emit("claude", json!({ "id": id, "line": line }));
        }
        let _ = a.emit("claude", json!({ "id": id, "closed": true }));
    });
    thread::spawn(move || {
        for line in BufReader::new(stderr).lines().map_while(Result::ok) {
            let _ = app.emit("claude", json!({ "id": id, "err": line }));
        }
    });

    sessions.map.lock().unwrap().insert(id, Session { stdin, child });
    Ok(id)
}

#[tauri::command]
pub fn chat_send(sessions: State<Sessions>, id: u32, text: String) -> Result<(), String> {
    let mut map = sessions.map.lock().unwrap();
    let s = map.get_mut(&id).ok_or("Sitzung nicht gefunden.")?;
    let msg = json!({ "type": "user", "message": { "role": "user", "content": text } });
    writeln!(s.stdin, "{msg}").and_then(|_| s.stdin.flush()).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn chat_stop(sessions: State<Sessions>, id: u32) {
    if let Some(mut s) = sessions.map.lock().unwrap().remove(&id) {
        let _ = s.child.kill();
        let _ = s.child.wait();
    }
}
