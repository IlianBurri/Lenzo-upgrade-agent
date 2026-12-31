// Zweites Chat-Backend: das lokale `codex`-CLI. Anders als claude läuft es nicht dauerhaft, sondern pro Nachricht.
// Die Anmeldung bleibt bei Codex selbst.
//
// Normal läuft `codex app-server` (JSON-Zeilen über stdin/stdout): nur so kann Codex nachfragen. Gemessen mit 0.179:
// - Nur `untrusted` fragt vor jedem Schritt. Mit `on-request` läuft `git push` ohne Frage.
// - Beginnt ein Thread mit Schreibzugriff, trägt Codex das Projekt als «trusted» in die Einstellungen des Nutzers ein.
//   Darum beginnt er immer mit read-only, den Zugriff bekommt erst die einzelne Nachricht.
// - Eigene Regeln (`rules/*.rules`) mit «allow» laufen ohne Frage und ohne Sandbox. Abschalten geht nicht, Lenzo weist darauf hin.
// Ein älteres Codex ohne diese Schnittstelle läuft wie früher über `codex exec --json` (ab der zweiten Nachricht `resume <Thread>`).
// Die Lenzo-Werkzeuge kommen nur für diesen Aufruf per `-c` dazu, der Schlüssel per Umgebungsvariable:
// die Codex-Konfiguration des Nutzers wird nicht verändert.
use crate::{files::Root, proc::NoWindow};
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    io::{self, BufRead, BufReader, Write},
    path::{Path, PathBuf},
    process::{Child, ChildStdin, ChildStdout, Command, Stdio},
    sync::{
        atomic::{AtomicBool, AtomicU32, Ordering},
        Arc, Mutex,
    },
    thread,
};
use tauri::{AppHandle, Emitter, Manager, State};

struct Chat {
    mode: String,
    model: String,
    effort: String,
    web: bool,
    sandbox: String,
    dir: std::path::PathBuf,
    thread_id: Arc<Mutex<Option<String>>>,
    child: Option<Child>,
    /// `untrusted` (Lenzo entscheidet jeden Schritt) oder `never` (nur lesen, Codex fragt nicht)
    policy: String,
    /// Voller Zugriff, weil Lenzo vor jedem Schritt entscheidet. Sonst nur lesen.
    full: bool,
    talk: Arc<Mutex<Talk>>,
    /// Hat Lenzo in dieser Sitzung schon auf eigene Codex-Regeln oder ein altes Codex hingewiesen?
    told: Arc<AtomicBool>,
}

/// Leitung zum laufenden app-server und die Fragen, die noch offen sind
#[derive(Default)]
struct Talk {
    stdin: Option<ChildStdin>,
    open: HashMap<String, (Value, Ask)>,
}
impl Talk {
    fn say(&mut self, v: &Value) -> io::Result<()> {
        let w = self.stdin.as_mut().ok_or(io::ErrorKind::BrokenPipe)?;
        writeln!(w, "{v}")?;
        w.flush()
    }
}

#[derive(Clone, Copy, PartialEq, Debug)]
enum Ask { Step, Tool }

/// Was Lenzo dem Nutzer vorlegen kann. Alles andere beantwortet `refusal` sofort, sonst hinge die Runde.
fn ask_kind(m: &Value) -> Option<Ask> {
    match m["method"].as_str()? {
        "item/commandExecution/requestApproval" | "item/fileChange/requestApproval" => Some(Ask::Step),
        "mcpServer/elicitation/request" if m["params"]["_meta"]["codex_approval_kind"] == "mcp_tool_call" => Some(Ask::Tool),
        _ => None,
    }
}
/// Immer nur für dieses eine Mal: «für diese Sitzung» merkt sich Lenzo selbst, eine dauerhafte Regel legt es nie an
fn answer(kind: Ask, allow: bool) -> Value {
    let word = if allow { "accept" } else { "decline" };
    match kind {
        Ask::Step => json!({ "decision": word }),
        Ask::Tool => json!({ "action": word, "content": null, "_meta": null }),
    }
}
fn refusal(m: &Value) -> Value {
    match m["method"].as_str().unwrap_or("") {
        "mcpServer/elicitation/request" => json!({ "id": m["id"], "result": answer(Ask::Tool, false) }),
        "item/permissions/requestApproval" => json!({ "id": m["id"], "result": { "permissions": {}, "scope": "turn" } }),
        _ => json!({ "id": m["id"], "error": { "code": -32601, "message": "Lenzo kennt diese Anfrage nicht." } }),
    }
}

