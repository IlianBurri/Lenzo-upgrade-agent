// KI-Vorschlag für den Plan: fragt das lokale Claude Code einmal (Modus «plan», ändert keine Dateien).
// Kein Schlüssel nötig, die Anmeldung liegt im CLI. Läuft im Hintergrund, mit Zeitlimit.
use crate::{files::Root, proc::NoWindow};
use std::{
    io::{Read, Write},
    path::PathBuf,
    process::{Command, Stdio},
    thread,
    time::{Duration, Instant},
};
use tauri::State;

// PR-Reviews lesen Dateien und brauchen länger als ein Vorschlag
const LIMIT: Duration = Duration::from_secs(300);

#[tauri::command]
pub async fn ai_suggest(root: State<'_, Root>, prompt: String, model: Option<String>, project: Option<String>) -> Result<String, String> {
    if prompt.trim().is_empty() || prompt.len() > 200_000 {
        return Err("Die Frage ist leer oder zu lang.".into());
    }
    // Ohne Angabe im gerade sichtbaren Projekt
    let dir = match project { Some(p) => Some(root.project(&p)?), None => root.get().ok() };
    // Nur bekannte Kurznamen (z. B. «haiku» für die schnelle Prüfung bei Auto Review)
    let model = model.filter(|m| matches!(m.as_str(), "haiku" | "sonnet" | "opus"));
    tauri::async_runtime::spawn_blocking(move || ask_claude(&prompt, dir, model))
        .await
        .map_err(|e| e.to_string())?
}

fn ask_claude(prompt: &str, dir: Option<PathBuf>, model: Option<String>) -> Result<String, String> {
    let mut args: Vec<String> = ["-p", "--output-format", "text", "--permission-mode", "plan"].map(String::from).to_vec();
    if let Some(m) = model { args.extend(["--model".into(), m]); }
    // Über die Standardeingabe statt als Argument: Windows erlaubt auf der Kommandozeile nur rund 32'000 Zeichen
    run_claude(&args, dir, Some(prompt))
}

/// Abo-Verbrauch jetzt abfragen. «/usage» beantwortet Claude Code selbst, ohne Modell: das kostet keine Token und zählt auch,
/// was ausserhalb von Lenzo läuft. Zeiten in UTC, damit limits.ts sie eindeutig lesen kann. Ohne eigene Einstellungen und Hooks.
#[tauri::command]
pub async fn claude_limits() -> Result<String, String> {
    let args: Vec<String> = ["-p", "/usage", "--output-format", "text", "--permission-mode", "plan", "--setting-sources", "", "--strict-mcp-config", "--no-session-persistence"].map(String::from).to_vec();
    let out = tauri::async_runtime::spawn_blocking(move || run_claude_env(&args, None, None, &[("TZ", "UTC")], Duration::from_secs(45))).await.map_err(|e| e.to_string())??;
    if out.contains("% used") { Ok(out) } else { Err("Claude Code hat keinen Verbrauch gemeldet. Das gibt es nur mit einem Claude-Abo (Pro oder Max).".into()) }
}

fn run_claude(args: &[String], dir: Option<PathBuf>, input: Option<&str>) -> Result<String, String> {
    run_claude_env(args, dir, input, &[], LIMIT)
}

fn run_claude_env(args: &[String], dir: Option<PathBuf>, input: Option<&str>, env: &[(&str, &str)], limit: Duration) -> Result<String, String> {
    for program in ["claude", "claude.cmd"] {
        let mut cmd = Command::new(program);
        cmd.args(args).envs(env.iter().copied())
            .stdin(if input.is_some() { Stdio::piped() } else { Stdio::null() })
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .no_window();
        if let Some(d) = &dir {
            cmd.current_dir(d);
        }
        let Ok(mut child) = cmd.spawn() else { continue };
        if let (Some(text), Some(mut stdin)) = (input, child.stdin.take()) {
            // Schreiben und schliessen, damit Claude Code das Ende des Auftrags erkennt
            let text = text.to_string();
            thread::spawn(move || { let _ = stdin.write_all(text.as_bytes()); });
        }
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
            if start.elapsed() > limit {
                let _ = child.kill();
                return Err("Die KI hat zu lange gebraucht. Versuch es nochmal.".into());
            }
            thread::sleep(Duration::from_millis(200));
        }
    }
    Err("Claude Code wurde nicht gefunden. Installiere es und melde dich einmal an.".into())
}
