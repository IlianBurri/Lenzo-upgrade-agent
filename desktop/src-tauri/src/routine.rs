// Routinen: im Lenzo-Browser einmal durchklicken, Lenzo zeichnet die Schritte auf, später spielt er sie ab
// (aus dem Browser-Reiter oder durch einen Agenten). Gespeichert im Datenordner der App (routinen.json), nicht im Projekt:
// eine Routine gehört zu einer Webseite, nicht zu einem Projekt.
//
// Schritte: {a:"open",url} {a:"click",target} {a:"type",target,text,secret?,submit?} {a:"select",target,value}
// `target` beschreibt das Element so, dass es auch nach einem Neuladen wiedergefunden wird (id, name, Beschriftung, Text).
// Passwort- und Kartenfelder werden nie aufgezeichnet (secret): beim Abspielen gibst du sie selbst ein.
use crate::browsectl::{self, emit, eval, settle, PAUSED};
use serde_json::{json, Map, Value};
use std::{
    fs,
    sync::{atomic::{AtomicBool, Ordering}, Mutex},
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter, Manager};

static RECORDING: AtomicBool = AtomicBool::new(false);
static STOP: AtomicBool = AtomicBool::new(false);
static STEPS: Mutex<Vec<Value>> = Mutex::new(Vec::new());

/// Läuft in der Seite: merkt sich Klicks, Eingaben und Auswahlen (auch über ein Neuladen derselben Seite hinweg)
const RECORDER: &str = r#"(() => { try {
  if (window.__lenzoRecOn) return JSON.stringify({ ok: true });
  window.__lenzoRecOn = true;
  let q = []; try { q = JSON.parse(sessionStorage.getItem('__lenzoRec') || '[]'); } catch (e) {}
  window.__lenzoRec = q;
  const save = () => { try { sessionStorage.setItem('__lenzoRec', JSON.stringify(window.__lenzoRec)); } catch (e) {} };
  const push = (ev) => { if (!window.__lenzoRecOn) return; window.__lenzoRec.push(ev); save(); };
  const norm = (s) => (s || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  const describe = (el) => {
    const tag = el.tagName.toLowerCase();
    const label = norm(el.getAttribute('aria-label') || (el.labels && el.labels[0] && el.labels[0].innerText) || el.getAttribute('placeholder') || el.getAttribute('title'));
    const field = tag === 'input' || tag === 'textarea' || tag === 'select';
    const text = field ? '' : norm(el.innerText || el.value);
    let css = '';
    if (el.id && !/\d{4,}|[:]/.test(el.id)) css = '#' + CSS.escape(el.id);
    else if (el.getAttribute('name')) css = tag + '[name="' + el.getAttribute('name').replace(/"/g, '') + '"]';
    return { tag, text, label, name: el.getAttribute('name') || '', type: (el.getAttribute('type') || '').toLowerCase(), css, href: el.getAttribute('href') || '' };
  };
  const secretOf = (el, t) => t.type === 'password' || /cc-|card|kreditkarte|cvc|cvv|iban|security.?code/i.test((el.getAttribute('autocomplete') || '') + ' ' + t.name + ' ' + (el.id || ''));
  const clickable = (el) => el && el.closest && el.closest('a,button,[role=button],[role=link],[role=tab],[role=menuitem],input[type=submit],input[type=button],input[type=checkbox],input[type=radio],summary,label');
  document.addEventListener('click', (e) => {
    const el = clickable(e.target);
    if (!el || ['input', 'textarea', 'select'].includes(el.tagName.toLowerCase()) && !['checkbox', 'radio', 'submit', 'button'].includes((el.getAttribute('type') || '').toLowerCase())) return;
    push({ a: 'click', target: describe(el) });
  }, true);
  const typed = (el, submit) => {
    const t = describe(el);
    if (['checkbox', 'radio', 'submit', 'button', 'file'].includes(t.type)) return;
    const secret = secretOf(el, t);
    if (!submit && el.__lenzoLast === el.value) return;
    el.__lenzoLast = el.value;
    push({ a: 'type', target: t, text: secret ? '' : el.value, ...(secret ? { secret: true } : {}), ...(submit ? { submit: true } : {}) });
  };
  document.addEventListener('change', (e) => {
    const el = e.target, tag = el.tagName && el.tagName.toLowerCase();
    if (tag === 'select') push({ a: 'select', target: describe(el), value: (el.options[el.selectedIndex] || {}).text || el.value });
    else if (tag === 'input' || tag === 'textarea') typed(el, false);
  }, true);
  document.addEventListener('keydown', (e) => {
    const el = e.target;
    if (e.key === 'Enter' && el.tagName === 'INPUT') typed(el, true);
  }, true);
  return JSON.stringify({ ok: true });
} catch (e) { return JSON.stringify({ error: String(e) }); } })()"#;

