// «Testen lassen»: ein anderer Agent bedient die App aus der Kopie (preview.rs) wie ein Mensch und hält jeden Schritt fest.
//
// - Er bekommt nur die Werkzeuge unten: keine Dateien, keine Shell, kein Web. Sein Schlüssel für die Brücke (browsectl.rs)
//   gilt nur für diesen Lauf.
// - Das Testfenster ist eigen und privat (ohne deine Anmeldungen) und kommt nicht aus der App hinaus.
// - Die Bilder macht Lenzo selbst, in dem Moment, in dem der Agent ein Ergebnis meldet. Er kann keins erfinden.
// - Fertig ist ein Test erst, wenn jeder geplante Schritt ein Ergebnis hat. Alles andere heisst «nicht abgeschlossen».
use crate::{browsectl, copies::copy_of, files::Root, preview, proc::NoWindow, shot};
use serde::Serialize;
use serde_json::{json, Value};
use std::{
    fs, io::{Read, Write},
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::{Arc, Mutex, MutexGuard},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tauri::{webview::NewWindowResponse, AppHandle, Manager, State, Url, WebviewUrl, WebviewWindowBuilder, WindowEvent};

const LABEL: &str = "tester";
const SERVER: &str = "lenzo-tester";
const LIMIT: Duration = Duration::from_secs(600);
const MAX_CALLS: u32 = 150;
const MAX_STEPS: usize = 5;

#[derive(Serialize, Clone)]
pub struct Step { title: String, result: String, text: String, shot: Option<String> }

/// laeuft, fertig (jeder Schritt hat ein Ergebnis) oder abgebrochen (`note` sagt, warum)
#[derive(Serialize, Clone)]
pub struct Status { tree: String, by: String, state: &'static str, plan: Vec<String>, steps: Vec<Step>, note: String }

struct Run {
    project: PathBuf, agent: String, token: String, url: Url, stamp: u128,
    status: Status,
    child: Option<Child>,
    calls: u32,
    /// Hat er die App seit dem letzten Ergebnis überhaupt angefasst?
    acted: bool,
    /// Was das Testfenster nicht zugelassen hat (Links nach aussen, Downloads)
    refused: Vec<String>,
}
impl Drop for Run { fn drop(&mut self) { if let Some(c) = self.child.as_mut() { preview::kill(c); } } }

#[derive(Default)]
struct Inner { ticket: u64, run: Option<Run> }
#[derive(Default)]
pub struct Tester { inner: Mutex<Inner>, turn: Mutex<()> }
impl Tester { fn lock(&self) -> MutexGuard<'_, Inner> { self.inner.lock().unwrap_or_else(|e| e.into_inner()) } }

/// Nur diese App: gleicher Port auf diesem Rechner. «localhost» und «127.0.0.1» sind dasselbe.
pub(crate) fn same_app(app: &Url, u: &Url) -> bool {
    let local = |u: &Url| matches!(u.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    u.as_str() == "about:blank" || (matches!(u.scheme(), "http" | "https") && local(u) && u.port_or_known_default() == app.port_or_known_default())
}

/// Läuft vor jeder Seite: Meldungsfenster würden den Test anhalten, darum merkt Lenzo sie sich und antwortet mit «OK».
/// Fehler in der Konsole sieht ein Mensch nicht, für den Test sind sie ein guter Hinweis.
pub(crate) const WATCH: &str = r#"(() => {
  // Lenzos eigene Skripte fragen in jedem Fenster nach Rechten, die das Testfenster nicht hat: kein Fehler der App
  const own = /not allowed (on window "(tester|handybild)"|by ACL)/;
  const list = []; const add = (k, t) => { if (!own.test(String(t)) && list.length < 20) list.push(k + ': ' + String(t).slice(0, 300)); };
  Object.defineProperty(window, '__lenzoNotes', { value: () => list.splice(0) });
  window.alert = (t) => add('Meldung', t); window.confirm = (t) => { add('Rückfrage, mit OK beantwortet', t); return true; };
  window.prompt = (t, d) => { add('Eingabefenster, leer bestätigt', t); return d || ''; };
  addEventListener('error', (e) => { if (e.message) add('Fehler im Code', e.message); });
  addEventListener('unhandledrejection', (e) => add('Fehler im Code', (e.reason && e.reason.message) || e.reason));
  const old = console.error; console.error = (...a) => { add('Konsole', a.map(String).join(' ')); old.apply(console, a); };
})()"#;

fn refuse(app: &AppHandle, what: String) {
    if let Some(r) = app.state::<Tester>().lock().run.as_mut() { if r.refused.len() < 5 { r.refused.push(what); } }
}

fn open_window(app: &AppHandle, url: &Url, by: &str, token: &str) -> Result<(), String> {
    close_window(app);
    let start = Instant::now();
    while app.get_webview_window(LABEL).is_some() && start.elapsed() < Duration::from_secs(3) { std::thread::sleep(Duration::from_millis(30)); }
    let (home, a, b, c) = (url.clone(), app.clone(), app.clone(), app.clone());
    // refuse() braucht die Sperre des Laufs. Diese Rückrufe kommen im Haupt-Thread, also nie dort darauf warten.
    let later = |app: AppHandle, what: String| { std::thread::spawn(move || refuse(&app, what)); };
    let mut w = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::External(url.clone()))
        .title(format!("{by} testet"))
        .inner_size(840.0, 600.0).center().focused(false).incognito(true)
        .initialization_script(WATCH)
        .on_navigation(move |u| { let ok = same_app(&home, u); if !ok { later(a.clone(), u.to_string()); } ok })
        .on_new_window(move |u, _| { later(b.clone(), format!("neues Fenster {u}")); NewWindowResponse::Deny })
        .on_download(move |_, _| { later(c.clone(), "ein Download".into()); false });
    if let Some(main) = app.get_webview_window("main") { w = w.parent(&main).map_err(|e| e.to_string())?; }
    let w = w.build().map_err(|e| e.to_string())?;
    let (app, token) = (app.clone(), token.to_string());
    w.on_window_event(move |e| if matches!(e, WindowEvent::Destroyed) {
        let (app, token) = (app.clone(), token.clone());
        std::thread::spawn(move || end(&app, &token, "abgebrochen", "Das Testfenster wurde geschlossen."));
    });
    Ok(())
}
/// Läuft gerade ein Test?
pub(crate) fn active(app: &AppHandle) -> bool { app.state::<Tester>().lock().run.as_ref().is_some_and(|r| r.status.state == "laeuft") }
fn close_window(app: &AppHandle) { if let Some(w) = app.get_webview_window(LABEL) { let _ = w.destroy(); } }

/// Einen laufenden Test beenden und sein Ergebnis stehen lassen
fn end(app: &AppHandle, token: &str, state: &'static str, note: &str) {
    let child = {
        let t = app.state::<Tester>();
        let mut g = t.lock();
        let Some(r) = g.run.as_mut().filter(|r| r.token == token && r.status.state == "laeuft") else { return };
        r.status.state = state;
        r.status.note = note.into();
        // Nach «fertig» darf der Agent noch seine Antwort bekommen, der Wächter beendet ihn gleich danach
        if state == "fertig" { None } else { r.child.take() }
    };
    if let Some(mut c) = child { preview::kill(&mut c); }
    close_window(app);
}

/// Test stoppen und vergessen, wenn er zu diesem Projekt (und Agenten) gehört
pub fn stop_for(app: &AppHandle, project: &Path, agent: Option<&str>) {
    let t = app.state::<Tester>();
    let old = { let mut g = t.lock(); if g.run.as_ref().is_some_and(|r| r.project == project && agent.is_none_or(|a| a == r.agent)) { g.ticket += 1; g.run.take() } else { None } };
    if old.is_some() { close_window(app); }
}
pub fn stop_all(app: &AppHandle) {
    let t = app.state::<Tester>();
    let old = { let mut g = t.lock(); g.ticket += 1; g.run.take() };
    if old.is_some() { close_window(app); }
}
/// Ohne App kein Test: ein fertiges Ergebnis bleibt, ein laufender Test gilt als nicht abgeschlossen
pub fn app_gone(app: &AppHandle) { abort(app, "Die App wurde während des Tests beendet."); }
/// Die Oberfläche hat neu geladen: ihre Agenten sind angehalten, also auch der Tester
pub fn reloaded(app: &AppHandle) { abort(app, "Der Test wurde angehalten, weil Lenzo neu geladen hat."); }
fn abort(app: &AppHandle, note: &str) {
    let token = app.state::<Tester>().lock().run.as_ref().map(|r| r.token.clone());
    if let Some(t) = token { end(app, &t, "abgebrochen", note); }
}

fn shots(app: &AppHandle, project: &Path, agent: &str) -> Result<PathBuf, String> {
    Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join("Testbilder").join(crate::chats::key(project)).join(agent))
}
/// Übernommen oder verworfen: die Bilder gehören zu nichts mehr
pub fn forget(app: &AppHandle, project: &Path, agent: &str) {
    stop_for(app, project, Some(agent));
    if let Ok(d) = shots(app, project, agent) { let _ = fs::remove_dir_all(d); }
}