#[derive(Default)]
pub struct Sessions {
    map: Mutex<HashMap<u32, Chat>>,
    next: AtomicU32,
}

/// `sandbox`: was die Rechte des Agenten erlauben (read-only, workspace-write, full). Der Modus «plan» liest immer nur.
fn args(mode: &str, model: &str, effort: &str, web: bool, sandbox: &str, thread_id: Option<&str>) -> Vec<String> {
    let mut a: Vec<String> = ["exec", "--json", "--skip-git-repo-check", "-c", "approval_policy=never"].map(String::from).into();
    if !model.is_empty() {
        a.extend(["-m".into(), model.into()]);
    }
    // Denkstärke aus der Modellauswahl, auf die Stufen von Codex abgebildet
    if let Some(e) = crate::model::codex_effort(effort) {
        a.extend(["-c".into(), format!("model_reasoning_effort={e}")]);
    }
    // Websuche nur für Agenten mit Browser-Zugriff (neuere Codex haben sie sonst von selbst an)
    a.extend(["-c".into(), if web { "tools.web_search=true" } else { "web_search=\"disabled\"" }.into()]);
    match (mode, sandbox) {
        ("plan", _) | (_, "read-only") => a.extend(["-s".into(), "read-only".into()]),
        ("bypassPermissions" | "default", "full") => a.push("--dangerously-bypass-approvals-and-sandbox".into()),
        _ => a.extend(["-s".into(), "workspace-write".into()]),
    }
    if let Some(id) = thread_id {
        a.extend(["resume".into(), id.into()]);
    }
    a
}

/// npm legt unter Windows `codex.cmd` an, ein Installer `codex.exe`
fn spawn_codex(args: &[String], dir: &Path) -> io::Result<Child> {
    let mut last = io::Error::from(io::ErrorKind::NotFound);
    for program in ["codex", "codex.cmd"] {
        let mut cmd = Command::new(program);
        cmd.args(args).current_dir(dir).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).no_window();
        match cmd.spawn() {
            Err(e) if e.kind() == io::ErrorKind::NotFound => last = e,
            r => return r,
        }
    }
    Err(last)
}

// Die Argumente kommen einzeln aus der Oberfläche (invoke)
#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub fn codex_start(root: State<Root>, sessions: State<Sessions>, dir: String, mode: String, model: String, web: bool, sandbox: String, policy: String, full: bool, effort: Option<String>, resume: Option<String>) -> Result<u32, String> {
    crate::model::check(&model)?;
    let effort = effort.unwrap_or_default();
    crate::model::effort(&effort)?;
    if !matches!(mode.as_str(), "plan" | "default" | "acceptEdits" | "bypassPermissions") {
        return Err("Unbekannter Modus.".into());
    }
    if !matches!(sandbox.as_str(), "read-only" | "workspace-write" | "full") {
        return Err("Unbekannte Sandbox.".into());
    }
    if !matches!(policy.as_str(), "untrusted" | "never") || (full && policy != "untrusted") {
        return Err("Unbekannte Freigabe.".into());
    }
    let thread = crate::model::session(resume.as_deref())?.map(String::from);
    let dir = root.project(&dir)?;
    let id = sessions.next.fetch_add(1, Ordering::Relaxed) + 1;
    sessions.map.lock().unwrap().insert(id, Chat { mode, model, effort, web, sandbox, dir, thread_id: Arc::new(Mutex::new(thread)), child: None, policy, full, talk: Arc::default(), told: Arc::default() });
    Ok(id)
}

fn emit(app: &AppHandle, id: u32, mut v: Value) {
    v["id"] = id.into();
    let _ = app.emit("codex", v);
}
/// Fehlertext an die Oberfläche. Ergebnis: ob Codex über seine Einstellungen klagt.
fn forward_errors(app: &AppHandle, id: u32, child: &mut Child) -> thread::JoinHandle<bool> {
    let (app, stderr) = (app.clone(), child.stderr.take().unwrap());
    thread::spawn(move || BufReader::new(stderr).lines().map_while(Result::ok).fold(false, |bad, line| {
        let bad = bad || bad_config(&line);
        emit(&app, id, json!({ "err": line }));
        bad
    }))
}
/// Eine kaputte `config.toml` ist kein altes Codex
fn bad_config(line: &str) -> bool { let l = line.to_lowercase(); l.contains("config.toml") || l.contains("error loading config") }
/// Runde zu Ende: Prozess holen, falls die Sitzung noch existiert (sonst hat der Nutzer sie gestoppt)
fn take_child(app: &AppHandle, id: u32) -> Option<Child> { app.state::<Sessions>().map.lock().unwrap().get_mut(&id).and_then(|c| c.child.take()) }

