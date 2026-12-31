// Weitere Chat-Backends über das Agent Client Protocol (agentclientprotocol.com, Version 1): GitHub Copilot (`copilot --acp`)
// und OpenCode (`opencode acp`). JSON-Zeilen über stdin/stdout, ein Prozess pro Nachricht wie bei Codex. Die Anmeldung bleibt beim CLI.
//
// Wer fragt wann?
// - Copilot fragt von sich aus vor Schreiben und Befehlen. `COPILOT_ALLOW_ALL` würde das abschalten, darum fällt es weg.
// - OpenCode erlaubt von sich aus alles. Lenzo gibt beim Start Regeln mit, die zuletzt gelten («fragen» für alles ausser Lesen).
//   Einstellungen und Plugins aus dem Projekt lädt es nicht: ein fremdes Projekt könnte sonst eigenen Code mitbringen.
// - Ändert ein Agent trotzdem etwas ohne Frage, stoppt ihn der Chat (acpEvents.ts).
use crate::{codex::locate, files::Root, proc::NoWindow};
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    io::{self, BufRead, BufReader, Write},
    path::{Path, PathBuf},
    process::{Child, ChildStdin, Command, Stdio},
    sync::{atomic::{AtomicU32, Ordering}, Arc, Mutex},
    thread,
};
use tauri::{AppHandle, Emitter, Manager, State};

struct Spec { programs: [&'static str; 2], args: &'static [&'static str], login: &'static str }
fn spec(agent: &str) -> Option<Spec> {
    match agent {
        "copilot" => Some(Spec { programs: ["copilot", "copilot.cmd"], args: &["--acp", "--stdio"], login: "copilot login" }),
        "opencode" => Some(Spec { programs: ["opencode", "opencode.cmd"], args: &["acp"], login: "opencode auth login" }),
        _ => None,
    }
}

/// Regeln für OpenCode in der älteren Schreibweise: die versteht auch die neue Version. Jede Art einzeln, damit nichts aus den
/// eigenen Einstellungen stehen bleibt, und nochmals beim Agenten, weil dessen Regeln erst nach den allgemeinen gelten.
fn opencode_rules() -> Value {
    let rules = json!({
        "*": "ask",
        "read": { "*": "allow", "*.env": "ask", "*.env.*": "ask", "*.env.example": "allow" },
        "glob": "allow", "grep": "allow", "list": "allow", "todowrite": "allow", "todoread": "allow", "skill": "allow",
        "edit": "ask", "bash": "ask", "webfetch": "ask", "websearch": "ask", "external_directory": "ask",
        // Weitere Agenten hätten eigene Regeln, und Fragen stellt der Agent im Text
        "task": "deny", "question": "deny",
    });
    json!({ "permission": rules, "agent": { "build": { "permission": rules } }, "default_agent": "build", "share": "disabled", "autoupdate": false })
}

fn command(program: &str, agent: &str, s: &Spec) -> Command {
    let mut cmd = Command::new(program);
    cmd.args(s.args).env_remove("COPILOT_ALLOW_ALL");
    if agent == "opencode" {
        cmd.env("OPENCODE_CONFIG_CONTENT", opencode_rules().to_string()).env("OPENCODE_DISABLE_PROJECT_CONFIG", "true").env("OPENCODE_CONFIG_PROJECT_DISABLE", "true").env_remove("OPENCODE_PERMISSION");
    }
    cmd
}
fn spawn(agent: &str, s: &Spec, dir: &Path) -> io::Result<Child> {
    let mut last = io::Error::from(io::ErrorKind::NotFound);
    for program in s.programs {
        match command(program, agent, s).current_dir(dir).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).no_window().spawn() {
            Err(e) if e.kind() == io::ErrorKind::NotFound => last = e,
            r => return r,
        }
    }
    Err(last)
}

struct Chat { agent: String, model: String, dir: PathBuf, session: Arc<Mutex<Option<String>>>, child: Option<Child>, talk: Arc<Mutex<Talk<ChildStdin>>> }

/// Leitung zum Agenten und die Fragen, die noch offen sind (Kennung → Antworten, die er anbietet)
struct Talk<W> { stdin: Option<W>, open: HashMap<String, (Value, Value)> }
impl<W> Default for Talk<W> { fn default() -> Self { Talk { stdin: None, open: HashMap::new() } } }
impl<W: Write> Talk<W> {
    fn say(&mut self, mut v: Value) -> io::Result<()> {
        v["jsonrpc"] = "2.0".into();
        let w = self.stdin.as_mut().ok_or(io::ErrorKind::BrokenPipe)?;
        writeln!(w, "{v}")?;
        w.flush()
    }
}

/// Immer nur für dieses eine Mal: «für diese Sitzung» merkt sich Lenzo selbst. Bietet der Agent kein einmaliges Ja an, bleibt es ein Nein.
fn outcome(options: &Value, allow: bool) -> Value {
    let want = if allow { "allow_once" } else { "reject_once" };
    match options.as_array().into_iter().flatten().find(|o| o["kind"] == want).and_then(|o| o["optionId"].as_str()) {
        Some(id) => json!({ "outcome": { "outcome": "selected", "optionId": id } }),
        None => json!({ "outcome": { "outcome": "cancelled" } }),
    }
}

/// Dateien, um die es in einem Schritt geht, mit der Angabe, ob sie im Projekt liegen
fn files_of(dir: &Path, call: &Value) -> Vec<Value> {
    let mut out: Vec<Value> = Vec::new();
    let kind = if call["kind"] == "delete" { "delete" } else { "update" };
    for c in call["content"].as_array().into_iter().flatten().filter(|c| c["type"] == "diff") {
        out.push(json!({ "path": c["path"], "kind": { "type": if c["oldText"].is_null() { "add" } else { kind } } }));
    }
    for l in call["locations"].as_array().into_iter().flatten() {
        if !out.iter().any(|f| f["path"] == l["path"]) { out.push(json!({ "path": l["path"], "kind": { "type": kind } })); }
    }
    for f in &mut out { locate(dir, f); }
    out
}

const INIT: u64 = 1;
const SESSION: u64 = 2;
const MODEL: u64 = 3;
const PROMPT: u64 = 4;

struct Round<'a> { dir: &'a Path, model: &'a str, resume: Option<String>, text: &'a str }

