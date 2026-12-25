// Eigene Agenten-Schleife (apiAgent.ts): hier nur, was sicher im Rust-Teil bleiben muss.
// 1. Anfrage an einen Modell-Anbieter: feste Adressen, Schlüssel aus dem Schlüsselbund (geht nie an die Oberfläche).
// 2. Befehl im Projektordner ausführen, mit Zeitgrenze und gekürzter Ausgabe.
// 3. Dateien im Projekt durchsuchen.
use crate::{files::Root, keys, proc::NoWindow};
use serde::Serialize;
use serde_json::Value;
use std::{
    io::Read,
    path::Path,
    process::{Command, Stdio},
    time::{Duration, Instant},
};
use tauri::State;

/// Adresse, Name im Schlüsselbund und Art der Anmeldung je Anbieter
pub fn endpoint(provider: &str) -> Result<(&'static str, Option<&'static str>, bool), String> {
    // (Adresse, Schlüssel, Anthropic-Kopfzeilen statt Bearer)
    Ok(match provider {
        "anthropic" => ("https://api.anthropic.com/v1/messages", Some("anthropic"), true),
        "openai" => ("https://api.openai.com/v1/chat/completions", Some("openai"), false),
        "openrouter" => ("https://openrouter.ai/api/v1/chat/completions", Some("openrouter"), false),
        "gemini" => ("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", Some("gemini"), false),
        "ollama" => ("http://localhost:11434/v1/chat/completions", None, false),
        _ => return Err("Unbekannter Anbieter.".into()),
    })
}

/// Eine Anfrage an das Modell. `body` baut apiAgent.ts im Format des Anbieters.
#[tauri::command]
pub async fn llm_request(provider: String, body: Value) -> Result<Value, String> {
    let (url, key_name, anthropic) = endpoint(&provider)?;
    let key = match key_name {
        Some(k) => Some(keys::get(k)?.ok_or_else(|| format!("Für {provider} ist noch kein Schlüssel gespeichert (Einstellungen → Anbieter)."))?),
        None => None,
    };
    let client = reqwest::Client::builder().timeout(Duration::from_secs(300)).build().map_err(|e| e.to_string())?;
    let mut req = client.post(url).json(&body);
    if anthropic {
        req = req.header("x-api-key", key.unwrap_or_default()).header("anthropic-version", "2023-06-01");
    } else if let Some(k) = key {
        req = req.bearer_auth(k);
    }
    if provider == "openrouter" { req = req.header("X-Title", "Lenzo").header("HTTP-Referer", "https://lenzo.fun"); }
    let res = req.send().await.map_err(|e| if provider == "ollama" { "Ollama läuft nicht (http://localhost:11434). Starte Ollama und lade ein Modell.".to_string() } else { format!("{provider} nicht erreichbar: {e}") })?;
    let status = res.status();
    let v: Value = res.json().await.map_err(|e| format!("Unerwartete Antwort von {provider}: {e}"))?;
    if status.is_success() { return Ok(v); }
    let msg = v["error"]["message"].as_str().or(v["error"].as_str()).or(v["message"].as_str()).unwrap_or("unbekannter Fehler");
    Err(match status.as_u16() {
        401 | 403 => format!("{provider} lehnt den Schlüssel ab: {msg}"),
        429 => format!("{provider}: zu viele Anfragen oder Guthaben aufgebraucht ({msg})"),
        _ => format!("{provider} ({status}): {msg}"),
    })
}

const MAX_OUT: usize = 30_000;

fn clip(mut s: String) -> String {
    if s.len() > MAX_OUT {
        let head = s[..s.floor_char_boundary(MAX_OUT / 2)].to_string();
        let tail_start = s.ceil_char_boundary(s.len() - MAX_OUT / 2);
        s = format!("{head}\n… ({} Zeichen ausgelassen) …\n{}", tail_start - head.len(), &s[tail_start..]);
    }
    s
}

#[derive(Serialize)]
pub struct CommandResult { pub code: Option<i32>, pub stdout: String, pub stderr: String, pub timed_out: bool }

/// Befehl im Projektordner ausführen (Shell), höchstens `timeout` Sekunden (bis 600)
#[tauri::command]
pub async fn run_command(root: State<'_, Root>, dir: String, command: String, timeout: Option<u64>) -> Result<CommandResult, String> {
    let dir = root.project(&dir)?;
    if command.trim().is_empty() || command.len() > 10_000 { return Err("Leerer oder zu langer Befehl.".into()); }
    let limit = Duration::from_secs(timeout.unwrap_or(120).clamp(1, 600));
    tauri::async_runtime::spawn_blocking(move || run(&dir, &command, limit, &[])).await.map_err(|e| e.to_string())?
}