const DRAIN: &str = r#"(() => { const r = window.__lenzoRec || []; window.__lenzoRec = []; try { sessionStorage.removeItem('__lenzoRec'); } catch (e) {} return JSON.stringify({ events: r }); })()"#;
const OFF: &str = r#"(() => { window.__lenzoRecOn = false; window.__lenzoRec = []; try { sessionStorage.removeItem('__lenzoRec'); } catch (e) {} return JSON.stringify({}); })()"#;

fn push(app: &AppHandle, step: Value) {
    let mut s = STEPS.lock().unwrap();
    s.push(step.clone());
    let _ = app.emit("browser-record", json!({ "step": step, "count": s.len() }));
}

fn drain(app: &AppHandle) {
    if let Ok(v) = eval(app, DRAIN, Duration::from_secs(2)) {
        for ev in v["events"].as_array().cloned().unwrap_or_default() { push(app, ev); }
    }
}

/// Aus browser.rs: eine Seite ist fertig geladen. Beim Aufzeichnen: als Schritt merken und den Rekorder neu einsetzen.
pub fn page_loaded(app: &AppHandle, url: &str) {
    if !RECORDING.load(Ordering::Relaxed) || !url.starts_with("http") { return; }
    // Erst noch abholen, was vor dem Seitenwechsel passiert ist. Lädt die Seite direkt nach einer Eingabe neu,
    // hat diese Eingabe das Formular abgeschickt (Enter oder Knopf ohne eigenen Klick)
    {
        let mut steps = STEPS.lock().unwrap();
        if let Some(last) = steps.last_mut() { if last["a"] == "type" && last["submit"] != true { last["submit"] = json!(true); } }
    }
    let last_open = STEPS.lock().unwrap().iter().rev().find(|s| s["a"] == "open").map(|s| s["url"].as_str().unwrap_or("").to_string());
    if last_open.as_deref() != Some(url) { push(app, json!({ "a": "open", "url": url })); }
    let a = app.clone();
    std::thread::spawn(move || { std::thread::sleep(Duration::from_millis(250)); let _ = eval(&a, RECORDER, Duration::from_secs(3)); });
}

#[tauri::command]
pub async fn browser_record_start(app: AppHandle) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let url = browsectl::current_url(&app);
        if url.is_empty() { return Err("Öffne zuerst die Seite, auf der die Routine beginnt.".to_string()); }
        STEPS.lock().unwrap().clear();
        RECORDING.store(true, Ordering::Relaxed);
        push(&app, json!({ "a": "open", "url": url }));
        eval(&app, RECORDER, Duration::from_secs(3))?;
        emit(&app, "nimmt auf", "Klick dich durch, Lenzo merkt sich jeden Schritt.");
        // Regelmässig abholen, damit bei einem Seitenwechsel nichts verloren geht
        let a = app.clone();
        std::thread::spawn(move || while RECORDING.load(Ordering::Relaxed) { std::thread::sleep(Duration::from_millis(350)); drain(&a); });
        if let Some(w) = app.get_webview_window(browsectl::LABEL) { let _ = w.show(); let _ = w.set_focus(); }
        Ok(())
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn browser_record_stop(app: AppHandle) -> Result<Vec<Value>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        drain(&app);
        RECORDING.store(false, Ordering::Relaxed);
        let _ = eval(&app, OFF, Duration::from_secs(2));
        emit(&app, "Aufnahme fertig", "");
        Ok(std::mem::take(&mut *STEPS.lock().unwrap()))
    }).await.map_err(|e| e.to_string())?
}