const NOT_STARTED: &str = "Ist Codex installiert und angemeldet (codex login)?";

#[tauri::command]
pub fn codex_send(app: AppHandle, sessions: State<Sessions>, id: u32, text: String) -> Result<(), String> {
    let mut map = sessions.map.lock().unwrap();
    let chat = map.get_mut(&id).ok_or("Sitzung nicht gefunden.")?;
    if chat.child.is_some() {
        return Err("Codex arbeitet noch.".into());
    }
    let mut child = spawn_codex(&["app-server".into()], &chat.dir).map_err(|e| format!("codex konnte nicht gestartet werden: {e}. {NOT_STARTED}"))?;
    let out = child.stdout.take().unwrap();
    let complaints = forward_errors(&app, id, &mut child);
    *chat.talk.lock().unwrap() = Talk { stdin: child.stdin.take(), open: HashMap::new() };
    chat.child = Some(child);
    let run = Run { app, id, talk: chat.talk.clone(), thread_id: chat.thread_id.clone(), told: chat.told.clone(), dir: chat.dir.clone(), policy: chat.policy.clone(), full: chat.full, model: chat.model.clone(), effort: chat.effort.clone(), web: chat.web };
    drop(map);
    thread::spawn(move || {
        let end = run.turn(out, &text);
        *run.talk.lock().unwrap() = Talk::default();
        let Some(mut child) = take_child(&run.app, id) else { return };
        // Ohne stdin endet der app-server von selbst
        let _ = child.kill();
        let _ = child.wait();
        match end {
            End::Done(ok) => emit(&run.app, id, json!({ "turnEnd": true, "ok": ok })),
            End::TooOld => {
                if !complaints.join().unwrap_or(false) && !run.told.swap(true, Ordering::Relaxed) { emit(&run.app, id, json!({ "tooOld": true })); }
                if let Err(e) = send_exec(&run.app, id, text) {
                    emit(&run.app, id, json!({ "line": json!({ "type": "error", "message": e }).to_string() }));
                    emit(&run.app, id, json!({ "turnEnd": true, "ok": false }));
                }
            }
        }
    });
    Ok(())
}

enum End {
    Done(bool),
    /// Der app-server fehlt oder kennt die Freigaben nicht. Nur möglich, bevor der Auftrag losging.
    TooOld,
}

struct Run {
    app: AppHandle, id: u32, talk: Arc<Mutex<Talk>>, thread_id: Arc<Mutex<Option<String>>>, told: Arc<AtomicBool>,
    dir: PathBuf, policy: String, full: bool, model: String, effort: String, web: bool,
}
impl Run {
    fn line(&self, v: Value) { emit(&self.app, self.id, json!({ "line": v.to_string() })); }
    fn say(&self, v: Value) { let _ = self.talk.lock().unwrap().say(&v); }

    fn thread_params(&self, resume: Option<&str>) -> Value {
        let mut p = json!({
            "cwd": self.dir, "approvalPolicy": self.policy, "approvalsReviewer": "user", "sandbox": "read-only",
            // Ohne tty kann der Agent nichts in ein laufendes Programm tippen, dort fragt Codex nämlich nicht
            "config": { "web_search": if self.web { "live" } else { "disabled" }, "features.unified_exec_tty": false },
        });
        if !self.model.is_empty() { p["model"] = self.model.as_str().into(); }
        if let Some(t) = resume { p["threadId"] = t.into(); p["excludeTurns"] = true.into(); }
        p
    }