// ---- Der Agent ----

fn claude_args(model: &str, config: &Path) -> Vec<String> {
    let mut a: Vec<String> = ["-p", "--output-format", "text", "--no-session-persistence", "--permission-mode", "dontAsk", "--setting-sources", "", "--tools", "", "--strict-mcp-config", "--mcp-config"].map(String::from).into();
    a.push(config.to_string_lossy().into_owned());
    a.push("--allowedTools".into());
    a.push(tools().iter().map(|t| format!("mcp__{SERVER}__{}", t["name"].as_str().unwrap_or(""))).collect::<Vec<_>>().join(","));
    if !model.is_empty() { a.extend(["--model".into(), model.into()]); }
    a
}

/// Text für die Einstellungen von Codex (TOML). Einfache Anführungszeichen, weil Windows doppelte in Argumenten schlecht verträgt.
fn toml(s: &str) -> String { if s.contains('\'') { json!(s).to_string() } else { format!("'{s}'") } }

/// Was Codex abgeschaltet bekommt, wenn es nur antworten soll (auch in ai.rs)
pub(crate) const CODEX_OFF: [&str; 10] = ["shell_tool", "unified_exec", "view_image", "apps", "plugins", "hooks", "image_generation", "multi_agent", "browser_use", "computer_use"];
fn codex_args(model: &str, exe: &str) -> Vec<String> {
    let mut a: Vec<String> = ["exec", "--skip-git-repo-check", "--ephemeral", "--ignore-user-config", "-s", "read-only"].map(String::from).into();
    let mut c = |v: String| a.extend(["-c".to_string(), v]);
    c("approval_policy=never".into());
    c("web_search='disabled'".into());
    for f in CODEX_OFF { c(format!("features.{f}=false")); }
    c(format!("mcp_servers.{SERVER}.command={}", toml(exe)));
    c(format!("mcp_servers.{SERVER}.args=['--mcp','tester']"));
    // Der Schlüssel geht über die Umgebung, in den Argumenten könnte ihn jedes Programm lesen
    c(format!("mcp_servers.{SERVER}.env_vars=['LENZO_BROWSER_PORT','LENZO_BROWSER_TOKEN']"));
    c(format!("mcp_servers.{SERVER}.tool_timeout_sec=90"));
    // Nur für diesen einen Server und nur für diesen Lauf: seine Werkzeuge können nichts ausser der App bedienen
    c(format!("mcp_servers.{SERVER}.default_tools_approval_mode='approve'"));
    if !model.is_empty() { a.extend(["-m".into(), model.into()]); }
    a
}

