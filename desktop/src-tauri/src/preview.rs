// «Ausprobieren»: startet die App eines Projekts aus einer eigenen Kopie, genau auf dem Stand der Karte, bevor der Nutzer
// die Änderungen übernimmt. Es läuft immer höchstens eine App, ein neuer Start stoppt die alte.
//
// - Die Oberfläche fragt vorher um Erlaubnis: dabei läuft Code, den der Agent geschrieben hat.
// - Die Adresse kommt nur aus der Ausgabe dieses Prozesses, nie geraten. Sonst sähe man vielleicht das eigene, schon laufende
//   Projekt und hielte es für die Arbeit des Agenten.
// - Gestoppt wird auch beim Übernehmen, Verwerfen, Schliessen des Projekts und beim Beenden von Lenzo.
use crate::{files::Root, proc::NoWindow};
use serde::Serialize;
use std::{
    io::{BufRead, BufReader, Read},
    net::{TcpStream, ToSocketAddrs},
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::{Arc, Mutex, MutexGuard},
    time::{Duration, Instant},
};
use tauri::{AppHandle, Manager, State, Url};

const MAX_LOG: usize = 20_000;
const MAX_FOUND: usize = 8;

#[derive(Default)]
struct Output { log: String, found: Vec<String>, url: Option<String> }

struct Run {
    project: PathBuf,
    agent: String,
    tree: String,
    /// Dateien wie .env, die im Projekt liegen, in der Kopie aber fehlen (nur die Namen)
    missing: Vec<String>,
    child: Child,
    output: Arc<Mutex<Output>>,
    start: Instant,
    ended: Option<Option<i32>>,
}

