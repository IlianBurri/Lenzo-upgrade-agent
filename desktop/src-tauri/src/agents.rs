// Prüft, ob das lokale Claude-Code- oder Codex-CLI installiert ist. Dafür braucht es keinen Schlüssel:
// die App nutzt die Anmeldung, die der Nutzer im jeweiligen CLI selbst gemacht hat.
use crate::proc::NoWindow;
use serde::Serialize;
use std::process::{Command, Stdio};

#[derive(Serialize)]
pub struct AgentStatus {
    name: String,
    installed: bool,
    version: String,
}

fn probe(name: &str, candidates: &[&str]) -> AgentStatus {
    for program in candidates {
        let out = Command::new(program)
            .arg("--version")
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .no_window()
            .output();
        if let Ok(o) = out {
            if o.status.success() {
                return AgentStatus { name: name.into(), installed: true, version: String::from_utf8_lossy(&o.stdout).trim().into() };
            }
        }
    }
    AgentStatus { name: name.into(), installed: false, version: String::new() }
}

#[tauri::command]
pub fn agent_status() -> Vec<AgentStatus> {
    vec![probe("claude", &["claude", "claude.cmd"]), probe("codex", &["codex", "codex.cmd"])]
}
