// Agenten steuern den eingebauten Browser (browser.rs): Seite öffnen, lesen (Elemente mit Nummern), klicken, tippen,
// scrollen, zurück. Du siehst jeden Schritt im Fenster (kurz markiert) und in der Live-Leiste neben dem Chat.
// «Übernehmen» pausiert die Agenten, bis du zurückgibst. Passwort- und Kartenfelder füllt nie ein Agent.
//
// Zwei Wege hinein:
// 1. API-Agenten (apiAgent.ts) rufen den Befehl `browser_agent` auf.
// 2. Claude Code startet «lenzo-desktop --mcp browser». Dieser Prozess hat kein Fenster und schickt die Aufrufe über
//    eine lokale Brücke (nur 127.0.0.1, mit Einmal-Schlüssel pro App-Start) an die laufende App.
use serde_json::{json, Value};
use std::{
    io::{BufRead, BufReader, Read, Write},
    net::{TcpListener, TcpStream},
    sync::{atomic::{AtomicBool, Ordering}, mpsc, OnceLock},
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter, Manager};

pub(crate) const LABEL: &str = "browser";
pub(crate) static PAUSED: AtomicBool = AtomicBool::new(false);
static BRIDGE: OnceLock<(u16, String)> = OnceLock::new();

/// Adresse und Schlüssel der Brücke, für die MCP-Konfiguration einer Claude-Sitzung
pub fn bridge() -> Option<(u16, String)> { BRIDGE.get().cloned() }

/// JavaScript im Browserfenster ausführen. Die Skripte geben immer einen JSON-Text zurück.
pub(crate) fn eval(app: &AppHandle, js: &str, wait: Duration) -> Result<Value, String> { eval_in(app, LABEL, js, wait) }

/// Dasselbe in einem bestimmten Fenster: `label` ist der Browser oder das Testfenster (tester.rs)
pub(crate) fn eval_in(app: &AppHandle, label: &str, js: &str, wait: Duration) -> Result<Value, String> {
    let w = app.get_webview_window(label).ok_or("Der Browser ist nicht offen. Öffne zuerst eine Seite (browser_open).")?;
    let (tx, rx) = mpsc::channel::<String>();
    w.eval_with_callback(js, move |r| { let _ = tx.send(r); }).map_err(|e| e.to_string())?;
    let raw = rx.recv_timeout(wait).map_err(|_| "Die Seite antwortet nicht (lädt sie noch?).".to_string())?;
    // Ergebnis ist der JSON-Wert des Ausdrucks, also ein Text, der selbst wieder JSON ist
    let outer: Value = serde_json::from_str(&raw).unwrap_or(Value::String(raw));
    let v = match outer { Value::String(s) => serde_json::from_str(&s).unwrap_or(Value::String(s)), v => v };
    if let Some(e) = v["error"].as_str() { return Err(e.to_string()); }
    Ok(v)
}