#[derive(Default)]
struct Inner { ticket: u64, run: Option<Run> }
#[derive(Default)]
pub struct Preview(Mutex<Inner>);
impl Preview { fn lock(&self) -> MutexGuard<'_, Inner> { self.0.lock().unwrap_or_else(|e| e.into_inner()) } }

/// startet = läuft, aber noch ohne Adresse; laeuft = unter `url` erreichbar; beendet = der Befehl ist zu Ende
#[derive(Serialize)]
pub struct Status { tree: String, state: &'static str, url: Option<String>, output: String, missing: Vec<String>, code: Option<i32>, seconds: u64 }

fn plain(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut it = s.chars().peekable();
    while let Some(c) = it.next() {
        if c != '\u{1b}' { if c != '\r' { out.push(c); } continue; }
        if it.peek() == Some(&'[') { it.next(); for x in it.by_ref() { if ('@'..='~').contains(&x) { break; } } }
    }
    out
}

/// Adressen auf diesem Rechner in einer Zeile: zuerst ganze Adressen, sonst «Port 3000»
fn addresses(line: &str) -> Vec<String> {
    let low = line.to_ascii_lowercase();
    // «Port 5173 is in use», «Proxy → http://localhost:4000»: das ist nicht diese App
    if ["in use", "eaddrinuse", "already", "belegt", "proxy"].iter().any(|w| low.contains(w)) { return vec![]; }
    let mut out = vec![];
    for (i, _) in low.match_indices("http") {
        let word = line[i..].split(|c: char| c.is_whitespace() || "\"'`<>()[]{},;«»".contains(c) && !(c == '[' || c == ']')).next().unwrap_or("");
        let Ok(mut u) = Url::parse(word.trim_end_matches(['.', ':', '!', ']'])) else { continue };
        if !matches!(u.scheme(), "http" | "https") { continue; }
        match u.host_str() {
            Some("localhost" | "127.0.0.1" | "[::1]") => {}
            Some("0.0.0.0" | "[::]") => { let _ = u.set_host(Some("localhost")); }
            _ => continue,
        }
        out.push(u.to_string());
    }
    if out.is_empty() && !low.contains("http") {
        for (i, _) in low.match_indices("port") {
            if low[..i].ends_with(|c: char| c.is_alphanumeric()) { continue; }
            let digits: String = low[i + 4..].trim_start_matches([' ', ':', '=', '#']).chars().take_while(char::is_ascii_digit).collect();
            if digits.parse::<u16>().is_ok_and(|p| p >= 80) { out.push(format!("http://localhost:{digits}/")); }
        }
    }
    out
}

fn reachable(url: &str) -> bool {
    let Ok(u) = Url::parse(url) else { return false };
    let (Some(host), Some(port)) = (u.host_str(), u.port_or_known_default()) else { return false };
    (host.trim_matches(['[', ']']), port).to_socket_addrs().is_ok_and(|mut a| a.any(|a| TcpStream::connect_timeout(&a, Duration::from_millis(250)).is_ok()))
}

/// Ausgabe laufend lesen (sonst bleibt der Prozess stehen, wenn der Puffer voll ist), nur das Ende behalten
fn follow(pipe: impl Read + Send + 'static, output: Arc<Mutex<Output>>) {
    std::thread::spawn(move || {
        let mut r = BufReader::new(pipe);
        let mut raw = vec![];
        // Höchstens 64 kB am Stück, falls nie ein Zeilenende kommt
        while matches!(r.by_ref().take(65_536).read_until(b'\n', &mut raw), Ok(n) if n > 0) {
            let line = plain(&String::from_utf8_lossy(&raw));
            raw.clear();
            let mut o = output.lock().unwrap_or_else(|e| e.into_inner());
            for a in addresses(&line) { if o.found.len() < MAX_FOUND && !o.found.contains(&a) { o.found.push(a); } }
            o.log.push_str(&line);
            if o.log.len() > MAX_LOG { let cut = o.log.ceil_char_boundary(o.log.len() - MAX_LOG); o.log.drain(..cut); }
        }
    });
}

fn spawn(dir: &Path, command: &str) -> Result<(Child, Arc<Mutex<Output>>), String> {
    #[cfg(windows)]
    let mut cmd = { let mut c = Command::new("cmd"); c.args(["/C", command]); c };
    // Eigene Prozessgruppe, damit beim Stoppen auch der Server unter npm endet
    #[cfg(not(windows))]
    let mut cmd = { use std::os::unix::process::CommandExt; let mut c = Command::new("sh"); c.args(["-c", command]).process_group(0); c };
    // BROWSER=none: der Server soll nicht selbst einen Browser öffnen. Die Eingabe bleibt offen, manche Server enden sonst sofort.
    let mut child = cmd.current_dir(dir).envs([("BROWSER", "none"), ("NO_COLOR", "1"), ("FORCE_COLOR", "0")])
        .stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).no_window()
        .spawn().map_err(|e| format!("Befehl konnte nicht starten: {e}"))?;
    let output = Arc::new(Mutex::new(Output::default()));
    if let Some(p) = child.stdout.take() { follow(p, output.clone()); }
    if let Some(p) = child.stderr.take() { follow(p, output.clone()); }
    Ok((child, output))
}

#[cfg(not(windows))]
fn signal(pid: u32, how: &str) { let _ = Command::new("kill").args([how, "--", &format!("-{pid}")]).stderr(Stdio::null()).status(); }

/// Den Prozess und alles, was er gestartet hat, beenden: erst freundlich, nach zwei Sekunden hart
pub(crate) fn kill(child: &mut Child) {
    #[cfg(windows)]
    let _ = Command::new("taskkill").args(["/F", "/T", "/PID", &child.id().to_string()]).stdout(Stdio::null()).stderr(Stdio::null()).no_window().status();
    #[cfg(not(windows))]
    {
        signal(child.id(), "-TERM");
        let start = Instant::now();
        while start.elapsed() < Duration::from_secs(2) && matches!(child.try_wait(), Ok(None)) { std::thread::sleep(Duration::from_millis(25)); }
        signal(child.id(), "-KILL");
    }
    let _ = child.kill();
    let _ = child.wait();
}

impl Run {
    fn stop(&mut self) { if self.ended.is_none() { kill(&mut self.child); self.ended = Some(None); } }
    fn check_end(&mut self) {
        if self.ended.is_some() { return; }
        if let Ok(Some(s)) = self.child.try_wait() {
            // Der Befehl ist zu Ende: was er im Hintergrund zurückliess, soll nicht unbemerkt weiterlaufen
            #[cfg(not(windows))]
            signal(self.child.id(), "-KILL");
            self.ended = Some(s.code());
        }
    }
}
impl Drop for Run { fn drop(&mut self) { self.stop(); } }

/// Stoppen, wenn sie zu diesem Projekt (und Agenten) gehört
pub fn stop_for(app: &AppHandle, project: &Path, agent: Option<&str>) {
    crate::tester::stop_for(app, project, agent);
    let p = app.state::<Preview>();
    let mut g = p.lock();
    if g.run.as_ref().is_some_and(|r| r.project == project && agent.is_none_or(|a| a == r.agent)) { g.run = None; }
}
/// Läuft gerade irgendeine App?
pub(crate) fn active(app: &AppHandle) -> bool {
    let p = app.state::<Preview>();
    let mut g = p.lock();
    g.run.as_mut().is_some_and(|r| { r.check_end(); r.ended.is_none() })
}
/// Adresse der App, wenn sie für genau diesen Stand läuft
pub(crate) fn running(app: &AppHandle, project: &Path, agent: &str, tree: &str) -> Option<String> {
    let p = app.state::<Preview>();
    let mut g = p.lock();
    let r = g.run.as_mut().filter(|r| r.project == project && r.agent == agent && r.tree == tree)?;
    r.check_end();
    if r.ended.is_some() { return None; }
    let o = r.output.lock().unwrap_or_else(|e| e.into_inner());
    o.url.clone()
}
pub fn stop_all(app: &AppHandle) { crate::tester::app_gone(app); let p = app.state::<Preview>(); let mut g = p.lock(); g.ticket += 1; g.run = None; }

#[tauri::command]
pub async fn preview_start(app: AppHandle, root: State<'_, Root>, dir: String, agent: String, tree: String, command: String) -> Result<(), String> {
    if command.trim().is_empty() || command.len() > 2000 { return Err("Leerer oder zu langer Befehl.".into()); }
    let copy = crate::copies::copy_of(&app, &root, &dir, &agent)?;
    tauri::async_runtime::spawn_blocking(move || {
        crate::tester::app_gone(&app);
        let state = app.state::<Preview>();
        // Die alte App zuerst stoppen: Windows gibt ihren Ordner sonst nicht frei
        let ticket = { let mut g = state.lock(); g.ticket += 1; g.run = None; g.ticket };
        let (path, missing) = copy.prepare_preview(&tree)?;
        let mut g = state.lock();
        // Inzwischen gestoppt oder neu gestartet
        if g.ticket != ticket { return Ok(()); }
        let (child, output) = spawn(&path, &command)?;
        g.run = Some(Run { project: copy.project, agent, tree, missing, child, output, start: Instant::now(), ended: None });
        Ok(())
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command(async)]
pub fn preview_stop(app: AppHandle) { stop_all(&app); }

/// null, wenn für diesen Agenten nichts läuft
#[tauri::command(async)]
pub fn preview_status(root: State<Root>, state: State<Preview>, dir: String, agent: String) -> Result<Option<Status>, String> {
    let project = root.project(&dir)?;
    let output = match state.lock().run.as_ref() { Some(r) if r.project == project && r.agent == agent => r.output.clone(), _ => return Ok(None) };
    // Erreichbar? Ohne Sperre prüfen, das kann einen Moment dauern
    let open = { let o = output.lock().unwrap_or_else(|e| e.into_inner()); if o.url.is_none() { o.found.clone() } else { vec![] } };
    if let Some(u) = open.into_iter().find(|u| reachable(u)) { output.lock().unwrap_or_else(|e| e.into_inner()).url = Some(u); }
    let mut g = state.lock();
    let Some(r) = g.run.as_mut().filter(|r| Arc::ptr_eq(&r.output, &output)) else { return Ok(None) };
    r.check_end();
    let o = output.lock().unwrap_or_else(|e| e.into_inner());
    let ended = r.ended.is_some();
    Ok(Some(Status {
        tree: r.tree.clone(), missing: r.missing.clone(), output: o.log.trim().to_string(), code: r.ended.flatten(), seconds: r.start.elapsed().as_secs(),
        state: if ended { "beendet" } else if o.url.is_some() { "laeuft" } else { "startet" },
        url: if ended { None } else { o.url.clone() },
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_only_local_addresses_of_this_app() {
        let one = |l: &str| addresses(&plain(l)).into_iter().next().unwrap_or_default();
        assert_eq!(one("  \u{1b}[32m➜\u{1b}[39m  Local:   \u{1b}[36mhttp://localhost:\u{1b}[1m5173\u{1b}[22m/\u{1b}[39m"), "http://localhost:5173/");
        assert_eq!(one("Listening on http://0.0.0.0:3000."), "http://localhost:3000/");
        assert_eq!(one("ready (http://127.0.0.1:8080/app)"), "http://127.0.0.1:8080/app");
        assert_eq!(one("http://[::1]:4000"), "http://[::1]:4000/");
        assert_eq!(one("Server läuft auf Port 3000"), "http://localhost:3000/");
        assert_eq!(one("port: 8080"), "http://localhost:8080/");
        for l in ["Port 5173 is in use, trying another one...", "Proxy: http://localhost:4000", "Docs: https://vite.dev/config", "http://192.168.1.4:5173/", "support 3000", "Error: EADDRINUSE port 3000", ""] { assert_eq!(one(l), "", "{l}"); }
    }

    /// «cargo test» hängt die Bauordner der Pakete an den PATH, bei Whisper sind das Dutzende. Ist er länger als
    /// 8191 Zeichen, findet cmd unter Windows gar kein Programm mehr. Die fertige App hat diese Ordner nicht im PATH.
    fn path_without_build_folders() -> usize {
        let build = Path::new(env!("CARGO_MANIFEST_DIR")).join("target");
        let path = std::env::var_os("PATH").unwrap_or_default();
        let short = std::env::join_paths(std::env::split_paths(&path).filter(|p| !p.starts_with(&build))).unwrap();
        if cfg!(windows) { std::env::set_var("PATH", &short); }
        short.len()
    }

    /// Wie bei npm: die Shell startet einen Prozess, und der startet den Server. Stoppen muss beide erwischen.
    #[test]
    fn starts_finds_the_address_and_stops_everything() {
        let dir = std::env::temp_dir().join(format!("lenzo-vorschau-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("server.js"), "const s = require('http').createServer((q, r) => r.end('ok')).listen(0, '127.0.0.1', () => console.log('Local: http://127.0.0.1:' + s.address().port + '/'));").unwrap();
        // Endet, sobald die Eingabe zu ist, wie manche Dev-Server
        std::fs::write(dir.join("start.js"), "process.stdin.on('end', () => process.exit(3)).resume(); require('child_process').spawn(process.execPath, ['server.js'], { stdio: ['ignore', 'inherit', 'inherit'] });").unwrap();
        let path = path_without_build_folders();
        let (child, output) = spawn(&dir, "node start.js").unwrap();
        let mut run = Run { project: dir.clone(), agent: "a".into(), tree: "1".into(), missing: vec![], child, output, start: Instant::now(), ended: None };
        let start = Instant::now();
        let url = loop {
            run.check_end();
            let o = run.output.lock().unwrap();
            assert!(run.ended.is_none() && start.elapsed() < Duration::from_secs(20), "kein Start (PATH {path} Zeichen): {}", o.log);
            if let Some(u) = o.found.iter().find(|u| reachable(u)) { break u.clone(); }
            drop(o);
            std::thread::sleep(Duration::from_millis(50));
        };
        drop(run);
        let start = Instant::now();
        while reachable(&url) { assert!(start.elapsed() < Duration::from_secs(5), "Server läuft noch"); std::thread::sleep(Duration::from_millis(50)); }
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn keeps_the_output_of_a_failed_start() {
        let (child, output) = spawn(&std::env::temp_dir(), "echo kaputt && exit 4").unwrap();
        let mut run = Run { project: PathBuf::new(), agent: "a".into(), tree: "1".into(), missing: vec![], child, output, start: Instant::now(), ended: None };
        while run.ended.is_none() { run.check_end(); assert!(run.start.elapsed() < Duration::from_secs(20)); std::thread::sleep(Duration::from_millis(20)); }
        assert_eq!(run.ended, Some(Some(4)));
        while !run.output.lock().unwrap().log.contains("kaputt") { assert!(run.start.elapsed() < Duration::from_secs(20)); std::thread::sleep(Duration::from_millis(20)); }
    }
}
