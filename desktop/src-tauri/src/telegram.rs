// Lenzo vom Handy über einen eigenen Telegram-Bot. Läuft über deinen Rechner, ohne Server: Lenzo fragt Telegram
// regelmässig nach neuen Nachrichten (Long Polling), solange die App offen ist.
// Sicherheit: Der Bot-Schlüssel liegt im Schlüsselbund. Angenommen wird nur, was aus dem einen gekoppelten Chat kommt
// (Koppeln mit einem Einmal-Code, 10 Minuten gültig). Alles andere wird ignoriert.
// Hinaus geht alles über eine Warteschlange (outbox.rs): ohne Netz wartet es und kommt danach an.
use crate::{keys, outbox::{Kind, Out, Rows, Store}, pairing::Pairing};
use serde::Serialize;
use serde_json::{json, Value};
use std::{
    fs,
    path::PathBuf,
    sync::{atomic::{AtomicBool, AtomicU64, Ordering}, Arc, Condvar, Mutex},
    thread,
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Emitter, Manager, State};

const TOKEN_KEY: &str = "telegram";
const CHAT_KEY: &str = "telegram-chat";

#[derive(Default)]
pub struct Bot {
    running: Arc<AtomicBool>,
    /// Zählt hoch, damit ein alter Abfrage-Faden nach einem Neustart aufhört
    generation: Arc<AtomicU64>,
    pairing: Pairing,
    post: Arc<Post>,
}

#[derive(Default)]
struct Post { store: Mutex<Option<Store>>, wake: Condvar, sender: AtomicBool }

fn api_url(token: &str, method: &str) -> String {
    // Nur für Tests an der App: ein nachgemachtes Telegram auf diesem Rechner. In der fertigen App gibt es das nicht.
    #[cfg(debug_assertions)]
    if let Ok(base) = std::env::var("LENZO_TEST_TELEGRAM") { return format!("{base}/bot{token}/{method}"); }
    format!("https://api.telegram.org/bot{token}/{method}")
}

fn call(token: &str, method: &str, body: Value, timeout: u64) -> Result<Value, String> { post(&api_url(token, method), body, timeout) }

/// Fehler ohne Adresse melden: in ihr steckt der Bot-Schlüssel
fn post(url: &str, body: Value, timeout: u64) -> Result<Value, String> {
    let v: Value = reqwest::blocking::Client::builder().timeout(Duration::from_secs(timeout)).build().map_err(|e| e.to_string())?
        .post(url).json(&body).send().map_err(|e| format!("Telegram nicht erreichbar: {}", e.without_url()))?
        .json().map_err(|e| e.without_url().to_string())?;
    if v["ok"].as_bool() == Some(true) { Ok(v["result"].clone()) } else {
        Err(format!("Telegram: {}", v["description"].as_str().unwrap_or("unbekannter Fehler")))
    }
}

/// Bot-Schlüssel sieht aus wie 123456789:AA… (Ziffern, Doppelpunkt, Buchstaben)
pub fn token_ok(t: &str) -> bool {
    let Some((id, rest)) = t.split_once(':') else { return false };
    !id.is_empty() && id.chars().all(|c| c.is_ascii_digit()) && rest.len() >= 20 && rest.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
}

fn token() -> Option<String> {
    #[cfg(debug_assertions)]
    if std::env::var("LENZO_TEST_TELEGRAM").is_ok() { return Some("1:TEST".into()); }
    keys::get(TOKEN_KEY).ok().flatten()
}
fn chat_id() -> Option<i64> {
    #[cfg(debug_assertions)]
    if std::env::var("LENZO_TEST_TELEGRAM").is_ok() { return Some(42); }
    keys::get(CHAT_KEY).ok().flatten()?.parse().ok()
}
fn now() -> u64 { SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs()) }

// ---- Hinaus ----

fn store_path(app: &AppHandle) -> Option<PathBuf> { Some(app.path().app_data_dir().ok()?.join("telegram.json")) }