fn spawn(names: [&str; 2], args: &[String], dir: &Path, env: [(&str, &str); 2], prompt: String, log: Arc<Mutex<String>>) -> Result<Child, String> {
    for name in names {
        let mut cmd = Command::new(name);
        cmd.args(args).current_dir(dir).envs(env).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).no_window();
        #[cfg(not(windows))]
        { use std::os::unix::process::CommandExt; cmd.process_group(0); }
        let mut child = match cmd.spawn() { Ok(c) => c, Err(e) if e.kind() == std::io::ErrorKind::NotFound => continue, Err(e) => return Err(format!("{} konnte nicht starten: {e}", names[0])) };
        if let Some(mut i) = child.stdin.take() { std::thread::spawn(move || { let _ = i.write_all(prompt.as_bytes()); }); }
        fn follow(mut p: impl Read + Send + 'static, log: Arc<Mutex<String>>) {
            std::thread::spawn(move || {
                let mut buf = [0u8; 4096];
                while let Ok(n) = p.read(&mut buf) {
                    if n == 0 { break; }
                    let mut l = log.lock().unwrap_or_else(|e| e.into_inner());
                    l.push_str(&String::from_utf8_lossy(&buf[..n]));
                    if l.len() > 8000 { let cut = l.ceil_char_boundary(l.len() - 4000); l.drain(..cut); }
                }
            });
        }
        if let Some(p) = child.stdout.take() { follow(p, log.clone()); }
        if let Some(p) = child.stderr.take() { follow(p, log.clone()); }
        return Ok(child);
    }
    Err(format!("{} wurde nicht gefunden. Installiere es und melde dich einmal an.", if names[0] == "codex" { "Codex" } else { "Claude Code" }))
}