fn state(app: &AppHandle, label: &str) -> Option<(String, String)> {
    eval_in(app, label, r#"JSON.stringify({ s: document.readyState, u: location.href })"#, Duration::from_secs(2)).ok()
        .map(|v| (v["s"].as_str().unwrap_or("").to_string(), v["u"].as_str().unwrap_or("").to_string()))
}

pub(crate) fn current_url(app: &AppHandle) -> String { current_url_in(app, LABEL) }
pub(crate) fn current_url_in(app: &AppHandle, label: &str) -> String { state(app, label).map(|s| s.1).unwrap_or_default() }

/// Warten, bis die Seite geladen ist (höchstens `max`). Mit `from`: erst kurz warten, ob ein Seitenwechsel beginnt,
/// sonst liest man nach einem Klick noch die alte Seite.
pub(crate) fn settle(app: &AppHandle, max: Duration, from: Option<&str>) { settle_in(app, LABEL, max, from) }
pub(crate) fn settle_in(app: &AppHandle, label: &str, max: Duration, from: Option<&str>) {
    let start = Instant::now();
    if let Some(prev) = from {
        while start.elapsed() < Duration::from_millis(1500) {
            std::thread::sleep(Duration::from_millis(100));
            match state(app, label) { Some((s, u)) if s == "complete" && u == prev => continue, _ => break }
        }
    } else {
        std::thread::sleep(Duration::from_millis(400));
    }
    while start.elapsed() < max {
        if matches!(state(app, label), Some((s, _)) if s == "complete") { std::thread::sleep(Duration::from_millis(200)); return; }
        std::thread::sleep(Duration::from_millis(300));
    }
}

/// Nummeriert sichtbare Bedienelemente (data-lenzo-ref) und gibt Titel, Adresse, Text und Elemente zurück
const SNAPSHOT: &str = r#"(() => { try {
  const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const sel = 'a[href],button,input:not([type=hidden]),textarea,select,summary,[role=button],[role=link],[role=checkbox],[role=tab],[role=menuitem],[role=option],[contenteditable=""],[contenteditable=true]';
  document.querySelectorAll('[data-lenzo-ref]').forEach((e) => e.removeAttribute('data-lenzo-ref'));
  const items = []; let n = 0;
  for (const el of document.querySelectorAll(sel)) {
    if (n >= 150) break;
    if (!vis(el)) continue;
    n++; el.setAttribute('data-lenzo-ref', String(n));
    const tag = el.tagName.toLowerCase(); const type = (el.getAttribute('type') || '').toLowerCase();
    const box = type === 'checkbox' || type === 'radio';
    const label = (el.getAttribute('aria-label') || (box && el.labels && el.labels[0] ? el.labels[0].innerText : '') || el.innerText || (type !== 'password' ? el.value : '') || el.getAttribute('placeholder') || el.getAttribute('title') || el.getAttribute('name') || el.getAttribute('href') || '').trim().replace(/\s+/g, ' ').slice(0, 80);
    const kind = tag === 'a' ? 'Link' : tag === 'input' ? (['submit', 'button', 'checkbox', 'radio'].includes(type) ? type : 'Feld ' + (type || 'text')) : tag === 'textarea' ? 'Textfeld' : tag === 'select' ? 'Auswahl' : 'Knopf';
    const value = (tag === 'input' || tag === 'textarea') && type !== 'password' && !box && el.value ? ' = «' + String(el.value).slice(0, 40) + '»' : '';
    const on = el.checked === true || el.getAttribute('aria-checked') === 'true' ? ' (angekreuzt)' : '';
    const off = el.disabled || el.getAttribute('aria-disabled') === 'true' ? ' (gesperrt)' : '';
    items.push('[' + n + '] ' + kind + ' «' + label + '»' + value + on + off);
  }
  const text = (document.body ? document.body.innerText : '').replace(/\n{3,}/g, '\n\n').slice(0, 12000);
  return JSON.stringify({ title: document.title, url: location.href, text, items });
} catch (e) { return JSON.stringify({ error: String(e) }); } })()"#;

/// Gemeinsamer Anfang: Element finden, ins Bild holen und kurz markieren (neutraler Rahmen, kein Leuchten)
fn with_el(r: u64, body: &str) -> String {
    format!(r#"(() => {{ try {{
  const el = document.querySelector('[data-lenzo-ref="{r}"]');
  if (!el) return JSON.stringify({{ error: 'Element {r} gibt es nicht mehr. Lies die Seite neu (browser_read).' }});
  el.scrollIntoView({{ block: 'center', inline: 'nearest' }});
  const o = el.style.outline, oo = el.style.outlineOffset;
  el.style.outline = '2px solid #0a84ff'; el.style.outlineOffset = '2px';
  setTimeout(() => {{ el.style.outline = o; el.style.outlineOffset = oo; }}, 1400);
  const tag = el.tagName.toLowerCase(); const type = (el.getAttribute('type') || '').toLowerCase();
  const ac = (el.getAttribute('autocomplete') || '') + ' ' + (el.getAttribute('name') || '') + ' ' + (el.id || '');
  const secret = type === 'password' || /cc-|card|kreditkarte|cvc|cvv|iban|security.?code/i.test(ac);
  const label = (el.getAttribute('aria-label') || el.innerText || (type !== 'password' ? el.value : '') || el.getAttribute('placeholder') || el.getAttribute('title') || el.getAttribute('name') || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  {body}
}} catch (e) {{ return JSON.stringify({{ error: String(e) }}); }} }})()"#)
}

fn reference(args: &Value) -> Result<u64, String> {
    args["ref"].as_u64().or_else(|| args["ref"].as_str().and_then(|s| s.trim_matches(['[', ']']).parse().ok()))
        .ok_or("Nummer des Elements fehlt (ref aus browser_read).".into())
}

fn page_summary(v: &Value, with_text: bool) -> String {
    let items: Vec<&str> = v["items"].as_array().map(|a| a.iter().filter_map(Value::as_str).collect()).unwrap_or_default();
    let mut out = format!("{}\n{}\n", v["title"].as_str().unwrap_or(""), v["url"].as_str().unwrap_or(""));
    if with_text { out.push_str(&format!("\n{}\n", v["text"].as_str().unwrap_or(""))); }
    out.push_str(&format!("\nBedienelemente (Nummer für browser_click / browser_type):\n{}", items.join("\n")));
    out
}