/// Eine Nachricht von Anfang bis Ende. `emit` geht an den Chat. Ergebnis: hat der Agent sie fertig bearbeitet?
fn drive<W: Write>(out: impl BufRead, talk: &Mutex<Talk<W>>, session: &Mutex<Option<String>>, r: &Round, emit: &dyn Fn(Value)) -> bool {
    let say = |v: Value| { let _ = talk.lock().unwrap().say(v); };
    let fail = |text: &str| emit(json!({ "fail": text }));
    let prompt = |id: &str| say(json!({ "id": PROMPT, "method": "session/prompt", "params": { "sessionId": id, "prompt": [{ "type": "text", "text": r.text }] } }));
    say(json!({ "id": INIT, "method": "initialize", "params": { "protocolVersion": 1, "clientCapabilities": { "fs": { "readTextFile": false, "writeTextFile": false }, "terminal": false }, "clientInfo": { "name": "lenzo", "title": "Lenzo", "version": env!("CARGO_PKG_VERSION") } } }));
    // Beim Fortsetzen spielt der Agent den Verlauf nochmals ab. Den kennt der Chat schon: erst ab der eigenen Nachricht zählt es.
    let (mut current, mut live) = (String::new(), false);
    for line in out.lines().map_while(Result::ok) {
        let Ok(mut m) = serde_json::from_str::<Value>(&line) else { continue };
        let method = m["method"].as_str().map(String::from);
        let ours = live && m["params"]["sessionId"] == current.as_str();
        match (method.as_deref(), m.get("id").cloned()) {
            (Some("session/request_permission"), Some(rid)) if ours => {
                m["params"]["files"] = files_of(r.dir, &m["params"]["toolCall"]).into();
                talk.lock().unwrap().open.insert(rid.to_string(), (rid, m["params"]["options"].clone()));
                emit(json!({ "line": m.to_string() }));
            }
            (Some("session/request_permission"), Some(rid)) => say(json!({ "id": rid, "result": { "outcome": { "outcome": "cancelled" } } })),
            (Some(_), Some(rid)) => say(json!({ "id": rid, "error": { "code": -32601, "message": "Lenzo kennt diese Anfrage nicht." } })),
            (Some("session/update"), None) if ours => {
                let files = files_of(r.dir, &m["params"]["update"]);
                if !files.is_empty() { m["params"]["files"] = files.into(); }
                emit(json!({ "line": m.to_string() }));
            }
            (Some(_), None) => {}
            (None, Some(rid)) => {
                let error = (!m["error"].is_null()).then(|| m["error"]["message"].as_str().unwrap_or("Fehler").to_string());
                if m["error"]["code"] == -32000 { emit(json!({ "login": true })); return false; }
                match rid.as_u64() {
                    Some(INIT) => {
                        if let Some(e) = error { fail(&e); return false; }
                        if m["result"]["protocolVersion"] != 1 { emit(json!({ "old": true })); return false; }
                        let caps = &m["result"]["agentCapabilities"];
                        let mut p = json!({ "cwd": r.dir, "mcpServers": [] });
                        let how = match &r.resume {
                            Some(id) => {
                                let how = if caps["sessionCapabilities"]["resume"].is_object() { "session/resume" } else if caps["loadSession"] == true { "session/load" } else { emit(json!({ "lost": true })); return false };
                                p["sessionId"] = id.as_str().into();
                                current = id.clone();
                                how
                            }
                            None => "session/new",
                        };
                        say(json!({ "id": SESSION, "method": how, "params": p }));
                    }
                    Some(SESSION) => {
                        if let Some(e) = error {
                            // Den alten Chat gibt es nicht mehr: die Oberfläche beginnt einen neuen mit Auszug
                            if r.resume.is_some() { emit(json!({ "lost": true })); } else { fail(&e); }
                            return false;
                        }
                        if let Some(id) = m["result"]["sessionId"].as_str() { current = id.into(); }
                        if current.is_empty() { return false; }
                        *session.lock().unwrap() = Some(current.clone());
                        emit(json!({ "session": current }));
                        let option = m["result"]["configOptions"].as_array().into_iter().flatten().find(|o| o["category"] == "model").and_then(|o| o["id"].as_str());
                        match option {
                            Some(o) if !r.model.is_empty() => say(json!({ "id": MODEL, "method": "session/set_config_option", "params": { "sessionId": current, "configId": o, "value": r.model } })),
                            None if !r.model.is_empty() => { emit(json!({ "noModel": r.model })); return false; }
                            _ => { live = true; prompt(&current); }
                        }
                    }
                    Some(MODEL) => {
                        if error.is_some() { emit(json!({ "noModel": r.model })); return false; }
                        live = true;
                        prompt(&current);
                    }
                    Some(PROMPT) => {
                        if let Some(e) = error { fail(&e); return false; }
                        let why = m["result"]["stopReason"].as_str().unwrap_or("");
                        if why != "end_turn" { emit(json!({ "stopped": why })); }
                        return why == "end_turn";
                    }
                    _ => {}
                }
            }
            _ => {}
        }
    }
    false
}