fn tail(log: &str) -> String {
    let lines: Vec<&str> = log.lines().map(str::trim).filter(|l| !l.is_empty()).collect();
    lines[lines.len().saturating_sub(4)..].join("\n").chars().take(500).collect()
}

/// Wächter: Ende des Agenten und Zeitlimit
fn watch(app: AppHandle, token: String, log: Arc<Mutex<String>>) {
    let start = Instant::now();
    let mut done: Option<Instant> = None;
    loop {
        std::thread::sleep(Duration::from_millis(250));
        let (gone, running) = {
            let t = app.state::<Tester>();
            let mut g = t.lock();
            let Some(r) = g.run.as_mut().filter(|r| r.token == token) else { return };
            let Some(c) = r.child.as_mut() else { return };
            (!matches!(c.try_wait(), Ok(None)), r.status.state == "laeuft")
        };
        if gone && running {
            std::thread::sleep(Duration::from_millis(200));
            let why = tail(&log.lock().unwrap_or_else(|e| e.into_inner()));
            return end(&app, &token, "abgebrochen", &format!("Der Agent hat vorzeitig aufgehört.{}{why}", if why.is_empty() { "" } else { "\n" }));
        }
        if running && start.elapsed() > LIMIT { return end(&app, &token, "abgebrochen", "Nach 10 Minuten abgebrochen."); }
        if !running {
            let since = *done.get_or_insert_with(Instant::now);
            if gone || since.elapsed() > Duration::from_secs(8) {
                let old = app.state::<Tester>().lock().run.as_mut().filter(|r| r.token == token).and_then(|r| r.child.take());
                if let Some(mut c) = old { preview::kill(&mut c); }
                return;
            }
        }
    }
}

// ---- Befehle der Oberfläche ----

/// Startet den Test der App, die für genau diesen Stand läuft
#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub async fn test_start(app: AppHandle, root: State<'_, Root>, dir: String, agent: String, tree: String, by: String, codex: bool, model: String, prompt: String) -> Result<(), String> {
    crate::model::check(&model)?;
    if prompt.trim().is_empty() || prompt.len() > 200_000 { return Err("Der Auftrag für den Test ist leer oder zu lang.".into()); }
    let project = copy_of(&app, &root, &dir, &agent)?.project;
    tauri::async_runtime::spawn_blocking(move || {
        let url = preview::running(&app, &project, &agent, &tree).ok_or("Die App läuft nicht mit diesem Stand. Starte sie zuerst.")?;
        let url = Url::parse(&url).map_err(|e| e.to_string())?;
        let (port, _) = browsectl::bridge().ok_or("Die Verbindung zum Testfenster fehlt. Starte Lenzo neu.")?;
        let token = crate::oauth::random(24)?;
        stop_all(&app);
        let folder = shots(&app, &project, &agent)?;
        let _ = fs::remove_dir_all(&folder);
        fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
        // Leerer Ordner als Arbeitsort: der Prüfer soll das Projekt nicht sehen
        let work = app.path().app_data_dir().map_err(|e| e.to_string())?.join("Testlauf");
        fs::create_dir_all(work.join("leer")).map_err(|e| e.to_string())?;
        let t = app.state::<Tester>();
        let ticket = {
            let mut g = t.lock();
            g.ticket += 1;
            let status = Status { tree, by: by.clone(), state: "laeuft", plan: vec![], steps: vec![], note: String::new() };
            let stamp = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis());
            g.run = Some(Run { project, agent, token: token.clone(), url: url.clone(), stamp, status, child: None, calls: 0, acted: false, refused: vec![] });
            g.ticket
        };
        let started = (|| {
            open_window(&app, &url, &by, &token)?;
            browsectl::settle_in(&app, LABEL, Duration::from_secs(20), None);
            let exe = std::env::current_exe().map_err(|e| e.to_string())?.to_string_lossy().into_owned();
            let port = port.to_string();
            let env = [("LENZO_BROWSER_PORT", port.as_str()), ("LENZO_BROWSER_TOKEN", token.as_str())];
            let log = Arc::new(Mutex::new(String::new()));
            let mut g = t.lock();
            // Inzwischen gestoppt
            if g.ticket != ticket { return Ok(None); }
            let Some(r) = g.run.as_mut().filter(|r| r.status.state == "laeuft") else { return Ok(None) };
            r.child = Some(if codex { spawn(["codex", "codex.cmd"], &codex_args(&model, &exe), &work.join("leer"), env, prompt, log.clone())? } else {
                let config = work.join("werkzeuge.json");
                // Ohne Schlüssel in der Datei: den bekommt der Server aus der Umgebung
                let vars = json!({ "LENZO_BROWSER_PORT": "${LENZO_BROWSER_PORT}", "LENZO_BROWSER_TOKEN": "${LENZO_BROWSER_TOKEN}" });
                fs::write(&config, json!({ "mcpServers": { SERVER: { "type": "stdio", "command": exe, "args": ["--mcp", "tester"], "env": vars } } }).to_string()).map_err(|e| e.to_string())?;
                spawn(["claude", "claude.cmd"], &claude_args(&model, &config), &work.join("leer"), env, prompt, log.clone())?
            });
            Ok(Some(log))
        })();
        match started {
            Ok(Some(log)) => { let (a, k) = (app.clone(), token); std::thread::spawn(move || watch(a, k, log)); Ok(()) }
            Ok(None) => Ok(()),
            Err(e) => { let mine = t.lock().ticket == ticket; if mine { stop_all(&app); } Err(e) }
        }
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command(async)]
pub fn test_stop(app: AppHandle) { stop_all(&app); }