/// Warteschlange ändern oder lesen und danach speichern. None ohne gekoppelten Chat.
fn with_store<T>(app: &AppHandle, f: impl FnOnce(&mut Store) -> T) -> Option<T> {
    let (chat, path) = (chat_id()?, store_path(app)?);
    let post = app.state::<Bot>().post.clone();
    let mut g = post.store.lock().unwrap_or_else(|e| e.into_inner());
    if g.as_ref().is_none_or(|s| s.chat != chat) { *g = Some(Store::load(&path, chat, now())); }
    let s = g.as_mut()?;
    let out = f(s);
    s.save(&path);
    drop(g);
    post.wake.notify_all();
    Some(out)
}

enum Fail { /** Kein Netz oder Telegram ist überlastet: später nochmals */ Later(Option<Duration>), /** Telegram nimmt das nie an */ Never(String) }

/// Antwort von Telegram auf eine Sendung
fn verdict(v: &Value) -> Result<Option<i64>, Fail> {
    if v["ok"].as_bool() == Some(true) { return Ok(v["result"]["message_id"].as_i64()); }
    match v["error_code"].as_i64() {
        Some(429) => Err(Fail::Later(Some(Duration::from_secs(v["parameters"]["retry_after"].as_u64().unwrap_or(5).clamp(1, 120))))),
        Some(c) if c < 500 => Err(Fail::Never(v["description"].as_str().unwrap_or("abgelehnt").to_string())),
        _ => Err(Fail::Later(None)),
    }
}

/// Telegram zählt UTF-16-Zeichen
fn cut(text: &str, max: usize) -> String {
    let mut n = 0;
    let short: String = text.chars().take_while(|c| { n += c.len_utf16(); n < max }).collect();
    if short.len() < text.len() { format!("{}…", short.trim_end()) } else { short }
}

fn markup(o: &Out) -> Option<Value> {
    let rows: Vec<Vec<Value>> = o.rows.iter().map(|r| r.iter().filter(|(l, d)| !l.trim().is_empty() && !d.is_empty() && d.len() <= 64).map(|(l, d)| json!({ "text": cut(l, 64), "callback_data": d })).collect::<Vec<_>>())
        .filter(|r| !r.is_empty()).collect();
    if !rows.is_empty() { Some(json!({ "inline_keyboard": rows })) } else if o.reply { Some(json!({ "force_reply": true })) } else { None }
}

/// Bild samt Text als Formular. Von Hand, weil reqwest hier ohne «multipart» gebaut ist.
fn form(fields: &[(&str, String)], png: &[u8], boundary: &str) -> Vec<u8> {
    let mut b = Vec::with_capacity(png.len() + 1024);
    for (k, v) in fields { b.extend(format!("--{boundary}\r\nContent-Disposition: form-data; name=\"{k}\"\r\n\r\n{v}\r\n").as_bytes()); }
    b.extend(format!("--{boundary}\r\nContent-Disposition: form-data; name=\"photo\"; filename=\"bild.png\"\r\nContent-Type: image/png\r\n\r\n").as_bytes());
    b.extend(png);
    b.extend(format!("\r\n--{boundary}--\r\n").as_bytes());
    b
}

fn deliver(token: &str, chat: i64, o: &Out) -> Result<Option<i64>, Fail> {
    let client = |secs| reqwest::blocking::Client::builder().timeout(Duration::from_secs(secs)).build().map_err(|_| Fail::Later(None));
    let req = match o.kind {
        Kind::Clear => client(15)?.post(api_url(token, "editMessageReplyMarkup")).json(&json!({ "chat_id": chat, "message_id": o.message })),
        Kind::Text => {
            let mut body = json!({ "chat_id": chat, "text": cut(&o.text, 4000), "disable_web_page_preview": true });
            if let Some(m) = markup(o) { body["reply_markup"] = m; }
            client(15)?.post(api_url(token, "sendMessage")).json(&body)
        }
        Kind::Photo => {
            let png = fs::read(&o.file).map_err(|e| Fail::Never(e.to_string()))?;
            let mut fields = vec![("chat_id", chat.to_string()), ("caption", cut(&o.text, 1000))];
            if let Some(m) = markup(o) { fields.push(("reply_markup", m.to_string())); }
            let boundary = format!("lenzo-{:x}-{}", now(), o.n);
            client(90)?.post(api_url(token, "sendPhoto")).header("Content-Type", format!("multipart/form-data; boundary={boundary}")).body(form(&fields, &png, &boundary))
        }
    };
    let v: Value = req.send().and_then(|r| r.json()).map_err(|_| Fail::Later(None))?;
    verdict(&v)
}