pub(crate) fn emit(app: &AppHandle, action: &str, detail: &str) {
    let _ = app.emit("browser-agent", json!({ "action": action, "detail": detail, "paused": PAUSED.load(Ordering::Relaxed) }));
}

/// Lesen, klicken, tippen, scrollen, zurück: gleich für den Browser und das Testfenster. `say` meldet, was gerade passiert.
pub(crate) fn page_action(app: &AppHandle, label: &str, action: &str, args: &Value, say: &dyn Fn(&str, &str)) -> Result<String, String> {
    let short = Duration::from_secs(5);
    match action {
        "read" => { say("liest", ""); Ok(page_summary(&eval_in(app, label, SNAPSHOT, short)?, true)) }
        "click" => {
            let r = reference(args)?;
            let before = current_url_in(app, label);
            let v = eval_in(app, label, &with_el(r, "el.click(); return JSON.stringify({ label });"), short)?;
            say("klickt", v["label"].as_str().unwrap_or(""));
            settle_in(app, label, Duration::from_secs(10), Some(&before));
            Ok(format!("Geklickt: «{}».\n\n{}", v["label"].as_str().unwrap_or(""), page_summary(&eval_in(app, label, SNAPSHOT, short)?, false)))
        }
        "type" => {
            let r = reference(args)?;
            let text = serde_json::to_string(args["text"].as_str().unwrap_or("")).unwrap_or_default();
            let submit = args["submit"].as_bool().unwrap_or(false);
            let body = format!(r#"if (secret) return JSON.stringify({{ error: 'Passwörter und Zahlungsdaten gibt der Nutzer selbst ein. Bitte ihn darum (er kann den Browser übernehmen).' }});
  if (!['input', 'textarea', 'select'].includes(tag) && !el.isContentEditable) return JSON.stringify({{ error: 'Das ist kein Eingabefeld (' + tag + ' «' + label + '»). Nimm die Nummer eines Felds aus browser_read.' }});
  const t = {text};
  el.focus();
  if (tag === 'select') {{
    const opt = [...el.options].find((o) => o.value === t || o.text.trim().toLowerCase().includes(t.toLowerCase()));
    if (!opt) return JSON.stringify({{ error: 'Diese Auswahl gibt es nicht: ' + [...el.options].map((o) => o.text.trim()).join(', ') }});
    el.value = opt.value;
  }} else if (el.isContentEditable) {{ document.execCommand('selectAll', false); document.execCommand('insertText', false, t); }}
  else {{
    const proto = tag === 'textarea' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, t);
  }}
  el.dispatchEvent(new Event('input', {{ bubbles: true }})); el.dispatchEvent(new Event('change', {{ bubbles: true }}));
  if ({submit}) {{
    if (el.form) {{ el.form.requestSubmit ? el.form.requestSubmit() : el.form.submit(); }}
    else ['keydown', 'keypress', 'keyup'].forEach((k) => el.dispatchEvent(new KeyboardEvent(k, {{ key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }})));
  }}
  return JSON.stringify({{ label }});"#);
            let before = current_url_in(app, label);
            let v = eval_in(app, label, &with_el(r, &body), short)?;
            say(if submit { "tippt und sendet" } else { "tippt" }, v["label"].as_str().unwrap_or(""));
            if submit { settle_in(app, label, Duration::from_secs(10), Some(&before)); }
            Ok(format!("Eingetragen in «{}»{}.\n\n{}", v["label"].as_str().unwrap_or(""), if submit { " und abgeschickt" } else { "" }, page_summary(&eval_in(app, label, SNAPSHOT, short)?, submit)))
        }
        "scroll" => {
            let down = args["direction"].as_str() != Some("up");
            say("scrollt", if down { "nach unten" } else { "nach oben" });
            eval_in(app, label, &format!("(() => {{ window.scrollBy({{ top: {} * window.innerHeight * 0.8, behavior: 'smooth' }}); return JSON.stringify({{}}); }})()", if down { 1 } else { -1 }), short)?;
            std::thread::sleep(Duration::from_millis(500));
            Ok(page_summary(&eval_in(app, label, SNAPSHOT, short)?, true))
        }
        "back" => {
            say("zurück", "");
            let before = current_url_in(app, label);
            app.get_webview_window(label).ok_or("Der Browser ist nicht offen.")?.eval("history.back()").map_err(|e| e.to_string())?;
            settle_in(app, label, Duration::from_secs(10), Some(&before));
            Ok(page_summary(&eval_in(app, label, SNAPSHOT, short)?, true))
        }
        _ => Err(format!("Unbekannte Browser-Aktion: {action}")),
    }
}