// ---- Speichern ----
fn store(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join("routinen.json"))
}
pub fn load(app: &AppHandle) -> Vec<Value> {
    store(app).ok().and_then(|p| fs::read_to_string(p).ok()).and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}
#[tauri::command]
pub fn routines_list(app: AppHandle) -> Vec<Value> { load(&app) }
#[tauri::command]
pub fn routines_save(app: AppHandle, list: Vec<Value>) -> Result<(), String> {
    if list.len() > 200 || list.iter().any(|r| r["name"].as_str().map_or(true, |n| n.trim().is_empty()) || !r["steps"].is_array()) {
        return Err("Jede Routine braucht einen Namen und Schritte.".into());
    }
    let p = store(&app)?;
    fs::create_dir_all(p.parent().ok_or("Kein App-Ordner.")?).map_err(|e| e.to_string())?;
    fs::write(p, serde_json::to_string_pretty(&list).map_err(|e| e.to_string())?).map_err(|e| e.to_string())
}

// ---- Abspielen ----
/// {feld} durch den Wert ersetzen. Fehlt ein Wert, bricht die Routine mit einer klaren Meldung ab.
pub fn fill(text: &str, values: &Map<String, Value>) -> Result<String, String> {
    let mut out = String::new();
    let mut rest = text;
    while let Some(start) = rest.find('{') {
        let Some(len) = rest[start..].find('}') else { break };
        let key = &rest[start + 1..start + len];
        if key.is_empty() || key.len() > 40 || !key.chars().all(|c| c.is_alphanumeric() || c == '_' || c == '-' || c == ' ') {
            out.push_str(&rest[..start + 1]);
            rest = &rest[start + 1..];
            continue;
        }
        out.push_str(&rest[..start]);
        let v = values.get(key).or_else(|| values.get(&key.trim().to_lowercase())).ok_or_else(|| format!("Für das Feld «{key}» fehlt ein Wert."))?;
        out.push_str(&v.as_str().map(String::from).unwrap_or_else(|| v.to_string()));
        rest = &rest[start + len + 1..];
    }
    out.push_str(rest);
    Ok(out)
}

/// Element wiederfinden: id/name, Beschriftung, genauer Text, Link, dann enthaltener Text. `body` arbeitet mit `el`.
/// Sicherheit: die Skripte laufen nur im Browserfenster (ohne Zugriff auf die App). Aufgezeichnete Werte gehen
/// ausschliesslich als JSON-Literal hinein (serde_json), nie als Code.
fn with_target(target: &Value, body: &str) -> String {
    let t = serde_json::to_string(target).unwrap_or_else(|_| "{}".into());
    format!(r#"(() => {{ try {{
  const t = {t};
  const norm = (s) => (s || '').trim().replace(/\s+/g, ' ').toLowerCase();
  const vis = (el) => {{ const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }};
  const field = ['input', 'textarea', 'select'].includes(t.tag);
  const all = [...document.querySelectorAll(field ? 'input,textarea,select' : t.tag === 'a' ? 'a' : 'a,button,[role=button],[role=link],[role=tab],[role=menuitem],input[type=submit],input[type=button],input[type=checkbox],input[type=radio],summary,label')].filter(vis);
  const labelOf = (el) => norm(el.getAttribute('aria-label') || (el.labels && el.labels[0] && el.labels[0].innerText) || el.getAttribute('placeholder') || el.getAttribute('title'));
  let el = null;
  if (t.css) {{ try {{ el = document.querySelector(t.css); }} catch (e) {{}} if (el && !vis(el)) el = null; }}
  el = el || (t.name && all.find((x) => x.getAttribute('name') === t.name))
    || (t.label && all.find((x) => labelOf(x) === norm(t.label)))
    || (t.text && all.find((x) => norm(x.innerText || x.value) === norm(t.text)))
    || (t.href && all.find((x) => x.getAttribute('href') === t.href))
    || (t.text && all.find((x) => norm(x.innerText || x.value).includes(norm(t.text))));
  if (!el) return JSON.stringify({{ missing: true }});
  el.scrollIntoView({{ block: 'center' }});
  const o = el.style.outline; el.style.outline = '2px solid #0a84ff'; setTimeout(() => {{ el.style.outline = o; }}, 1200);
  {body}
}} catch (e) {{ return JSON.stringify({{ error: String(e) }}); }} }})()"#)
}