    fn turn(&self, out: ChildStdout, text: &str) -> End {
        const INIT: u64 = 1;
        const THREAD: u64 = 2;
        const TURN: u64 = 3;
        let resume = self.thread_id.lock().unwrap().clone();
        self.say(json!({ "id": INIT, "method": "initialize", "params": { "clientInfo": { "name": "lenzo", "title": "Lenzo", "version": env!("CARGO_PKG_VERSION") }, "capabilities": null } }));
        let (mut started, mut thread) = (false, String::new());
        for line in BufReader::new(out).lines().map_while(Result::ok) {
            let Ok(m) = serde_json::from_str::<Value>(&line) else { continue };
            match (m["method"].as_str(), m.get("id")) {
                // Codex fragt
                (Some(_), Some(rid)) => match ask_kind(&m) {
                    Some(kind) => { self.talk.lock().unwrap().open.insert(rid.to_string(), (rid.clone(), kind)); self.line(m); }
                    None => self.say(refusal(&m)),
                },
                (Some("turn/completed"), None) if m["params"]["threadId"] == thread.as_str() => {
                    let t = &m["params"]["turn"];
                    if let Some(e) = t["error"]["message"].as_str() { self.line(json!({ "type": "error", "message": e })); }
                    return End::Done(t["status"] == "completed");
                }
                (Some("item/started" | "item/completed" | "serverRequest/resolved"), None) => {
                    let mut m = m;
                    if let Some(changes) = m["params"]["item"]["changes"].as_array_mut() { for c in changes { locate(&self.dir, c); } }
                    self.line(m);
                }
                (Some(_), None) => {}
                // Antworten auf unsere drei Aufrufe
                (None, Some(rid)) => {
                    let error = m["error"]["message"].as_str();
                    match rid.as_u64() {
                        Some(INIT) => {
                            if error.is_some() { return End::TooOld; }
                            self.tell_rules(&m["result"]);
                            self.say(json!({ "method": "initialized" }));
                            self.say(json!({ "id": THREAD, "method": if resume.is_some() { "thread/resume" } else { "thread/start" }, "params": self.thread_params(resume.as_deref()) }));
                        }
                        Some(THREAD) => {
                            if let Some(e) = error {
                                // Den alten Chat gibt es nicht mehr: die Oberfläche beginnt einen neuen (sie kennt den Satz von `codex exec`)
                                if resume.is_some() && lost(e) { emit(&self.app, self.id, json!({ "err": format!("no rollout found: {e}") })); return End::Done(false); }
                                if matches!(m["error"]["code"].as_i64(), Some(-32602..=-32600)) { return End::TooOld; }
                                self.line(json!({ "type": "error", "message": e }));
                                return End::Done(false);
                            }
                            let r = &m["result"];
                            if !holds(r, &self.policy) { return End::TooOld; }
                            thread = r["thread"]["id"].as_str().unwrap_or_default().into();
                            *self.thread_id.lock().unwrap() = Some(thread.clone());
                            self.line(json!({ "type": "thread.started", "thread_id": thread }));
                            let mut p = json!({ "threadId": thread, "input": [{ "type": "text", "text": text, "text_elements": [] }],
                                "sandboxPolicy": if self.full { json!({ "type": "dangerFullAccess" }) } else { json!({ "type": "readOnly", "networkAccess": false }) } });
                            if let Some(e) = crate::model::codex_effort(&self.effort) { p["effort"] = e.into(); }
                            started = true;
                            self.say(json!({ "id": TURN, "method": "turn/start", "params": p }));
                        }
                        Some(TURN) => if let Some(e) = error { self.line(json!({ "type": "error", "message": e })); return End::Done(false); },
                        _ => {}
                    }
                }
                _ => {}
            }
        }
        // Zu Ende ohne Ergebnis: vor dem Auftrag fehlt der app-server, danach ist Codex abgestürzt
        if started { End::Done(false) } else { End::TooOld }
    }

    /// Einmal pro Sitzung sagen, für welche Befehle Codex wegen eigener Regeln nicht nachfragt
    fn tell_rules(&self, init: &Value) {
        let rules = rules_in(&home_of(init), &self.dir);
        if !rules.is_empty() && !self.told.swap(true, Ordering::Relaxed) { emit(&self.app, self.id, json!({ "rules": rules })); }
    }
}