/// Eine Aktion eines Agenten. Während du übernommen hast, wartet sie (höchstens 15 Minuten).
pub fn act(app: &AppHandle, action: &str, args: &Value) -> Result<String, String> {
    if action != "describe" && action != "resume" && PAUSED.load(Ordering::Relaxed) {
        emit(app, "wartet", "Du hast übernommen. Der Agent wartet, bis du zurückgibst.");
        let start = Instant::now();
        while PAUSED.load(Ordering::Relaxed) {
            if start.elapsed() > Duration::from_secs(900) { return Err("Der Nutzer hat den Browser übernommen und noch nicht zurückgegeben. Frag nach, wie es weitergeht.".into()); }
            std::thread::sleep(Duration::from_millis(400));
        }
    }
    let short = Duration::from_secs(5);
    match action {
        "open" => {
            let url = args["url"].as_str().unwrap_or("").trim().to_string();
            emit(app, "öffnet", &url);
            let before = current_url(app);
            crate::browser::browser_open(app.clone(), url)?;
            settle(app, Duration::from_secs(15), (!before.is_empty()).then_some(before.as_str()));
            Ok(page_summary(&eval(app, SNAPSHOT, short)?, true))
        }
        "describe" => {
            let r = reference(args)?;
            let v = eval(app, &with_el(r, "return JSON.stringify({ label, kind: tag + (type ? ':' + type : ''), submits: type === 'submit' || (tag === 'button' && !!el.form && type !== 'button'), password: !!(el.form && el.form.querySelector('input[type=password]')), secret });"), short)?;
            Ok(v.to_string())
        }
        "read" | "click" | "type" | "scroll" | "back" => page_action(app, LABEL, action, args, &|a, d| emit(app, a, d)),
        "routines" => Ok(crate::routine::describe_all(app)),
        // Nur in Entwickler-Builds: Aufnahme von aussen steuern (Tests über die Brücke)
        #[cfg(debug_assertions)]
        "resume" => { PAUSED.store(false, Ordering::Relaxed); Ok("zurückgegeben".into()) }
        #[cfg(debug_assertions)]
        "record_start" => tauri::async_runtime::block_on(crate::routine::browser_record_start(app.clone())).map(|_| "Aufnahme läuft".into()),
        #[cfg(debug_assertions)]
        "record_stop" => tauri::async_runtime::block_on(crate::routine::browser_record_stop(app.clone())).map(|s| serde_json::to_string(&s).unwrap_or_default()),
        "routine" => crate::routine::run_named(app, args),
        _ => Err(format!("Unbekannte Browser-Aktion: {action}")),
    }
}

/// Für API-Agenten und für die Prüfung vor einer Freigabe (describe)
#[tauri::command]
pub async fn browser_agent(app: AppHandle, action: String, args: Value) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || act(&app, &action, &args)).await.map_err(|e| e.to_string())?
}

/// Übernehmen (true) oder zurückgeben (false)
#[tauri::command]
pub fn browser_pause(app: AppHandle, paused: bool) {
    PAUSED.store(paused, Ordering::Relaxed);
    emit(&app, if paused { "übernommen" } else { "zurückgegeben" }, "");
    if paused { if let Some(w) = app.get_webview_window(LABEL) { let _ = w.show(); let _ = w.set_focus(); } }
}

#[tauri::command]
pub fn browser_paused() -> bool { PAUSED.load(Ordering::Relaxed) }

// ---- Brücke für Claude Code ----

/// Startet die lokale Brücke (einmal beim App-Start)
pub fn start_bridge(app: AppHandle) {
    let Ok(listener) = TcpListener::bind("127.0.0.1:0") else { return };
    let Ok(port) = listener.local_addr().map(|a| a.port()) else { return };
    let Ok(mut token) = crate::oauth::random(24) else { return };
    // Nur in Entwickler-Builds: fester Schlüssel und Port für Tests von aussen (LENZO_BRIDGE_TOKEN)
    #[cfg(debug_assertions)]
    if let Ok(t) = std::env::var("LENZO_BRIDGE_TOKEN") { if t.len() >= 16 { token = t; eprintln!("lenzo-browser-bridge {port}"); } }
    let _ = BRIDGE.set((port, token.clone()));
    std::thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let (app, token) = (app.clone(), token.clone());
            std::thread::spawn(move || { let _ = serve(stream, &app, &token); });
        }
    });
}