/// Ein Faden schickt alles der Reihe nach. Ohne Netz versucht er es weiter, höchstens alle 30 Sekunden.
fn start_sender(app: &AppHandle) {
    let post = app.state::<Bot>().post.clone();
    if post.sender.swap(true, Ordering::SeqCst) { return; }
    let app = app.clone();
    thread::spawn(move || {
        let mut fails = 0u32;
        loop {
            let next = { let g = post.store.lock().unwrap_or_else(|e| e.into_inner()); g.as_ref().and_then(|s| s.first().map(|o| (s.chat, o))) };
            let ready = next.and_then(|(chat, o)| token().map(|t| (t, chat, o)));
            let Some((tok, chat, o)) = ready else {
                let g = post.store.lock().unwrap_or_else(|e| e.into_inner());
                // Zwischen dem Nachsehen und hier kann etwas dazugekommen sein: darum höchstens eine Sekunde
                let _ = post.wake.wait_timeout(g, Duration::from_secs(1));
                continue;
            };
            match deliver(&tok, chat, &o) {
                Ok(m) => { fails = 0; with_store(&app, |s| if s.chat == chat { s.done(&o, m, now()) }); }
                Err(Fail::Never(why)) => { fails = 0; eprintln!("Telegram nimmt eine Nachricht nicht an: {why}"); with_store(&app, |s| if s.chat == chat { s.done(&o, None, now()) }); }
                Err(Fail::Later(wait)) => { fails += 1; thread::sleep(wait.unwrap_or(Duration::from_secs((2 * fails as u64).min(30)))); }
            }
        }
    });
}

pub(crate) fn queue(app: &AppHandle, o: Out) -> bool {
    if token().is_none() || with_store(app, |s| s.push(o, now())).is_none() { return false; }
    start_sender(app);
    true
}

/// Nachricht in die Warteschlange. false, wenn kein Handy gekoppelt ist.
#[tauri::command(async)]
pub fn tg_queue(app: AppHandle, text: String, rows: Rows, to: String, key: String, reply: bool, brief: bool) -> bool {
    queue(&app, Out { text, rows, to, key, reply, brief, ..Default::default() })
}

/// Die Sache ist erledigt: nicht mehr senden, oder die Knöpfe wegnehmen
#[tauri::command(async)]
pub fn tg_withdraw(app: AppHandle, key: String) { if token().is_some() { with_store(&app, |s| s.withdraw(&key, now())); } }

#[tauri::command(async)]
pub fn tg_ready() -> bool { token().is_some() && chat_id().is_some() }

// ---- Herein ----