/// Liegt die Änderung im Projekt? Verknüpfungen aufgelöst, auch das Ziel beim Verschieben. `.git` und `.codex` zählen als
/// ausserhalb: dort liesse sich etwas ablegen, das später ohne Frage läuft.
pub(crate) fn locate(dir: &Path, change: &mut Value) {
    let Ok(base) = dir.canonicalize() else { return };
    let real = |p: &str| -> Option<PathBuf> {
        let p = dir.join(p);
        if p.components().any(|c| c == std::path::Component::ParentDir) { return None; }
        // Neue Dateien gibt es noch nicht: der nächste Ordner darüber zählt. Eine Verknüpfung ins Leere bleibt unbekannt.
        let mut up = p.as_path();
        while up.symlink_metadata().is_err() { up = up.parent()?; }
        Some(up.canonicalize().ok()?.join(p.strip_prefix(up).ok()?))
    };
    let inside = |p: &str| real(p).and_then(|r| r.strip_prefix(&base).ok().map(Path::to_path_buf))
        .filter(|r| !r.components().any(|c| [".git", ".codex", ".opencode"].iter().any(|x| c.as_os_str().eq_ignore_ascii_case(x))));
    let rel = change["path"].as_str().and_then(inside);
    let target = change["kind"]["move_path"].as_str().or(change["kind"]["movePath"].as_str()).map(|p| (p.to_string(), inside(p)));
    change["outside"] = (rel.is_none() || target.as_ref().is_some_and(|(_, t)| t.is_none())).into();
    let mut shown = rel.map(|r| r.display().to_string()).unwrap_or_else(|| change["path"].as_str().unwrap_or_default().into());
    if let Some((p, t)) = target { shown = format!("{shown} → {}", t.map(|t| t.display().to_string()).unwrap_or(p)); }
    change["rel"] = shown.into();
}

/// Hat Codex die strenge Einstellung wirklich übernommen? Sonst lieber der alte Weg.
fn holds(r: &Value, policy: &str) -> bool { r["thread"]["id"].is_string() && r["approvalPolicy"] == policy && r["approvalsReviewer"] == "user" }
fn lost(e: &str) -> bool { let e = e.to_lowercase(); e.contains("no rollout found") || e.contains("thread not found") || e.contains("not found for thread") }

fn home_of(init: &Value) -> PathBuf {
    init["codexHome"].as_str().map(PathBuf::from).or_else(|| std::env::var_os("CODEX_HOME").map(PathBuf::from))
        .or_else(|| std::env::home_dir().map(|h| h.join(".codex"))).unwrap_or_default()
}

/// Dauerhaft erlaubte Befehle aus den Regeln von Codex
#[derive(serde::Serialize, Clone, PartialEq, Debug)]
pub struct Rule { command: String, file: String }

fn rules_in(home: &Path, dir: &Path) -> Vec<Rule> {
    let mut out = Vec::new();
    for folder in [home.join("rules"), dir.join(".codex").join("rules")] {
        let mut files: Vec<_> = std::fs::read_dir(folder).into_iter().flatten().flatten().map(|e| e.path()).filter(|p| p.extension().is_some_and(|e| e == "rules")).collect();
        files.sort();
        for f in files {
            if let Ok(text) = std::fs::read_to_string(&f) {
                out.extend(allowed(&text).into_iter().map(|command| Rule { command, file: f.display().to_string() }));
            }
        }
    }
    out.truncate(50);
    out
}
/// `prefix_rule(pattern=["git", "push"], decision="allow")`: ohne `decision` gilt bei Codex «allow»
fn allowed(text: &str) -> Vec<String> {
    let text: String = text.lines().filter(|l| !l.trim_start().starts_with('#')).collect::<Vec<_>>().join("\n");
    text.split("prefix_rule").skip(1).filter_map(|r| {
        // Bis zur schliessenden Klammer des Aufrufs, Klammern in Texten zählen nicht
        let (mut depth, mut quote, mut end) = (0, None, r.len());
        for (i, c) in r.char_indices() {
            match (quote, c) {
                (Some(q), c) if c == q => quote = None,
                (Some(_), _) => {}
                (None, '"' | '\'') => quote = Some(c),
                (None, '(') => depth += 1,
                (None, ')') => { depth -= 1; if depth == 0 { end = i; break; } }
                _ => {}
            }
        }
        let r = &r[..end];
        let after = |key: &str| r.find(key).map(|i| r[i + key.len()..].trim_start().trim_start_matches('=').trim_start());
        if after("decision").is_some_and(|d| !d[1.min(d.len())..].starts_with("allow")) { return None; }
        let p = after("pattern")?;
        let (mut depth, mut words, mut word, mut quote) = (0, Vec::<String>::new(), String::new(), None);
        for c in p.chars() {
            match (quote, c) {
                (Some(q), c) if c == q => { quote = None; if depth > 1 && !words.is_empty() && words.last().is_some_and(|w| w.ends_with('|')) { words.last_mut().unwrap().push_str(&word); } else { words.push(word.clone()); } word.clear(); }
                (Some(_), c) => word.push(c),
                (None, '"' | '\'') => quote = Some(c),
                (None, '[') => depth += 1,
                (None, ']') => { depth -= 1; if depth == 0 { break; } }
                // Innere Liste: eines von mehreren Wörtern
                (None, ',') if depth > 1 => if let Some(w) = words.last_mut() { w.push('|'); },
                _ => {}
            }
        }
        (!words.is_empty()).then(|| words.join(" "))
    }).collect()
}