fn serve(mut stream: TcpStream, app: &AppHandle, token: &str) -> std::io::Result<()> {
    stream.set_read_timeout(Some(Duration::from_secs(10)))?;
    let mut reader = BufReader::new(stream.try_clone()?);
    let (mut len, mut given) = (0usize, String::new());
    let mut line = String::new();
    reader.read_line(&mut line)?;
    let post = line.starts_with("POST / ");
    loop {
        line.clear();
        if reader.read_line(&mut line)? == 0 || line == "\r\n" { break; }
        let (k, v) = line.split_once(':').unwrap_or(("", ""));
        match k.trim().to_ascii_lowercase().as_str() {
            "content-length" => len = v.trim().parse().unwrap_or(0),
            "x-lenzo-token" => given = v.trim().to_string(),
            _ => {}
        }
    }
    // Der Prüfer (tester.rs) hat einen eigenen Schlüssel, der nur für seinen Lauf und nur für das Testfenster gilt
    let ok = given == token;
    let reply = if !post || len > 100_000 || !(ok || crate::tester::knows(app, &given)) { json!({ "error": "Nicht erlaubt." }) } else {
        let mut body = vec![0; len];
        reader.read_exact(&mut body)?;
        let req: Value = serde_json::from_slice(&body).unwrap_or_default();
        let action = req["action"].as_str().unwrap_or("");
        if !ok { crate::tester::call(app, &given, action, &req["args"]) } else { match act(app, action, &req["args"]) { Ok(t) => json!({ "text": t }), Err(e) => json!({ "error": e }) } }
    };
    let body = reply.to_string();
    write!(stream, "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len())
}

// ---- MCP-Server «lenzo-browser» (eigener Prozess, von Claude Code gestartet) ----

pub fn tools() -> Vec<Value> {
    let r = json!({ "type": "integer", "description": "Nummer des Elements aus browser_read" });
    vec![
        json!({ "name": "browser_open", "description": "Eine Webseite im Lenzo-Browser öffnen. Der Nutzer sieht zu. Gibt Text und nummerierte Bedienelemente zurück.", "inputSchema": { "type": "object", "properties": { "url": { "type": "string" } }, "required": ["url"] } }),
        json!({ "name": "browser_read", "description": "Die aktuelle Seite neu lesen: Text und nummerierte Bedienelemente.", "inputSchema": { "type": "object", "properties": {} } }),
        json!({ "name": "browser_click", "description": "Auf ein Element klicken (Nummer aus browser_read).", "inputSchema": { "type": "object", "properties": { "ref": r }, "required": ["ref"] } }),
        json!({ "name": "browser_type", "description": "Text in ein Feld schreiben, optional abschicken. Passwörter und Zahlungsdaten gibt nur der Nutzer ein.", "inputSchema": { "type": "object", "properties": { "ref": r, "text": { "type": "string" }, "submit": { "type": "boolean", "description": "Danach abschicken (Enter)" } }, "required": ["ref", "text"] } }),
        json!({ "name": "browser_scroll", "description": "Die Seite nach unten oder oben scrollen.", "inputSchema": { "type": "object", "properties": { "direction": { "type": "string", "enum": ["down", "up"] } } } }),
        json!({ "name": "browser_back", "description": "Eine Seite zurück.", "inputSchema": { "type": "object", "properties": {} } }),
        json!({ "name": "browser_routines", "description": "Gespeicherte Routinen des Nutzers auflisten (im Browser aufgezeichnete Abläufe) mit ihren Feldern.", "inputSchema": { "type": "object", "properties": {} } }),
        json!({ "name": "browser_routine", "description": "Eine gespeicherte Routine im Lenzo-Browser abspielen. Werte für die Felder in «values». Passwörter gibt der Nutzer selbst ein.", "inputSchema": { "type": "object", "properties": { "name": { "type": "string" }, "values": { "type": "object", "additionalProperties": { "type": "string" } } }, "required": ["name"] } }),
    ]
}

/// Aufruf über die Brücke an die laufende App
fn forward(name: &str, args: &Value) -> Result<Value, String> {
    let port = std::env::var("LENZO_BROWSER_PORT").map_err(|_| "Lenzo läuft nicht (Brücke fehlt).".to_string())?;
    let token = std::env::var("LENZO_BROWSER_TOKEN").unwrap_or_default();
    // Werkzeuge des Prüfers (app_…, test_…) gehen unverändert weiter
    let action = name.strip_prefix("browser_").or((name.starts_with("app_") || name.starts_with("test_")).then_some(name)).ok_or("Unbekanntes Werkzeug.")?;
    let client = reqwest::blocking::Client::builder().timeout(Duration::from_secs(960)).build().map_err(|e| e.to_string())?;
    let v: Value = client.post(format!("http://127.0.0.1:{port}/")).header("x-lenzo-token", token)
        .json(&json!({ "action": action, "args": args })).send().and_then(|r| r.json())
        .map_err(|_| "Lenzo ist nicht erreichbar. Läuft die App noch?".to_string())?;
    match v["error"].as_str() { Some(e) => Err(e.into()), None => Ok(v) }
}

pub fn handle(msg: &Value, tools: fn() -> Vec<Value>) -> Option<Value> {
    let id = msg.get("id")?.clone();
    let result = match msg["method"].as_str().unwrap_or("") {
        "initialize" => json!({
            "protocolVersion": msg["params"]["protocolVersion"].as_str().unwrap_or("2025-06-18"),
            "capabilities": { "tools": {} },
            "serverInfo": { "name": "lenzo-browser", "version": env!("CARGO_PKG_VERSION") },
        }),
        "ping" => json!({}),
        "tools/list" => json!({ "tools": tools() }),
        "tools/call" => match forward(msg["params"]["name"].as_str().unwrap_or(""), &msg["params"]["arguments"]) {
            Ok(v) => {
                let mut content = vec![json!({ "type": "text", "text": v["text"].as_str().unwrap_or("") })];
                if let Some(i) = v["image"].as_str() { content.push(json!({ "type": "image", "data": i, "mimeType": "image/png" })); }
                json!({ "content": content })
            }
            Err(e) => json!({ "content": [{ "type": "text", "text": e }], "isError": true }),
        },
        m => return Some(json!({ "jsonrpc": "2.0", "id": id, "error": { "code": -32601, "message": format!("Unbekannt: {m}") } })),
    };
    Some(json!({ "jsonrpc": "2.0", "id": id, "result": result }))
}

pub fn run_stdio(tools: fn() -> Vec<Value>) {
    let mut out = std::io::stdout();
    for line in std::io::stdin().lock().lines().map_while(Result::ok) {
        let Ok(msg) = serde_json::from_str::<Value>(&line) else { continue };
        if let Some(reply) = handle(&msg, tools) { let _ = writeln!(out, "{reply}"); let _ = out.flush(); }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mcp_lists_tools_and_refs() {
        let r = handle(&json!({ "jsonrpc": "2.0", "id": 1, "method": "tools/list" }), tools).unwrap();
        assert_eq!(r["result"]["tools"].as_array().unwrap().len(), 8);
        assert!(handle(&json!({ "jsonrpc": "2.0", "method": "notifications/initialized" }), tools).is_none());
        assert_eq!(reference(&json!({ "ref": "[12]" })).unwrap(), 12);
        assert_eq!(reference(&json!({ "ref": 3 })).unwrap(), 3);
        assert!(reference(&json!({})).is_err());
        let s = page_summary(&json!({ "title": "T", "url": "https://x", "text": "Hallo", "items": ["[1] Knopf «Los»"] }), false);
        assert!(s.contains("[1] Knopf «Los»") && !s.contains("Hallo"));
    }

    #[test]
    fn bridge_refuses_wrong_token() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        std::thread::spawn(move || {
            let (s, _) = listener.accept().unwrap();
            // Ohne App: falscher Schlüssel darf act() gar nicht erreichen
            let mut reader = BufReader::new(s.try_clone().unwrap());
            let mut l = String::new();
            let mut ok = false;
            while reader.read_line(&mut l).unwrap() > 0 && l != "\r\n" { if l.to_ascii_lowercase().starts_with("x-lenzo-token: richtig") { ok = true; } l.clear(); }
            let body = if ok { "{}" } else { r#"{"error":"Nicht erlaubt."}"# };
            let mut s = s;
            write!(s, "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len()).unwrap();
        });
        std::env::set_var("LENZO_BROWSER_PORT", port.to_string());
        std::env::set_var("LENZO_BROWSER_TOKEN", "falsch");
        assert_eq!(forward("browser_read", &json!({})), Err("Nicht erlaubt.".into()));
    }
}