/// Zuschauen: das Testfenster nach vorne holen
#[tauri::command(async)]
pub fn test_show(app: AppHandle) -> Result<(), String> {
    let w = app.get_webview_window(LABEL).ok_or("Der Test ist schon zu Ende.")?;
    let _ = w.unminimize();
    w.show().and_then(|()| w.set_focus()).map_err(|e| e.to_string())
}

/// null, wenn es für diesen Agenten keinen Test gibt
#[tauri::command(async)]
pub fn test_status(root: State<Root>, state: State<Tester>, dir: String, agent: String) -> Result<Option<Status>, String> {
    let project = root.project(&dir)?;
    let g = state.lock();
    Ok(g.run.as_ref().filter(|r| r.project == project && r.agent == agent).map(|r| r.status.clone()))
}

fn picture(app: &AppHandle, project: &Path, agent: &str, file: &str) -> Result<Vec<u8>, String> {
    let ok = file.strip_suffix(".png").is_some_and(|n| !n.is_empty() && n.len() < 40 && n.chars().all(|c| c.is_ascii_digit() || c == '-'));
    if !ok { return Err("Ungültiger Name eines Bildes.".into()); }
    fs::read(shots(app, project, agent)?.join(file)).map_err(|_| "Das Bild gibt es nicht mehr.".into())
}

#[tauri::command(async)]
pub fn test_shot(app: AppHandle, root: State<Root>, dir: String, agent: String, file: String) -> Result<String, String> {
    let c = copy_of(&app, &root, &dir, &agent)?;
    Ok(format!("data:image/png;base64,{}", crate::git::b64(&picture(&app, &c.project, &agent, &file)?)))
}

/// Ein Bild in die Kopie des Agenten legen, damit er den Fehler sieht. Unter .lenzo zählt es nicht zu seinen Änderungen.
#[tauri::command(async)]
pub fn test_shot_for_agent(app: AppHandle, root: State<Root>, dir: String, agent: String, file: String) -> Result<String, String> {
    let c = copy_of(&app, &root, &dir, &agent)?;
    c.give_picture(&file, &picture(&app, &c.project, &agent, &file)?)
}

// ---- Werkzeuge des Prüfers ----

