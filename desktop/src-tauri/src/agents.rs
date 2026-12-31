// Prüft, welche Agenten auf diesem Rechner installiert sind (Claude Code, Codex, GitHub Copilot, OpenCode). Dafür braucht es keinen Schlüssel:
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
pub async fn agent_status() -> Vec<AgentStatus> {
    // Alle zugleich: jedes CLI braucht einen Moment zum Starten
    let ask = [("claude", ["claude", "claude.cmd"]), ("codex", ["codex", "codex.cmd"]), ("copilot", ["copilot", "copilot.cmd"]), ("opencode", ["opencode", "opencode.cmd"])]
        .map(|(name, programs)| tauri::async_runtime::spawn_blocking(move || probe(name, &programs)));
    let mut out = Vec::new();
    for a in ask { if let Ok(s) = a.await { out.push(s); } }
    out
}