#[derive(serde::Serialize)]
pub struct Info { asks: bool, rules: Vec<Rule> }

/// Für die Rechte eines Agenten: kann das installierte Codex nachfragen, und wofür tut es das wegen eigener Regeln nicht?
#[tauri::command]
pub async fn codex_info(root: State<'_, Root>, dir: Option<String>) -> Result<Info, String> {
    let dir = match dir { Some(d) => root.project(&d)?, None => std::env::temp_dir() };
    tauri::async_runtime::spawn_blocking(move || {
        let mut child = spawn_codex(&["app-server".into()], &dir).map_err(|e| e.to_string())?;
        let (stdin, out) = (child.stdin.take(), child.stdout.take().unwrap());
        let _ = Talk { stdin, open: HashMap::new() }.say(&json!({ "id": 1, "method": "initialize", "params": { "clientInfo": { "name": "lenzo", "title": "Lenzo", "version": env!("CARGO_PKG_VERSION") }, "capabilities": null } }));
        // `Talk` ist weg und damit stdin zu: der Prozess antwortet noch und endet dann, hängen kann das Lesen also nicht
        let init = BufReader::new(out).lines().map_while(Result::ok).filter_map(|l| serde_json::from_str::<Value>(&l).ok()).find(|m| m["id"] == 1);
        let _ = child.kill();
        let _ = child.wait();
        if init.is_none() && child.stderr.take().is_some_and(|e| BufReader::new(e).lines().map_while(Result::ok).any(|l| bad_config(&l))) {
            return Err("Die Einstellungen von Codex sind fehlerhaft.".into());
        }
        let ok = init.as_ref().is_some_and(|m| m["result"].is_object());
        Ok(Info { asks: ok, rules: init.filter(|_| ok).map(|m| rules_in(&home_of(&m["result"]), &dir)).unwrap_or_default() })
    }).await.map_err(|e| e.to_string())?
}

/// Deine Antwort auf eine Frage von Codex
#[tauri::command]
pub fn codex_respond(sessions: State<Sessions>, id: u32, request_id: String, allow: bool) -> Result<(), String> {
    let talk = sessions.map.lock().unwrap().get(&id).ok_or("Sitzung nicht gefunden.")?.talk.clone();
    let mut talk = talk.lock().unwrap();
    // Inzwischen erledigt (gestoppt oder schon beantwortet): nichts zu tun
    let Some((rid, kind)) = talk.open.remove(&request_id) else { return Ok(()) };
    talk.say(&json!({ "id": rid, "result": answer(kind, allow) })).map_err(|e| e.to_string())
}

/// Verbrauch des ChatGPT-Abos, wie ihn Codex selbst anzeigt. Kostet keine Token. null: Codex kennt ihn nicht (zum Beispiel mit API-Schlüssel).
#[tauri::command]
pub async fn codex_limits() -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let mut child = spawn_codex(&["app-server".into()], &std::env::temp_dir()).map_err(|e| e.to_string())?;
        let (out, mut talk) = (child.stdout.take().unwrap(), Talk { stdin: child.stdin.take(), open: HashMap::new() });
        let child = Arc::new(Mutex::new(child));
        let (c, over) = (child.clone(), Arc::new(AtomicBool::new(false)));
        let o = over.clone();
        // Ohne Netz kommt vielleicht nie eine Antwort
        thread::spawn(move || { for _ in 0..80 { thread::sleep(std::time::Duration::from_millis(250)); if o.load(Ordering::Relaxed) { return; } } let _ = c.lock().unwrap().kill(); });
        let _ = talk.say(&json!({ "id": 1, "method": "initialize", "params": { "clientInfo": { "name": "lenzo", "title": "Lenzo", "version": env!("CARGO_PKG_VERSION") }, "capabilities": null } }));
        let mut found = Value::Null;
        for m in BufReader::new(out).lines().map_while(Result::ok).filter_map(|l| serde_json::from_str::<Value>(&l).ok()) {
            if m["id"] == 1 {
                if m["error"].is_object() { break; }
                let _ = talk.say(&json!({ "method": "initialized" }));
                let _ = talk.say(&json!({ "id": 2, "method": "account/rateLimits/read", "params": null }));
            }
            if m["id"] == 2 { found = m["result"]["rateLimits"].clone(); break; }
        }
        over.store(true, Ordering::Relaxed);
        let mut child = child.lock().unwrap();
        let _ = child.kill();
        let _ = child.wait();
        Ok(found)
    }).await.map_err(|e| e.to_string())?
}