/// Bis zu 10 Sekunden warten, bis das Element da ist (Seiten laden oft nach)
fn on_target(app: &AppHandle, target: &Value, body: &str) -> Result<Value, String> {
    let start = Instant::now();
    let js = with_target(target, body);
    loop {
        let v = eval(app, &js, Duration::from_secs(4))?;
        if v["missing"] != true { return Ok(v); }
        if start.elapsed() > Duration::from_secs(10) {
            let what = [&target["label"], &target["text"], &target["name"]].iter().filter_map(|x| x.as_str()).find(|s| !s.is_empty()).unwrap_or("Element").to_string();
            return Err(format!("«{what}» ist auf der Seite nicht zu finden. Hat sich die Seite geändert?"));
        }
        std::thread::sleep(Duration::from_millis(400));
    }
}

fn wait_for_user(app: &AppHandle, what: &str) -> Result<(), String> {
    PAUSED.store(true, Ordering::Relaxed);
    emit(app, "wartet auf dich", what);
    if let Some(w) = app.get_webview_window(browsectl::LABEL) { let _ = w.show(); let _ = w.set_focus(); }
    let start = Instant::now();
    while PAUSED.load(Ordering::Relaxed) {
        if STOP.load(Ordering::Relaxed) { return Err("Routine gestoppt.".into()); }
        if start.elapsed() > Duration::from_secs(900) { return Err("Du hast die Eingabe nicht abgeschlossen. Routine abgebrochen.".into()); }
        std::thread::sleep(Duration::from_millis(300));
    }
    Ok(())
}

pub fn run(app: &AppHandle, name: &str, steps: &[Value], values: &Map<String, Value>) -> Result<String, String> {
    STOP.store(false, Ordering::Relaxed);
    let total = steps.len();
    for (i, s) in steps.iter().enumerate() {
        if STOP.load(Ordering::Relaxed) { return Err("Routine gestoppt.".into()); }
        if PAUSED.load(Ordering::Relaxed) { wait_for_user(app, "Du hast übernommen. Gib zurück, dann geht es weiter.")?; }
        let n = format!("{}/{total}", i + 1);
        let before = browsectl::current_url(app);
        match s["a"].as_str().unwrap_or("") {
            "open" => {
                let url = s["url"].as_str().unwrap_or("").to_string();
                // Hat ein Klick schon dorthin geführt, nicht nochmal laden
                if before.trim_end_matches('/') == url.trim_end_matches('/') { continue; }
                emit(app, &format!("Routine {n}: öffnet"), &url);
                crate::browser::browser_open(app.clone(), url)?;
                settle(app, Duration::from_secs(15), (!before.is_empty()).then_some(before.as_str()));
            }
            "click" => {
                let v = on_target(app, &s["target"], "const label = (el.innerText || el.value || el.getAttribute('aria-label') || '').trim().slice(0, 60); el.click(); return JSON.stringify({ label });")?;
                emit(app, &format!("Routine {n}: klickt"), v["label"].as_str().unwrap_or(""));
                settle(app, Duration::from_secs(10), Some(&before));
            }
            "type" => {
                let label = [&s["target"]["label"], &s["target"]["name"]].iter().filter_map(|x| x.as_str()).find(|x| !x.is_empty()).unwrap_or("Feld").to_string();
                if s["secret"] == true {
                    on_target(app, &s["target"], "el.focus(); return JSON.stringify({});")?;
                    wait_for_user(app, &format!("Bitte gib «{label}» selbst ein und klick dann auf «Zurückgeben»."))?;
                    continue;
                }
                let text = fill(s["text"].as_str().unwrap_or(""), values)?;
                let submit = s["submit"] == true;
                let body = format!(r#"const v = {};
  el.focus();
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v);
  el.dispatchEvent(new Event('input', {{ bubbles: true }})); el.dispatchEvent(new Event('change', {{ bubbles: true }}));
  if ({submit}) {{ if (el.form) {{ el.form.requestSubmit ? el.form.requestSubmit() : el.form.submit(); }} else ['keydown', 'keyup'].forEach((k) => el.dispatchEvent(new KeyboardEvent(k, {{ key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }}))); }}
  return JSON.stringify({{}});"#, serde_json::to_string(&text).unwrap_or_default());
                on_target(app, &s["target"], &body)?;
                emit(app, &format!("Routine {n}: tippt"), &label);
                if submit { settle(app, Duration::from_secs(10), Some(&before)); }
            }
            "select" => {
                let value = fill(s["value"].as_str().unwrap_or(""), values)?;
                let body = format!(r#"const v = {};
  const opt = [...el.options].find((o) => o.text.trim() === v || o.value === v) || [...el.options].find((o) => o.text.toLowerCase().includes(v.toLowerCase()));
  if (!opt) return JSON.stringify({{ error: 'Die Auswahl «' + v + '» gibt es nicht mehr.' }});
  el.value = opt.value; el.dispatchEvent(new Event('change', {{ bubbles: true }}));
  return JSON.stringify({{}});"#, serde_json::to_string(&value).unwrap_or_default());
                on_target(app, &s["target"], &body)?;
                emit(app, &format!("Routine {n}: wählt"), &value);
            }
            other => return Err(format!("Unbekannter Schritt «{other}».")),
        }
    }
    emit(app, "Routine fertig", name);
    let url = browsectl::current_url(app);
    Ok(format!("Routine «{name}» fertig ({total} Schritte). Jetzt offen: {url}"))
}

#[tauri::command]
pub async fn browser_routine_run(app: AppHandle, name: String, steps: Vec<Value>, values: Map<String, Value>) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || run(&app, &name, &steps, &values)).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn browser_routine_stop() { STOP.store(true, Ordering::Relaxed); PAUSED.store(false, Ordering::Relaxed); }