pub fn tools() -> Vec<Value> {
    let tool = |name: &str, about: &str, props: Value, required: &[&str]| json!({ "name": name, "description": about, "inputSchema": { "type": "object", "properties": props, "required": required } });
    let r = json!({ "type": "integer", "description": "Nummer des Elements aus app_read" });
    vec![
        tool("test_plan", "Zuerst aufrufen: die Schritte, die du ausprobierst, in der Reihenfolge. Kurze Titel in einfachen Worten.", json!({ "schritte": { "type": "array", "items": { "type": "string" }, "minItems": 1, "maxItems": MAX_STEPS } }), &["schritte"]),
        tool("app_read", "Die aktuelle Seite der App lesen: Text und nummerierte Bedienelemente.", json!({}), &[]),
        tool("app_look", "Ein Bild der App ansehen, so wie der Nutzer sie sieht.", json!({}), &[]),
        tool("app_click", "Auf ein Element klicken (Nummer aus app_read).", json!({ "ref": r }), &["ref"]),
        tool("app_type", "Text in ein Feld schreiben (ersetzt den alten), optional mit Enter abschicken. Passwortfelder sind gesperrt.", json!({ "ref": r, "text": { "type": "string" }, "submit": { "type": "boolean" } }), &["ref", "text"]),
        tool("app_scroll", "Die Seite scrollen.", json!({ "direction": { "type": "string", "enum": ["down", "up"] } }), &[]),
        tool("app_back", "Eine Seite zurück.", json!({}), &[]),
        tool("app_open", "Eine Seite der App öffnen, zum Beispiel «/» zum Neuladen von vorn.", json!({ "pfad": { "type": "string" } }), &["pfad"]),
        tool("test_step", "Das Ergebnis des aktuellen Schritts melden, solange es in der App zu sehen ist. Lenzo macht dabei ein Bild.", json!({ "ergebnis": { "type": "string", "enum": RESULTS }, "text": { "type": "string", "description": "Was du getan und gesehen hast. Bei einem Fehler auch, was richtig wäre." } }), &["ergebnis", "text"]),
        tool("test_finish", "Am Schluss aufrufen, wenn jeder Schritt ein Ergebnis hat.", json!({}), &[]),
    ]
}
const RESULTS: [&str; 3] = ["klappt", "fehler", "unklar"];

pub fn knows(app: &AppHandle, token: &str) -> bool { !token.is_empty() && app.state::<Tester>().lock().run.as_ref().is_some_and(|r| r.token == token && r.status.state == "laeuft") }

impl Run {
    fn plan(&mut self, args: &Value) -> Result<String, String> {
        if !self.status.steps.is_empty() { return Err("Der Plan steht schon und hat Ergebnisse. Mach beim nächsten Schritt weiter.".into()); }
        let list: Vec<String> = args["schritte"].as_array().into_iter().flatten().filter_map(Value::as_str).map(|s| s.trim().chars().take(120).collect::<String>()).filter(|s| !s.is_empty()).collect();
        if list.is_empty() || list.len() > MAX_STEPS { return Err(format!("Nenne 1 bis {MAX_STEPS} Schritte.")); }
        self.status.plan = list;
        Ok(format!("Los geht es mit Schritt 1: {}", self.status.plan[0]))
    }
    /// Darf jetzt ein Ergebnis kommen? Gibt die Nummer des Schritts zurück.
    fn may_report(&self, args: &Value) -> Result<usize, String> {
        let n = self.status.steps.len();
        if self.status.plan.is_empty() { return Err("Zuerst der Plan (test_plan).".into()); }
        if n >= self.status.plan.len() { return Err("Alle Schritte haben schon ein Ergebnis. Ruf test_finish auf.".into()); }
        if !args["ergebnis"].as_str().is_some_and(|e| RESULTS.contains(&e)) { return Err("ergebnis ist klappt, fehler oder unklar.".into()); }
        if args["text"].as_str().is_none_or(|t| t.trim().is_empty()) { return Err("Schreib in «text», was du gesehen hast.".into()); }
        if !self.acted { return Err(format!("Probier Schritt {} zuerst in der App aus.", n + 1)); }
        Ok(n)
    }
    fn report(&mut self, n: usize, args: &Value, shot: Option<String>) -> String {
        let text = |k: &str, max| args[k].as_str().unwrap_or("").trim().chars().take(max).collect::<String>();
        self.status.steps.push(Step { title: self.status.plan[n].clone(), result: text("ergebnis", 10), text: text("text", 600), shot });
        self.acted = false;
        match self.status.plan.get(n + 1) { Some(next) => format!("Festgehalten. Weiter mit Schritt {}: {next}", n + 2), None => "Festgehalten. Das war der letzte Schritt, ruf jetzt test_finish auf.".into() }
    }
    fn complete(&self) -> Result<(), String> {
        let (have, want) = (self.status.steps.len(), self.status.plan.len());
        if want == 0 { Err("Es gibt noch keinen Plan (test_plan).".into()) } else if have < want { Err(format!("Schritt {} hat noch kein Ergebnis: {}", have + 1, self.status.plan[have])) } else { Ok(()) }
    }
}