/// Der frühere Weg für ein Codex, das nicht nachfragen kann
fn send_exec(app: &AppHandle, id: u32, text: String) -> Result<(), String> {
    let sessions = app.state::<Sessions>();
    let mut map = sessions.map.lock().unwrap();
    let Some(chat) = map.get_mut(&id) else { return Ok(()) };
    let resume = chat.thread_id.lock().unwrap().clone();
    let mut child = spawn_codex(&args(&chat.mode, &chat.model, &chat.effort, chat.web, &chat.sandbox, resume.as_deref()), &chat.dir)
        .map_err(|e| format!("codex konnte nicht gestartet werden: {e}. {NOT_STARTED}"))?;
    // Der Auftrag geht über stdin: keine Längengrenze, kein Quoting über cmd.exe
    let mut stdin = child.stdin.take().unwrap();
    let stdout = child.stdout.take().unwrap();
    forward_errors(app, id, &mut child);
    chat.child = Some(child);
    let thread_id = chat.thread_id.clone();
    drop(map);

    let a = app.clone();
    thread::spawn(move || {
        let _ = stdin.write_all(text.as_bytes());
        drop(stdin);
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            if let Ok(v) = serde_json::from_str::<Value>(&line) {
                if v["type"] == "thread.started" {
                    *thread_id.lock().unwrap() = v["thread_id"].as_str().map(String::from);
                }
            }
            emit(&a, id, json!({ "line": line }));
        }
        if let Some(mut child) = take_child(&a, id) {
            let ok = child.wait().map(|s| s.success()).unwrap_or(false);
            emit(&a, id, json!({ "turnEnd": true, "ok": ok }));
        }
    });
    Ok(())
}

/// Unter Windows trifft `kill` nur `cmd.exe` (npm). Codex selbst endet, weil seine Leitung zugeht.
fn end(chat: &mut Chat) {
    if let Some(mut p) = chat.child.take() { let _ = p.kill(); let _ = p.wait(); }
    *chat.talk.lock().unwrap() = Talk::default();
}

/// Alle beenden: die Oberfläche hat neu geladen und kennt sie nicht mehr
pub fn stop_all(sessions: &Sessions) {
    for (_, mut c) in sessions.map.lock().unwrap().drain() { end(&mut c); }
}

#[tauri::command]
pub fn codex_stop(sessions: State<Sessions>, id: u32) {
    if let Some(mut chat) = sessions.map.lock().unwrap().remove(&id) {
        end(&mut chat);
    }
}

#[cfg(test)]
mod tests {
    use super::{allowed, answer, args, ask_kind, holds, locate, lost, refusal, Ask};
    use serde_json::json;

    #[test]
    fn builds_args() {
        let a = args("plan", "", "", false, "full", None);
        assert!(a.windows(2).any(|w| w == ["-s", "read-only"]));
        assert!(!a.contains(&"resume".to_string()));
        assert!(a.iter().any(|x| x == "web_search=\"disabled\""));
        assert!(args("plan", "", "", true, "full", None).iter().any(|x| x == "tools.web_search=true"));
        assert!(args("default", "", "max", false, "full", None).iter().any(|x| x == "model_reasoning_effort=high"));

        let b = args("bypassPermissions", "", "", false, "full", Some("t-1"));
        assert!(b.contains(&"--dangerously-bypass-approvals-and-sandbox".to_string()));
        // Optionen vor «resume», sonst liest Codex sie nicht
        assert_eq!(&b[b.len() - 2..], ["resume", "t-1"]);
    }

    #[test]
    fn sandbox_follows_rights() {
        let has = |a: &[String], s: &str| a.windows(2).any(|w| w[0] == "-s" && w[1] == s);
        assert!(has(&args("default", "", "", false, "read-only", None), "read-only"));
        assert!(has(&args("default", "", "", false, "workspace-write", None), "workspace-write"));
        assert!(args("default", "", "", false, "full", None).contains(&"--dangerously-bypass-approvals-and-sandbox".to_string()));
        assert!(has(&args("plan", "", "", false, "full", None), "read-only"));
    }