#[derive(Default)]
pub struct Sessions { map: Mutex<HashMap<u32, Chat>>, next: AtomicU32 }

fn emit(app: &AppHandle, id: u32, mut v: Value) {
    v["id"] = id.into();
    let _ = app.emit("acp", v);
}

#[tauri::command]
pub fn acp_start(root: State<Root>, sessions: State<Sessions>, dir: String, agent: String, model: String, resume: Option<String>) -> Result<u32, String> {
    crate::model::check(&model)?;
    spec(&agent).ok_or("Unbekannter Anbieter.")?;
    let session = crate::model::session(resume.as_deref())?.map(String::from);
    let dir = root.project(&dir)?;
    let id = sessions.next.fetch_add(1, Ordering::Relaxed) + 1;
    sessions.map.lock().unwrap().insert(id, Chat { agent, model, dir, session: Arc::new(Mutex::new(session)), child: None, talk: Arc::default() });
    Ok(id)
}

#[tauri::command]
pub fn acp_send(app: AppHandle, sessions: State<Sessions>, id: u32, text: String) -> Result<(), String> {
    let mut map = sessions.map.lock().unwrap();
    let chat = map.get_mut(&id).ok_or("Sitzung nicht gefunden.")?;
    if chat.child.is_some() { return Err("Der Agent arbeitet noch.".into()); }
    let s = spec(&chat.agent).ok_or("Unbekannter Anbieter.")?;
    let mut child = spawn(&chat.agent, &s, &chat.dir).map_err(|e| format!("{} konnte nicht gestartet werden: {e}. Ist es installiert und angemeldet ({})?", s.programs[0], s.login))?;
    let (out, err) = (child.stdout.take().unwrap(), child.stderr.take().unwrap());
    *chat.talk.lock().unwrap() = Talk { stdin: child.stdin.take(), open: HashMap::new() };
    chat.child = Some(child);
    let (talk, session, dir, model) = (chat.talk.clone(), chat.session.clone(), chat.dir.clone(), chat.model.clone());
    drop(map);
    let a = app.clone();
    thread::spawn(move || for line in BufReader::new(err).lines().map_while(Result::ok) { emit(&a, id, json!({ "err": line })); });
    thread::spawn(move || {
        let resume = session.lock().unwrap().clone();
        let ok = drive(BufReader::new(out), &talk, &session, &Round { dir: &dir, model: &model, resume, text: &text }, &|v| emit(&app, id, v));
        *talk.lock().unwrap() = Talk::default();
        // Gibt es die Sitzung nicht mehr, hat der Nutzer sie gestoppt
        let child = app.state::<Sessions>().map.lock().unwrap().get_mut(&id).and_then(|c| c.child.take());
        let Some(mut child) = child else { return };
        let _ = child.kill();
        let _ = child.wait();
        emit(&app, id, json!({ "turnEnd": true, "ok": ok }));
    });
    Ok(())
}