/// Ein Aufruf des Prüfers über die Brücke
pub fn call(app: &AppHandle, token: &str, action: &str, args: &Value) -> Value {
    match run_tool(app, token, action, args) {
        Ok((text, None)) => json!({ "text": text }),
        Ok((text, Some(png))) => json!({ "text": text, "image": crate::git::b64(&png) }),
        Err(e) => json!({ "error": e.replace("browser_read", "app_read") }),
    }
}

fn run_tool(app: &AppHandle, token: &str, action: &str, args: &Value) -> Result<(String, Option<Vec<u8>>), String> {
    const OVER: &str = "Der Test ist beendet. Hör auf.";
    let t = app.state::<Tester>();
    // Einer nach dem anderen, auch wenn der Agent mehrere Werkzeuge gleichzeitig ruft
    let _turn = t.turn.lock().unwrap_or_else(|e| e.into_inner());
    let with = |f: &mut dyn FnMut(&mut Run) -> Result<String, String>| { let mut g = t.lock(); f(g.run.as_mut().filter(|r| r.token == token && r.status.state == "laeuft").ok_or(OVER)?) };
    let (mut url, mut place) = (None, None);
    with(&mut |r| {
        r.calls += 1;
        url = Some(r.url.clone());
        place = Some((r.project.clone(), r.agent.clone(), r.status.tree.clone(), r.stamp));
        Ok(String::new())
    })?;
    let (Some(url), Some((project, agent, tree, stamp))) = (url, place) else { return Err(OVER.into()) };
    if with(&mut |r| Ok(r.calls.to_string()))?.parse::<u32>().unwrap_or(0) > MAX_CALLS { end(app, token, "abgebrochen", "Der Agent kam nicht voran und wurde gestoppt."); return Err(OVER.into()); }
    if preview::running(app, &project, &agent, &tree).is_none() { app_gone(app); return Err(OVER.into()); }
    match action {
        "test_plan" => with(&mut |r| r.plan(args)).map(|t| (t, None)),
        "test_step" => {
            let mut n = 0;
            with(&mut |r| { n = r.may_report(args)?; Ok(String::new()) })?;
            let png = app.get_webview_window(LABEL).ok_or_else(|| OVER.to_string()).and_then(|w| shot::take(&w));
            let file = format!("{stamp}-{}.png", n + 1);
            let saved = png.and_then(|p| fs::write(shots(app, &project, &agent)?.join(&file), p).map_err(|e| e.to_string())).is_ok();
            with(&mut |r| Ok(r.report(n, args, saved.then(|| file.clone())))).map(|t| (t, None))
        }
        "test_finish" => { with(&mut |r| r.complete().map(|()| String::new()))?; end(app, token, "fertig", ""); Ok(("Danke, der Test ist abgeschlossen. Antworte nur mit «fertig».".into(), None)) }
        a if a.starts_with("app_") => {
            let done = match a {
                "app_look" => { let w = app.get_webview_window(LABEL).ok_or(OVER)?; ("So sieht die App gerade aus.".to_string(), Some(shot::take(&w)?)) }
                "app_open" => {
                    let to = url.join(args["pfad"].as_str().unwrap_or("/")).map_err(|_| "Ungültiger Pfad.")?;
                    if !same_app(&url, &to) { return Err("Das gehört nicht zu dieser App.".into()); }
                    app.get_webview_window(LABEL).ok_or(OVER)?.navigate(to).map_err(|e| e.to_string())?;
                    browsectl::settle_in(app, LABEL, Duration::from_secs(15), None);
                    (browsectl::page_action(app, LABEL, "read", args, &|_, _| {})?, None)
                }
                _ => (browsectl::page_action(app, LABEL, &a[4..], args, &|_, _| {})?, None),
            };
            let mut notes: Vec<String> = browsectl::eval_in(app, LABEL, "JSON.stringify(window.__lenzoNotes ? window.__lenzoNotes() : [])", Duration::from_secs(2)).ok()
                .and_then(|v| v.as_array().map(|l| l.iter().filter_map(Value::as_str).map(String::from).collect())).unwrap_or_default();
            with(&mut |r| {
                r.acted = true;
                notes.extend(r.refused.drain(..).map(|w| format!("Vom Testfenster nicht zugelassen (kein Fehler der App, Schritt ist «unklar»): {w}")));
                Ok(String::new())
            })?;
            let text = done.0.replace("browser_click / browser_type", "app_click / app_type");
            Ok((if notes.is_empty() { text } else { format!("{text}\n\nSeit dem letzten Aufruf:\n- {}", notes.join("\n- ")) }, done.1))
        }
        _ => Err("Dieses Werkzeug gibt es im Test nicht.".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run() -> Run {
        let status = Status { tree: "a".into(), by: "Rita".into(), state: "laeuft", plan: vec![], steps: vec![], note: String::new() };
        Run { project: PathBuf::new(), agent: "max".into(), token: "t".into(), url: Url::parse("http://localhost:5173/").unwrap(), stamp: 1, status, child: None, calls: 0, acted: false, refused: vec![] }
    }

    #[test]
    fn window_stays_inside_the_app() {
        let app = Url::parse("http://localhost:5173/").unwrap();
        for ok in ["http://localhost:5173/liste?x=1", "http://127.0.0.1:5173/", "about:blank"] { assert!(same_app(&app, &Url::parse(ok).unwrap()), "{ok}"); }
        for no in ["https://github.com/", "http://localhost:3000/", "http://localhost.evil.com:5173/", "file:///etc/passwd", "javascript:alert(1)", "http://192.168.1.4:5173/"] { assert!(!same_app(&app, &Url::parse(no).unwrap()), "{no}"); }
    }

    #[test]
    fn a_test_is_only_done_when_every_step_was_tried() {
        let mut r = run();
        let good = json!({ "ergebnis": "klappt", "text": "Liste ist da" });
        assert!(r.complete().is_err() && r.may_report(&good).is_err(), "ohne Plan geht nichts");
        assert!(r.plan(&json!({ "schritte": [] })).is_err() && r.plan(&json!({ "schritte": ["1", "2", "3", "4", "5", "6"] })).is_err());
        r.plan(&json!({ "schritte": ["Öffnen", "Leer hinzufügen"] })).unwrap();
        assert!(r.may_report(&good).unwrap_err().contains("zuerst"), "ohne die App anzufassen gibt es kein Ergebnis");
        r.acted = true;
        assert!(r.may_report(&json!({ "ergebnis": "super", "text": "x" })).is_err() && r.may_report(&json!({ "ergebnis": "fehler", "text": " " })).is_err());
        let n = r.may_report(&good).unwrap();
        assert!(r.report(n, &good, Some("1-1.png".into())).contains("Schritt 2: Leer hinzufügen"));
        assert!(r.complete().unwrap_err().contains("Leer hinzufügen"));
        assert!(r.may_report(&good).is_err(), "der zweite Schritt muss neu ausprobiert werden");
        assert!(r.plan(&json!({ "schritte": ["Nur einer"] })).is_err(), "Plan nachträglich kürzen geht nicht");
        r.acted = true;
        r.report(1, &json!({ "ergebnis": "fehler", "text": "leere Zeile" }), None);
        assert!(r.complete().is_ok() && r.status.steps[1].shot.is_none());
    }

    #[test]
    fn tester_gets_only_its_own_tools() {
        let c = claude_args("", Path::new("/x/w.json"));
        assert!(c.windows(2).any(|w| w == ["--tools", ""]) && c.contains(&"--strict-mcp-config".to_string()));
        assert!(!c.iter().any(|a| a.contains("bypass") || a.contains("Bash")));
        let x = codex_args("gpt-5.5", r"C:\Program Files\Lenzo\lenzo.exe");
        assert!(x.windows(2).any(|w| w == ["-s", "read-only"]) && x.contains(&"features.shell_tool=false".to_string()));
        assert!(x.contains(&r"mcp_servers.lenzo-tester.command='C:\Program Files\Lenzo\lenzo.exe'".to_string()));
        assert!(!x.iter().any(|a| a.contains("bypass")));
        assert_eq!(toml("/o'b"), "\"/o'b\"");
    }
}
