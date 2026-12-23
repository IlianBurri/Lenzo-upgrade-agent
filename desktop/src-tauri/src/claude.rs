// Startet das lokale `claude`-CLI als Dauerprozess (stream-json) und reicht dessen Zeilen an die Oberfläche weiter.
// Das Abo des Nutzers wird dadurch benutzt, die App speichert keine Schlüssel.
use crate::{files::Root, proc::NoWindow};
use serde_json::{json, Value};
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

// Die Argumente kommen einzeln aus der Oberfläche (invoke), deshalb mehr als Clippy gern hätte
#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub fn chat_start(app: AppHandle, root: State<Root>, sessions: State<Sessions>, dir: String, mode: String, model: String, blocked: Vec<String>, mcp: Vec<String>, browser: Option<bool>, wissen: Option<bool>, effort: Option<String>, resume: Option<String>, lean: Option<bool>, project: Option<String>) -> Result<u32, String> {
    // Der Agent arbeitet fest in seinem Projekt, auch wenn später ein anderes vorne ist
    let dir = root.project(&dir)?;
    // «default»: Claude Code fragt vor jedem Werkzeug die App (Rechte und Freigaben, permissions.ts)
    if !matches!(mode.as_str(), "plan" | "default" | "acceptEdits" | "bypassPermissions") {
        return Err("Unbekannter Modus.".into());
    }
    crate::model::check(&model)?;
    let effort = effort.unwrap_or_default();
    let effort = crate::model::effort(&effort)?;
    let resume = crate::model::session(resume.as_deref())?;
    let mut cmd = Command::new("claude");
    // Frühere Sitzung fortsetzen (gespeicherter Chat, chatStore.ts)
    if let Some(s) = resume {
        cmd.args(["--resume", s]);
    }
    if !model.is_empty() {
        cmd.args(["--model", &model]);
    }
    // Denkstärke aus dem Regler der Modellauswahl (ohne Wahl entscheidet Claude Code)
    if let Some(e) = effort {
        cmd.args(["--effort", e]);
    }
    cmd.args([
        "-p", "--input-format", "stream-json", "--output-format", "stream-json",
        "--verbose", "--include-partial-messages", "--permission-mode", &mode,
        // Rückfragen kommen als control_request über stdout, die Antwort geht über stdin (chat_respond)
        "--permission-prompt-tool", "stdio",
    ]);
    // Obsidian-Vault, der mit dem Projekt verbunden ist (nicht mit der Arbeitskopie des Agenten)
    let vault = project.as_deref().and_then(|p| crate::obsidian::vault_of(&app, p));
    // Schlanker Start (Einstellungen → Allgemein): nur die MCP-Server aus Lenzo, keine Plugins, Hooks und claude.ai-Verbindungen
    // aus den eigenen Einstellungen. Skills und CLAUDE.md des Projekts gelten weiter. Spart bei vielen Plugins rund 60 % beim Start.
    if lean.unwrap_or(false) {
        cmd.args(["--strict-mcp-config", "--setting-sources", "project,local"]);
    }
    // Gesperrte Bereiche zusätzlich hart abschalten, nicht nur pro Anfrage ablehnen
    let blocked = blocked_tools(&blocked)?;
    if !blocked.is_empty() {
        cmd.arg("--disallowedTools").arg(blocked.join(","));
    }
    // Eigene MCP-Server dieses Agenten (Einstellungen → MCP-Server). Die Nummer der Sitzung gehört schon jetzt zu ihr.
    let id = sessions.next.fetch_add(1, Ordering::Relaxed) + 1;
    if let Some(cfg) = crate::mcp::session_config(&app, id, &mcp, browser.unwrap_or(false), wissen.unwrap_or(false), vault.as_deref())? {
        cmd.arg("--mcp-config").arg(cfg);
    }
    let mut child = cmd
        .current_dir(dir)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .no_window()
        .spawn()
        .map_err(|e| format!("claude konnte nicht gestartet werden: {e}. Ist Claude Code installiert und angemeldet?"))?;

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

/// Werkzeuge, die die Oberfläche sperren darf. Andere Namen werden abgelehnt, damit nichts Fremdes in die Argumente gelangt.
fn blocked_tools(names: &[String]) -> Result<Vec<String>, String> {
    const KNOWN: [&str; 7] = ["Edit", "Write", "MultiEdit", "NotebookEdit", "Bash", "WebFetch", "WebSearch"];
    names.iter().map(|n| if KNOWN.contains(&n.as_str()) { Ok(n.clone()) } else { Err(format!("Unbekanntes Werkzeug: {n}")) }).collect()
}

/// Antwort auf eine Rückfrage von Claude Code (control_request «can_use_tool»): erlauben oder mit Begründung ablehnen
#[tauri::command]
pub fn chat_respond(sessions: State<Sessions>, id: u32, request_id: String, allow: bool, input: Value, message: String) -> Result<(), String> {
    let response = if allow {
        json!({ "behavior": "allow", "updatedInput": input })
    } else {
        json!({ "behavior": "deny", "message": if message.is_empty() { "Vom Nutzer abgelehnt.".to_string() } else { message } })
    };
    let msg = json!({ "type": "control_response", "response": { "subtype": "success", "request_id": request_id, "response": response } });
    let mut map = sessions.map.lock().unwrap();
    let s = map.get_mut(&id).ok_or("Sitzung nicht gefunden.")?;
    writeln!(s.stdin, "{msg}").and_then(|_| s.stdin.flush()).map_err(|e| e.to_string())
}

/// Alle beenden: die Oberfläche hat neu geladen und kennt sie nicht mehr
pub fn stop_all(sessions: &Sessions) {
    for (_, mut s) in sessions.map.lock().unwrap().drain() { let _ = s.child.kill(); let _ = s.child.wait(); }
}

#[tauri::command]
pub fn chat_stop(sessions: State<Sessions>, id: u32) {
    if let Some(mut s) = sessions.map.lock().unwrap().remove(&id) {
        let _ = s.child.kill();
        let _ = s.child.wait();
    }
}

#[cfg(test)]
mod tests {
    use super::blocked_tools;

    #[test]
    fn only_known_tools_can_be_blocked() {
        assert_eq!(blocked_tools(&["Bash".into(), "WebFetch".into()]).unwrap(), ["Bash", "WebFetch"]);
        assert!(blocked_tools(&["--dangerously-skip-permissions".into()]).is_err());
    }
}