    #[test]
    fn passes_model_only_when_set() {
        let with = args("plan", "gpt-5.5", "", false, "full", None);
        assert_eq!(with.windows(2).find(|w| w[0] == "-m").map(|w| w[1].as_str()), Some("gpt-5.5"));
        assert!(!args("plan", "", "", false, "full", None).contains(&"-m".to_string()));
    }

    #[test]
    fn answers_every_request() {
        let m = |method: &str, params: serde_json::Value| json!({ "id": 7, "method": method, "params": params });
        assert_eq!(ask_kind(&m("item/commandExecution/requestApproval", json!({}))), Some(Ask::Step));
        assert_eq!(ask_kind(&m("item/fileChange/requestApproval", json!({}))), Some(Ask::Step));
        assert_eq!(ask_kind(&m("mcpServer/elicitation/request", json!({ "_meta": { "codex_approval_kind": "mcp_tool_call" } }))), Some(Ask::Tool));
        // Ein Formular eines fremden Servers ist keine Freigabe
        let form = m("mcpServer/elicitation/request", json!({ "_meta": null }));
        assert_eq!(ask_kind(&form), None);
        assert_eq!(refusal(&form)["result"]["action"], "decline");
        assert_eq!(refusal(&m("item/permissions/requestApproval", json!({})))["result"]["permissions"], json!({}));
        assert!(refusal(&m("neu/unbekannt", json!({})))["error"].is_object());
        assert_eq!(answer(Ask::Step, true), json!({ "decision": "accept" }));
        assert_eq!(answer(Ask::Step, false), json!({ "decision": "decline" }));
        assert_eq!(answer(Ask::Tool, true)["action"], "accept");
    }

    #[test]
    fn knows_what_lies_outside() {
        let base = std::env::temp_dir().join(format!("lenzo-codex-{}", std::process::id()));
        let dir = base.join("p");
        std::fs::create_dir_all(dir.join("src")).unwrap();
        std::fs::write(dir.join("src/a.ts"), "a").unwrap();
        let look = |path: &str, to: Option<&str>| {
            let mut c = json!({ "path": path, "kind": { "type": "update", "move_path": to } });
            locate(&dir, &mut c);
            (c["outside"].as_bool().unwrap(), c["rel"].as_str().unwrap().replace('\\', "/"))
        };
        let abs = |p: &str| dir.join(p).display().to_string();
        assert_eq!(look(&abs("src/a.ts"), None), (false, "src/a.ts".into()));
        assert_eq!(look(&abs("neu/tief/b.ts"), None), (false, "neu/tief/b.ts".into()));
        assert_eq!(look(&abs("src/a.ts"), Some(&abs("src/b.ts"))), (false, "src/a.ts → src/b.ts".into()));
        assert!(look(&abs("src/a.ts"), Some(&base.join("raus.ts").display().to_string())).0);
        assert!(look(&base.join("raus.ts").display().to_string(), None).0);
        assert!(look(&abs("../raus.ts"), None).0);
        assert!(look(&abs(".git/hooks/pre-commit"), None).0);
        assert!(look(&abs(".codex/rules/x.rules"), None).0);
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(&base, dir.join("link")).unwrap();
            std::os::unix::fs::symlink(base.join("fehlt"), dir.join("leer")).unwrap();
            assert!(look(&abs("link/x.ts"), None).0);
            assert!(look(&abs("leer"), None).0);
        }
        std::fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn old_or_loose_codex_is_not_trusted() {
        let r = |p: &str, w: &str| json!({ "thread": { "id": "t" }, "approvalPolicy": p, "approvalsReviewer": w });
        assert!(holds(&r("untrusted", "user"), "untrusted"));
        assert!(!holds(&r("on-request", "user"), "untrusted"));
        assert!(!holds(&r("untrusted", "auto_review"), "untrusted"));
        assert!(!holds(&json!({}), "untrusted"));
        assert!(lost("no rollout found for thread id x"));
        assert!(!lost("model not supported"));
    }

    #[test]
    fn finds_own_allow_rules() {
        let text = r#"
# prefix_rule(pattern=["rm"], decision="allow")
prefix_rule(pattern=["git", "push"], decision="allow", justification="immer (ja)")
prefix_rule(pattern=["touch"])
prefix_rule(
    pattern = ["npm", ["publish", "install"]],
    decision = "allow",
)
prefix_rule(pattern=["sudo"], decision="forbidden")
prefix_rule(decision="prompt", pattern=["curl"])
"#;
        assert_eq!(allowed(text), ["git push", "touch", "npm publish|install"]);
        assert!(allowed("").is_empty());
    }
}