/// Für Agenten (browsectl::act «routine»): Routine nach Namen
pub fn run_named(app: &AppHandle, args: &Value) -> Result<String, String> {
    let name = args["name"].as_str().unwrap_or("").trim().to_string();
    let list = load(app);
    let r = list.iter().find(|r| r["name"].as_str().map(|n| n.trim().eq_ignore_ascii_case(&name)).unwrap_or(false))
        .ok_or_else(|| format!("Keine Routine «{name}». Vorhanden: {}", list.iter().filter_map(|r| r["name"].as_str()).collect::<Vec<_>>().join(", ")))?;
    let values = args["values"].as_object().cloned().unwrap_or_default();
    run(app, &name, r["steps"].as_array().map(|v| v.as_slice()).unwrap_or(&[]), &values)
}

/// Liste für Agenten: Name, Beschreibung und Felder
pub fn describe_all(app: &AppHandle) -> String {
    let list = load(app);
    if list.is_empty() { return "Noch keine Routinen. Der Nutzer zeichnet sie im Browser-Reiter auf.".into(); }
    list.iter().map(|r| {
        let fields = r["fields"].as_array().map(|f| f.iter().filter_map(Value::as_str).collect::<Vec<_>>().join(", ")).unwrap_or_default();
        format!("- {}{}{}", r["name"].as_str().unwrap_or(""), r["note"].as_str().filter(|s| !s.is_empty()).map(|s| format!(": {s}")).unwrap_or_default(), if fields.is_empty() { String::new() } else { format!(" (Felder: {fields})") })
    }).collect::<Vec<_>>().join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fills_fields() {
        let mut v = Map::new();
        v.insert("monat".into(), json!("November"));
        v.insert("jahr".into(), json!(2026));
        assert_eq!(fill("Bericht {monat} {jahr}", &v).unwrap(), "Bericht November 2026");
        assert_eq!(fill("ohne Felder", &v).unwrap(), "ohne Felder");
        assert_eq!(fill("Code {a+b} bleibt", &v).unwrap(), "Code {a+b} bleibt");
        assert!(fill("{fehlt}", &v).unwrap_err().contains("fehlt"));
    }

    #[test]
    fn target_script_is_safe() {
        let js = with_target(&json!({ "tag": "button", "text": "Los'); alert(1); ('" }), "return '';");
        assert!(js.contains(r#""text":"Los'); alert(1); ('""#), "Werte gehen als JSON hinein, nicht als Code");
    }
}
