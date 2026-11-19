// KI-Vorschlag für den Plan: fragt das lokale Claude Code einmal (Modus «plan», ändert keine Dateien).
// Kein Schlüssel nötig, die Anmeldung liegt im CLI. Läuft im Hintergrund, mit Zeitlimit.
use crate::{files::Root, proc::NoWindow};
use std::{
    io::Read,
    path::PathBuf,
    process::{Command, Stdio},
    thread,
    time::{Duration, Instant},
};
use tauri::State;

const LIMIT: Duration = Duration::from_secs(120);

#[tauri::command]
pub async fn ai_suggest(root: State<'_, Root>, prompt: String, model: Option<String>) -> Result<String, String> {
    if prompt.trim().is_empty() || prompt.len() > 40_000 {
        return Err("Die Frage ist leer oder zu lang.".into());
    }
    let dir = root.get().ok();
    // Nur bekannte Kurznamen (z. B. «haiku» für die schnelle Prüfung bei Auto Review)
    let model = model.filter(|m| matches!(m.as_str(), "haiku" | "sonnet" | "opus"));
    tauri::async_runtime::spawn_blocking(move || ask_claude(&prompt, dir, model))
        .await
        .map_err(|e| e.to_string())?
}

fn ask_claude(prompt: &str, dir: Option<PathBuf>, model: Option<String>) -> Result<String, String> {
    for program in ["claude", "claude.cmd"] {
        let mut cmd = Command::new(program);
        cmd.args(["-p", "--output-format", "text", "--permission-mode", "plan"]);
        if let Some(m) = &model { cmd.args(["--model", m]); }
        cmd.arg(prompt)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .no_window();
        if let Some(d) = &dir {
            cmd.current_dir(d);
        }
        let Ok(mut child) = cmd.spawn() else { continue };
        // Ausgabe nebenher lesen, sonst blockiert ein voller Puffer den Prozess
        let mut stdout = child.stdout.take().ok_or("Keine Ausgabe.")?;
        let reader = thread::spawn(move || {
            let mut out = String::new();
            let _ = stdout.read_to_string(&mut out);
            out
        });
        let start = Instant::now();
        loop {
            if let Some(status) = child.try_wait().map_err(|e| e.to_string())? {
                let out = reader.join().unwrap_or_default();
                return if status.success() { Ok(out) } else { Err("Claude Code hat abgebrochen. Ist es angemeldet?".into()) };
            }
            if start.elapsed() > LIMIT {
                let _ = child.kill();
                return Err("Die KI hat zu lange gebraucht. Versuch es nochmal.".into());
            }
            thread::sleep(Duration::from_millis(200));
        }
    }
    Err("Claude Code wurde nicht gefunden. Installiere es und melde dich einmal an.".into())
}