/// Was die Oberfläche aus einer Nachricht erfährt (nur aus dem gekoppelten Chat)
#[derive(Serialize, Clone)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Incoming {
    Text { text: String, /** Antwort auf eine Nachricht von Lenzo: zu wem sie gehörte */ #[serde(skip_serializing_if = "Option::is_none")] to: Option<String> },
    /// Bild, Sprachnachricht und so weiter: das versteht Lenzo hier nicht und sagt es
    Other,
    Button { data: String, #[serde(rename = "callbackId")] callback_id: String },
    Paired { name: String },
}

/// Eine Antwort von getUpdates auswerten. Gibt die Ereignisse für die Oberfläche und ggf. eine neue Kopplung zurück.
pub fn handle_update(u: &Value, paired: Option<i64>, pairing_code: Option<&str>, to_of: &dyn Fn(i64) -> Option<String>) -> (Option<Incoming>, Option<i64>) {
    if let Some(m) = u.get("message") {
        let chat = m["chat"]["id"].as_i64();
        let text = m["text"].as_str().unwrap_or("").trim().to_string();
        // Koppeln: «/start CODE» aus einem privaten Chat
        if let (Some(code), Some(c)) = (pairing_code, chat) {
            if m["chat"]["type"] == "private" && text == format!("/start {code}") {
                let name = m["from"]["first_name"].as_str().unwrap_or("du").to_string();
                return (Some(Incoming::Paired { name }), Some(c));
            }
        }
        if chat.is_some() && chat == paired {
            if text.is_empty() { return (["photo", "voice", "audio", "video", "video_note", "document", "sticker", "location"].iter().any(|k| m.get(k).is_some()).then_some(Incoming::Other), None); }
            return (Some(Incoming::Text { text, to: m["reply_to_message"]["message_id"].as_i64().and_then(to_of) }), None);
        }
    } else if let Some(cb) = u.get("callback_query") {
        let chat = cb["message"]["chat"]["id"].as_i64();
        if chat.is_some() && chat == paired {
            return (Some(Incoming::Button { data: cb["data"].as_str().unwrap_or("").into(), callback_id: cb["id"].as_str().unwrap_or("").into() }), None);
        }
    }
    (None, None)
}

/// Startet (oder ersetzt) den Abfrage-Faden
fn start_polling(app: &AppHandle, bot: &Bot) {
    let Some(tok) = token() else { return };
    let gen = bot.generation.fetch_add(1, Ordering::SeqCst) + 1;
    let generation = bot.generation.clone();
    bot.running.store(true, Ordering::SeqCst);
    let app = app.clone();
    thread::spawn(move || {
        let mut offset: i64 = with_store(&app, |s| s.offset).unwrap_or(0);
        let mut fails = 0u32;
        while generation.load(Ordering::SeqCst) == gen {
            let r = call(&tok, "getUpdates", json!({ "offset": offset, "timeout": 25, "allowed_updates": ["message", "callback_query"] }), 35);
            let Ok(updates) = r else {
                fails += 1;
                thread::sleep(Duration::from_secs((2 * fails as u64).min(30)));
                continue;
            };
            fails = 0;
            for u in updates.as_array().cloned().unwrap_or_default() {
                offset = offset.max(u["update_id"].as_i64().unwrap_or(0) + 1);
                let bot = app.state::<Bot>();
                let code = bot.pairing.code();
                let find = |m: i64| with_store(&app, |s| s.to_of(m)).flatten();
                let (event, new_chat) = handle_update(&u, chat_id(), code.as_deref(), &find);
                if let Some(c) = new_chat {
                    if keys::entry(CHAT_KEY).and_then(|e| e.set_password(&c.to_string()).map_err(|e| e.to_string())).is_ok() {
                        bot.pairing.clear();
                        let _ = call(&tok, "sendMessage", json!({ "chat_id": c, "text": crate::lang::welcome() }), 15);
                    }
                }
                if let Some(e) = event { let _ = app.emit("telegram", e); }
                with_store(&app, |s| s.offset = offset);
            }
        }
    });
}

/// Die Oberfläche ist bereit (hört auf Ereignisse): ist der Bot gekoppelt, jetzt abfragen.
/// Erst dann, damit beim Start keine Nachricht verloren geht.
/// Knöpfe, die ablehnen oder verwerfen (remote.ts und phone.ts): Discord und Slack zeigen sie rot
pub(crate) fn says_no(data: &str) -> bool { data.starts_with("no:") || data.ends_with(":weg") }

#[tauri::command]
pub fn tg_resume(app: AppHandle, bot: State<Bot>) {
    if token().is_none() || chat_id().is_none() { return; }
    if !bot.running.load(Ordering::SeqCst) { start_polling(&app, &bot); }
    // Was beim letzten Mal nicht mehr hinausging
    with_store(&app, |_| ());
    start_sender(&app);
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status { bot: Option<String>, paired: bool }

/// Bot-Schlüssel prüfen (getMe) und speichern. Gibt den Namen des Bots zurück.
#[tauri::command]
pub async fn tg_set_token(app: AppHandle, token: String) -> Result<String, String> {
    let t = token.trim().to_string();
    if !token_ok(&t) { return Err("Das sieht nicht nach einem Bot-Schlüssel aus (123456789:AA…).".into()); }
    let me = tauri::async_runtime::spawn_blocking({ let t = t.clone(); move || call(&t, "getMe", json!({}), 15) }).await.map_err(|e| e.to_string())??;
    keys::entry(TOKEN_KEY)?.set_password(&t).map_err(|e| format!("Schlüssel konnte nicht gespeichert werden: {e}"))?;
    let _ = keys::entry(CHAT_KEY).map(|e| e.delete_credential());
    start_polling(&app, &app.state::<Bot>());
    Ok(me["username"].as_str().unwrap_or("bot").to_string())
}

#[tauri::command]
pub async fn tg_status() -> Result<Status, String> {
    let Some(t) = token() else { return Ok(Status { bot: None, paired: false }) };
    let me = tauri::async_runtime::spawn_blocking(move || call(&t, "getMe", json!({}), 15)).await.map_err(|e| e.to_string())?;
    Ok(Status { bot: me.ok().and_then(|m| m["username"].as_str().map(String::from)), paired: chat_id().is_some() })
}

/// Einmal-Code zum Koppeln (10 Minuten gültig). Die Oberfläche zeigt den Link t.me/<bot>?start=<code>.
#[tauri::command]
pub fn tg_pair_start(app: AppHandle, bot: State<Bot>) -> Result<String, String> {
    token().ok_or("Erst den Bot-Schlüssel eintragen.")?;
    let code = bot.pairing.start()?;
    if !bot.running.load(Ordering::SeqCst) { start_polling(&app, &bot); }
    Ok(code)
}

/// Nachricht an den gekoppelten Chat, optional mit Knöpfen [(Text, Daten)]
#[tauri::command]
pub async fn tg_send(text: String, buttons: Vec<(String, String)>) -> Result<(), String> {
    let (Some(t), Some(c)) = (token(), chat_id()) else { return Ok(()) };
    let mut body = json!({ "chat_id": c, "text": text.chars().take(4000).collect::<String>(), "disable_web_page_preview": true });
    if !buttons.is_empty() {
        let row: Vec<Value> = buttons.into_iter().filter(|(_, d)| d.len() <= 64).map(|(label, data)| json!({ "text": label, "callback_data": data })).collect();
        body["reply_markup"] = json!({ "inline_keyboard": [row] });
    }
    tauri::async_runtime::spawn_blocking(move || call(&t, "sendMessage", body, 15).map(|_| ())).await.map_err(|e| e.to_string())?
}

/// Knopfdruck bestätigen (sonst dreht sich der Knopf in Telegram weiter), mit kurzer Rückmeldung
#[tauri::command]
pub async fn tg_answer(callback_id: String, text: String) -> Result<(), String> {
    let Some(t) = token() else { return Ok(()) };
    tauri::async_runtime::spawn_blocking(move || call(&t, "answerCallbackQuery", json!({ "callback_query_id": callback_id, "text": text }), 15).map(|_| ()))
        .await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn tg_clear(app: AppHandle, bot: State<Bot>) -> Result<(), String> {
    *bot.post.store.lock().unwrap_or_else(|e| e.into_inner()) = None;
    if let Some(p) = store_path(&app) { let _ = fs::remove_file(p); }
    bot.generation.fetch_add(1, Ordering::SeqCst);
    bot.running.store(false, Ordering::SeqCst);
    for k in [TOKEN_KEY, CHAT_KEY] {
        match keys::entry(k)?.delete_credential() { Ok(()) | Err(keyring::Error::NoEntry) => {}, Err(e) => return Err(e.to_string()) }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tokens() {
        assert!(token_ok("123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw"));
        assert!(!token_ok("abc:def"));
        assert!(!token_ok("123:kurz"));
    }

    #[test]
    fn errors_do_not_show_the_token() {
        let e = post("http://127.0.0.1:1/bot123456789:GEHEIM/getMe", json!({}), 5).unwrap_err();
        assert!(e.starts_with("Telegram nicht erreichbar") && !e.contains("GEHEIM"), "{e}");
    }

    #[test]
    fn only_the_paired_chat_counts() {
        let none = |_: i64| None;
        let msg = |chat: i64, text: &str| json!({ "update_id": 1, "message": { "chat": { "id": chat, "type": "private" }, "from": { "first_name": "Ilian" }, "text": text } });
        // Koppeln mit dem richtigen Code
        let (e, c) = handle_update(&msg(42, "/start ABCDEF"), None, Some("ABCDEF"), &none);
        assert!(matches!(e, Some(Incoming::Paired { .. })) && c == Some(42));
        // Falscher Code oder fremder Chat: nichts
        assert!(handle_update(&msg(42, "/start XXXXXX"), None, Some("ABCDEF"), &none).0.is_none());
        assert!(handle_update(&msg(7, "lösch alles"), Some(42), None, &none).0.is_none());
        // Gekoppelter Chat: Text kommt an
        assert!(matches!(handle_update(&msg(42, "Bau die Login-Seite"), Some(42), None, &none).0, Some(Incoming::Text { .. })));
        // Knöpfe nur aus dem gekoppelten Chat
        let cb = |chat: i64| json!({ "update_id": 2, "callback_query": { "id": "q1", "data": "ok:abc", "message": { "chat": { "id": chat } } } });
        assert!(matches!(handle_update(&cb(42), Some(42), None, &none).0, Some(Incoming::Button { .. })));
        assert!(handle_update(&cb(9), Some(42), None, &none).0.is_none());
        // So kommt es in der Oberfläche an
        let e = handle_update(&cb(42), Some(42), None, &none).0.unwrap();
        assert_eq!(serde_json::to_value(e).unwrap(), json!({ "kind": "button", "data": "ok:abc", "callbackId": "q1" }));
    }

    #[test]
    fn an_answer_finds_its_message() {
        let to = |m: i64| (m == 9).then(|| "x1".to_string());
        let u = json!({ "message": { "chat": { "id": 42, "type": "private" }, "text": "Blau", "reply_to_message": { "message_id": 9 } } });
        let e = handle_update(&u, Some(42), None, &to).0.unwrap();
        assert_eq!(serde_json::to_value(e).unwrap(), json!({ "kind": "text", "text": "Blau", "to": "x1" }));
        // Fremder Chat bleibt fremd, auch mit einer Antwort. Eine Sprachnachricht wird gemeldet statt verschluckt.
        assert!(handle_update(&u, Some(7), None, &to).0.is_none());
        let v = json!({ "message": { "chat": { "id": 42 }, "voice": { "file_id": "a" } } });
        assert!(matches!(handle_update(&v, Some(42), None, &to).0, Some(Incoming::Other)));
        assert!(handle_update(&v, Some(7), None, &to).0.is_none());
    }

    #[test]
    fn what_to_try_again() {
        assert!(matches!(verdict(&json!({ "ok": true, "result": { "message_id": 5 } })), Ok(Some(5))));
        assert!(matches!(verdict(&json!({ "ok": false, "error_code": 429, "parameters": { "retry_after": 7 } })), Err(Fail::Later(Some(d))) if d.as_secs() == 7));
        assert!(matches!(verdict(&json!({ "ok": false, "error_code": 502 })), Err(Fail::Later(None))));
        assert!(matches!(verdict(&json!({ "ok": false, "error_code": 400, "description": "Bad Request" })), Err(Fail::Never(_))));
        // Kein Netz
        assert!(matches!(reqwest::blocking::Client::new().post("http://127.0.0.1:1/x").send().map_err(|_| Fail::Later(None)), Err(Fail::Later(None))));
    }

    #[test]
    fn long_texts_and_pictures() {
        assert_eq!(cut("kurz", 4000), "kurz");
        assert!(cut(&"😀".repeat(3000), 4000).encode_utf16().count() <= 4000);
        let b = form(&[("chat_id", "42".into())], b"\x89PNG", "xx");
        assert!(b.starts_with(b"--xx\r\nContent-Disposition: form-data; name=\"chat_id\"\r\n\r\n42\r\n--xx") && b.ends_with(b"\x89PNG\r\n--xx--\r\n"));
        // Zu lange Knopfdaten lässt Telegram nicht zu: der Knopf fällt weg statt der ganzen Nachricht
        let o = Out { rows: vec![vec![("a".into(), "x".repeat(65))], vec![("b".into(), "ok".into())]], ..Default::default() };
        assert_eq!(markup(&o).unwrap(), json!({ "inline_keyboard": [[{ "text": "b", "callback_data": "ok" }]] }));
    }
}