/// `env`: zusätzliche Umgebungsvariablen, z. B. CI=1 für Prüfungen
pub(crate) fn run(dir: &Path, command: &str, limit: Duration, env: &[(&str, &str)]) -> Result<CommandResult, String> {
    #[cfg(windows)]
    let mut cmd = { let mut c = Command::new("cmd"); c.args(["/C", command]); c };
    // Eigene Prozessgruppe: beim Abbruch stoppen auch Unterprozesse (z. B. ein Server, den der Befehl startet)
    #[cfg(not(windows))]
    let mut cmd = { use std::os::unix::process::CommandExt; let mut c = Command::new("sh"); c.args(["-c", command]).process_group(0); c };
    let mut child = cmd.current_dir(dir).envs(env.iter().copied()).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).no_window()
        .spawn().map_err(|e| format!("Befehl konnte nicht starten: {e}"))?;
    let mut out = child.stdout.take().unwrap();
    let mut err = child.stderr.take().unwrap();
    let t_out = std::thread::spawn(move || { let mut s = Vec::new(); let _ = out.read_to_end(&mut s); s });
    let t_err = std::thread::spawn(move || { let mut s = Vec::new(); let _ = err.read_to_end(&mut s); s });
    let start = Instant::now();
    let mut timed_out = false;
    let status = loop {
        if let Some(s) = child.try_wait().map_err(|e| e.to_string())? { break Some(s); }
        if start.elapsed() > limit {
            #[cfg(not(windows))]
            let _ = Command::new("kill").args(["-KILL", "--", &format!("-{}", child.id())]).status();
            #[cfg(windows)]
            let _ = Command::new("taskkill").args(["/F", "/T", "/PID", &child.id().to_string()]).no_window().status();
            let _ = child.kill();
            let _ = child.wait();
            timed_out = true;
            break None;
        }
        std::thread::sleep(Duration::from_millis(50));
    };
    let stdout = clip(String::from_utf8_lossy(&t_out.join().unwrap_or_default()).into_owned());
    let stderr = clip(String::from_utf8_lossy(&t_err.join().unwrap_or_default()).into_owned());
    Ok(CommandResult { code: status.and_then(|s| s.code()), stdout, stderr, timed_out })
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Hit { pub path: String, pub line: usize, pub text: String }

/// Text in den Dateien des Projekts suchen (ohne .git, node_modules, target, dist), höchstens 200 Treffer
#[tauri::command]
pub async fn search_files(root: State<'_, Root>, dir: String, query: String, path: Option<String>) -> Result<Vec<Hit>, String> {
    // Mit `path` in einem Unterordner oder einem angehängten Ordner
    let dir = match path { Some(p) => root.readable(&p)?, None => root.project(&dir)? };
    if query.trim().is_empty() { return Err("Suchbegriff fehlt.".into()); }
    tauri::async_runtime::spawn_blocking(move || Ok(search(&dir, &query))).await.map_err(|e| e.to_string())?
}

pub fn search(base: &Path, query: &str) -> Vec<Hit> {
    let q = query.to_lowercase();
    let mut out = Vec::new();
    let mut stack = vec![base.to_path_buf()];
    while let Some(d) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(&d) else { continue };
        for e in entries.flatten() {
            let p = e.path();
            let name = e.file_name().to_string_lossy().into_owned();
            let Ok(kind) = e.file_type() else { continue };
            if kind.is_dir() {
                if !matches!(name.as_str(), ".git" | "node_modules" | "target" | "dist" | "build" | ".next" | ".venv" | "__pycache__") { stack.push(p); }
                continue;
            }
            if !kind.is_file() || e.metadata().map(|m| m.len() > 2_000_000).unwrap_or(true) { continue; }
            let Ok(text) = std::fs::read_to_string(&p) else { continue };
            let rel = p.strip_prefix(base).map(|r| r.to_string_lossy().replace('\\', "/")).unwrap_or(name);
            if rel.to_lowercase().contains(&q) && out.len() < 200 { out.push(Hit { path: rel.clone(), line: 0, text: "(Dateiname passt)".into() }); }
            for (i, line) in text.lines().enumerate() {
                if out.len() >= 200 { return out; }
                if line.to_lowercase().contains(&q) {
                    out.push(Hit { path: rel.clone(), line: i + 1, text: line.trim().chars().take(200).collect() });
                }
            }
        }
    }
    out.sort_by(|a, b| a.path.cmp(&b.path).then(a.line.cmp(&b.line)));
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn endpoints_are_fixed() {
        assert!(endpoint("anthropic").unwrap().2);
        assert_eq!(endpoint("ollama").unwrap().1, None);
        assert!(endpoint("https://boese.ch").is_err());
    }

    #[test]
    fn runs_commands_with_limit() {
        let dir = std::env::temp_dir();
        let r = run(&dir, "echo hallo && echo fehler 1>&2", Duration::from_secs(10), &[]).unwrap();
        assert_eq!((r.code, r.stdout.trim(), r.stderr.trim(), r.timed_out), (Some(0), "hallo", "fehler", false));
        // cmd kennt kein «sleep»: unter Windows wartet ping gleich lange (voller Pfad, falls PATH dünn ist)
        let wait = if cfg!(windows) { r"%SystemRoot%\System32\PING.EXE -n 6 127.0.0.1" } else { "sleep 5" };
        let slow = run(&dir, wait, Duration::from_millis(300), &[]).unwrap();
        if !slow.timed_out {
            let env = run(&dir, if cfg!(windows) { "echo PATH=%PATH% & echo ROOT=%SystemRoot%" } else { "echo $PATH" }, Duration::from_secs(10), &[]).unwrap();
            panic!("kein Abbruch: code {:?}, stdout {:?}, stderr {:?}, Umgebung {:?}", slow.code, slow.stdout, slow.stderr, env.stdout);
        }
        assert!(clip("x".repeat(70_000)).len() < 31_000);
    }

    #[test]
    fn searches_files() {
        let dir = std::env::temp_dir().join(format!("lenzo-search-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("src")).unwrap();
        std::fs::create_dir_all(dir.join("node_modules")).unwrap();
        std::fs::write(dir.join("src/app.ts"), "const a = 1;\nexport function Login() {}\n").unwrap();
        std::fs::write(dir.join("node_modules/x.js"), "Login").unwrap();
        let hits = search(&dir, "login");
        assert_eq!(hits, vec![Hit { path: "src/app.ts".into(), line: 2, text: "export function Login() {}".into() }]);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