#[tauri::command]
pub fn acp_respond(sessions: State<Sessions>, id: u32, request_id: String, allow: bool) -> Result<(), String> {
    let talk = sessions.map.lock().unwrap().get(&id).ok_or("Sitzung nicht gefunden.")?.talk.clone();
    let mut talk = talk.lock().unwrap();
    let Some((rid, options)) = talk.open.remove(&request_id) else { return Ok(()) };
    talk.say(json!({ "id": rid, "result": outcome(&options, allow) })).map_err(|e| e.to_string())
}

/// Unter Windows trifft `kill` nur `cmd.exe`. Der Agent selbst endet, weil seine Leitung zugeht.
fn end(chat: &mut Chat) {
    *chat.talk.lock().unwrap() = Talk::default();
    if let Some(mut p) = chat.child.take() { let _ = p.kill(); let _ = p.wait(); }
}
pub fn stop_all(sessions: &Sessions) { for (_, mut c) in sessions.map.lock().unwrap().drain() { end(&mut c); } }

#[tauri::command]
pub fn acp_stop(sessions: State<Sessions>, id: u32) {
    if let Some(mut chat) = sessions.map.lock().unwrap().remove(&id) { end(&mut chat); }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    /// Spielt die Zeilen eines Agenten ab. Ergebnis: fertig?, was Lenzo sagte, was der Chat erfuhr
    fn play(lines: &[Value], model: &str, resume: Option<&str>) -> (bool, Vec<Value>, Vec<Value>) {
        let text = lines.iter().map(|l| l.as_str().map(String::from).unwrap_or(l.to_string())).collect::<Vec<_>>().join("\n");
        let (talk, session, heard) = (Mutex::new(Talk { stdin: Some(Vec::new()), open: HashMap::new() }), Mutex::new(None), RefCell::new(vec![]));
        let ok = drive(text.as_bytes(), &talk, &session, &Round { dir: &std::env::temp_dir(), model, resume: resume.map(String::from), text: "Hallo" }, &|v| heard.borrow_mut().push(v));
        let said = String::from_utf8(talk.into_inner().unwrap().stdin.unwrap()).unwrap().lines().map(|l| serde_json::from_str(l).unwrap()).collect();
        (ok, said, heard.into_inner())
    }
    fn hello(caps: Value) -> Value { json!({ "id": 1, "result": { "protocolVersion": 1, "agentCapabilities": caps } }) }
    fn note(s: &str) -> Value { json!({ "method": "session/update", "params": { "sessionId": s, "update": { "sessionUpdate": "agent_message_chunk", "content": { "type": "text", "text": "x" } } } }) }
    fn done(why: &str) -> Value { json!({ "id": 4, "result": { "stopReason": why } }) }

    #[test]
    fn plays_a_round() {
        let ask = json!({ "id": 0, "method": "session/request_permission", "params": { "sessionId": "s1", "toolCall": { "toolCallId": "c", "kind": "edit", "content": [{ "type": "diff", "path": "/etc/hosts", "oldText": "a", "newText": "b" }] }, "options": [] } });
        let foreign = json!({ "id": 9, "method": "session/request_permission", "params": { "sessionId": "anders", "toolCall": {}, "options": [{ "optionId": "a", "kind": "allow_once" }] } });
        let file = json!({ "id": 7, "method": "fs/write_text_file", "params": { "sessionId": "s1", "path": "/x", "content": "" } });
        let (ok, said, heard) = play(&[hello(json!({})), json!("kaputt {"), json!({ "id": 2, "result": { "sessionId": "s1" } }), note("s1"), note("fremd"), ask, foreign, file, done("end_turn")], "", None);
        assert!(ok);
        assert_eq!(said.iter().filter_map(|m| m["method"].as_str()).collect::<Vec<_>>(), ["initialize", "session/new", "session/prompt"]);
        assert!(said.iter().all(|m| m["jsonrpc"] == "2.0"));
        // Fremde Sitzung: Nein. Dateien schreibt der Agent nicht über Lenzo an den Rechten vorbei.
        assert_eq!(said.iter().find(|m| m["id"] == 9).unwrap()["result"]["outcome"]["outcome"], "cancelled");
        assert_eq!(said.iter().find(|m| m["id"] == 7).unwrap()["error"]["code"], -32601);
        let lines: Vec<Value> = heard.iter().filter_map(|h| h["line"].as_str()).map(|l| serde_json::from_str(l).unwrap()).collect();
        assert_eq!(lines.len(), 2);
        assert_eq!(lines[1]["params"]["files"][0]["outside"], true);
    }

    #[test]
    fn resumes_without_the_replay() {
        let caps = json!({ "loadSession": true });
        let (ok, said, heard) = play(&[hello(caps.clone()), note("alt"), json!({ "id": 2, "result": {} }), note("alt"), done("end_turn")], "", Some("alt"));
        assert!(ok);
        assert_eq!(said[1]["method"], "session/load");
        assert_eq!(heard.iter().filter(|h| h["line"].is_string()).count(), 1);
        let (_, said, _) = play(&[hello(json!({ "loadSession": true, "sessionCapabilities": { "resume": {} } }))], "", Some("alt"));
        assert_eq!(said[1]["method"], "session/resume");
        for lines in [vec![hello(json!({}))], vec![hello(caps), json!({ "id": 2, "error": { "code": -32002, "message": "weg" } })]] {
            assert!(play(&lines, "", Some("alt")).2.iter().any(|h| h["lost"] == true));
        }
    }

    #[test]
    fn says_why_it_failed() {
        let start = [hello(json!({})), json!({ "id": 2, "result": { "sessionId": "s1", "configOptions": [{ "id": "model", "category": "model" }] } })];
        let with = |m: Value| { let mut l = start.to_vec(); l.push(m); l };
        assert_eq!(play(&with(json!({ "id": 4, "error": { "code": -32000, "message": "auth" } })), "", None).2.last().unwrap()["login"], true);
        assert_eq!(play(&with(json!({ "id": 4, "error": { "code": 1, "message": "leer" } })), "", None).2.last().unwrap()["fail"], "leer");
        assert_eq!(play(&with(done("max_tokens")), "", None).2.last().unwrap()["stopped"], "max_tokens");
        // Bricht die Leitung ab, ist es nie «fertig»
        assert!(!play(&start, "", None).0);
        assert_eq!(play(&[json!({ "id": 1, "result": { "protocolVersion": 2 } })], "", None).2[0]["old"], true);
        // Das Modell muss gelten, sonst geht nichts hinaus
        let (_, said, heard) = play(&with(json!({ "id": 3, "error": { "code": 1, "message": "?" } })), "gibt/es-nicht", None);
        assert!(heard.last().unwrap()["noModel"].is_string() && !said.iter().any(|m| m["method"] == "session/prompt"));
    }

    #[test]
    fn only_ever_once() {
        let o = json!([{ "optionId": "always", "kind": "allow_always" }, { "optionId": "once", "kind": "allow_once" }, { "optionId": "no", "kind": "reject_once" }]);
        assert_eq!(outcome(&o, true)["outcome"]["optionId"], "once");
        assert_eq!(outcome(&o, false)["outcome"]["optionId"], "no");
        assert_eq!(outcome(&json!([{ "optionId": "always", "kind": "allow_always" }]), true)["outcome"]["outcome"], "cancelled");
    }

    #[test]
    fn opencode_always_asks() {
        let c = command("opencode", "opencode", &spec("opencode").unwrap());
        let env: HashMap<_, _> = c.get_envs().map(|(k, v)| (k.to_string_lossy().into_owned(), v.map(|v| v.to_string_lossy().into_owned()))).collect();
        assert_eq!(env["OPENCODE_DISABLE_PROJECT_CONFIG"].as_deref(), Some("true"));
        assert!(env["OPENCODE_PERMISSION"].is_none() && env["COPILOT_ALLOW_ALL"].is_none());
        let v: Value = serde_json::from_str(env["OPENCODE_CONFIG_CONTENT"].as_deref().unwrap()).unwrap();
        for p in [&v["permission"], &v["agent"]["build"]["permission"]] {
            assert!(["*", "edit", "bash", "external_directory", "webfetch"].iter().all(|k| p[k] == "ask") && p["task"] == "deny");
        }
        // Die letzte passende Regel gilt: «*» muss vorne stehen
        assert!(env["OPENCODE_CONFIG_CONTENT"].as_deref().unwrap().contains("\"permission\":{\"*\":\"ask\""));
    }
}
