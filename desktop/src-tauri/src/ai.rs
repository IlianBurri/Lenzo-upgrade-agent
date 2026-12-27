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
use tauri::{AppHandle, Manager, State};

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
    let out = tauri::async_runtime::spawn_blocking(move || run_cli(CLAUDE, &args, None, None, &[("TZ", "UTC")], Duration::from_secs(45))).await.map_err(|e| e.to_string())??;
    if out.contains("% used") { Ok(out) } else { Err("Claude Code hat keinen Verbrauch gemeldet. Das gibt es nur mit einem Claude-Abo (Pro oder Max).".into()) }
}

/// Loslegen (start.ts): wer macht den Auftrag? Eine kurze Frage ans Abo, ohne Werkzeuge, ohne eigene Einstellungen und
/// in einem leeren Ordner, damit keine Anweisungen aus einem Projekt mitreden.
/// Dauert es zu lange, wählt der Nutzer selbst, darum ist das Limit kurz.
#[tauri::command]
pub async fn ai_route(app: AppHandle, prompt: String, provider: String) -> Result<String, String> {
    if prompt.trim().is_empty() || prompt.len() > 60_000 { return Err("Die Frage ist leer oder zu lang.".into()); }
    let dir = app.path().app_cache_dir().map_err(|e| e.to_string())?.join("leer");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        let (cli, args) = match provider.as_str() { "claude" => (CLAUDE, claude_route()), "codex" => (CODEX, codex_route()), _ => return Err("Unbekannter Anbieter.".to_string()) };
        run_cli(cli, &args, Some(dir), Some(&prompt), &[], ROUTE_LIMIT)
    }).await.map_err(|e| e.to_string())?
}
const ROUTE_LIMIT: Duration = Duration::from_secs(40);
fn claude_route() -> Vec<String> {
    ["-p", "--output-format", "text", "--model", "haiku", "--permission-mode", "plan", "--setting-sources", "", "--tools", "", "--strict-mcp-config", "--no-session-persistence"].map(String::from).to_vec()
}
/// Gleich abgeschirmt wie der Tester (tester.rs), nur ganz ohne Werkzeuge
fn codex_route() -> Vec<String> {
    let mut a: Vec<String> = ["exec", "--skip-git-repo-check", "--ephemeral", "--ignore-user-config", "-s", "read-only", "-c", "approval_policy=never", "-c", "web_search='disabled'", "-c", "model_reasoning_effort='low'"].map(String::from).to_vec();
    a.extend(crate::tester::CODEX_OFF.iter().flat_map(|f| ["-c".to_string(), format!("features.{f}=false")]));
    a
}

/// Programmnamen (Windows findet nur die zweite Form) und wie es heisst
type Cli = ([&'static str; 2], &'static str);
const CLAUDE: Cli = (["claude", "claude.cmd"], "Claude Code");
const CODEX: Cli = (["codex", "codex.cmd"], "Codex");

fn run_claude(args: &[String], dir: Option<PathBuf>, input: Option<&str>) -> Result<String, String> {
    run_cli(CLAUDE, args, dir, input, &[], LIMIT)
}

fn run_cli((programs, label): Cli, args: &[String], dir: Option<PathBuf>, input: Option<&str>, env: &[(&str, &str)], limit: Duration) -> Result<String, String> {
    for program in programs {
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
                return if status.success() { Ok(out) } else { Err(format!("{label} hat abgebrochen. Ist es angemeldet?")) };
            }
            if start.elapsed() > limit {
                let _ = child.kill();
                return Err("Die KI hat zu lange gebraucht. Versuch es nochmal.".into());
            }
            thread::sleep(Duration::from_millis(200));
        }
    }
    Err(format!("{label} wurde nicht gefunden. Installiere es und melde dich einmal an."))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn auswahl_ohne_werkzeuge() {
        let c = claude_route();
        assert!(c.windows(2).any(|w| w == ["--tools", ""]) && c.contains(&"--strict-mcp-config".to_string()));
        let x = codex_route();
        assert!(x.windows(2).any(|w| w == ["-s", "read-only"]) && x.contains(&"features.shell_tool=false".to_string()) && x.contains(&"features.unified_exec=false".to_string()));
        assert!(!c.iter().chain(&x).any(|a| a.contains("bypass") || a.contains("mcp_servers")));
    }
}
