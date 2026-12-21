// Lenzo vom Handy über einen eigenen Telegram-Bot. Läuft über deinen Rechner, ohne Server: Lenzo fragt Telegram
// regelmässig nach neuen Nachrichten (Long Polling), solange die App offen ist.
// Sicherheit: Der Bot-Schlüssel liegt im Schlüsselbund. Angenommen wird nur, was aus dem einen gekoppelten Chat kommt
// (Koppeln mit einem Einmal-Code, 10 Minuten gültig). Alles andere wird ignoriert.
use crate::keys;
use serde::Serialize;
use serde_json::{json, Value};
use std::{
    sync::{atomic::{AtomicBool, AtomicU64, Ordering}, Arc, Mutex},
    thread,
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter, Manager, State};

const TOKEN_KEY: &str = "telegram";
const CHAT_KEY: &str = "telegram-chat";

#[derive(Default)]
pub struct Bot {
    running: Arc<AtomicBool>,
    /// Zählt hoch, damit ein alter Abfrage-Faden nach einem Neustart aufhört
    generation: Arc<AtomicU64>,
    pairing: Mutex<Option<(String, Instant)>>,
}

fn api_url(token: &str, method: &str) -> String { format!("https://api.telegram.org/bot{token}/{method}") }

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

fn token() -> Option<String> { keys::get(TOKEN_KEY).ok().flatten() }
fn chat_id() -> Option<i64> { keys::get(CHAT_KEY).ok().flatten()?.parse().ok() }

/// Was die Oberfläche aus einer Nachricht erfährt (nur aus dem gekoppelten Chat)
#[derive(Serialize, Clone)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Incoming {
    Text { text: String },
    Button { data: String, #[serde(rename = "callbackId")] callback_id: String },
    Paired { name: String },
}

/// Eine Antwort von getUpdates auswerten. Gibt die Ereignisse für die Oberfläche und ggf. eine neue Kopplung zurück.
pub fn handle_update(u: &Value, paired: Option<i64>, pairing_code: Option<&str>) -> (Option<Incoming>, Option<i64>) {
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
        if chat.is_some() && chat == paired && !text.is_empty() { return (Some(Incoming::Text { text }), None); }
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
        let mut offset: i64 = 0;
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
                let code = bot.pairing.lock().unwrap().as_ref().filter(|(_, t)| t.elapsed() < Duration::from_secs(600)).map(|(c, _)| c.clone());
                let (event, new_chat) = handle_update(&u, chat_id(), code.as_deref());
                if let Some(c) = new_chat {
                    if keys::entry(CHAT_KEY).and_then(|e| e.set_password(&c.to_string()).map_err(|e| e.to_string())).is_ok() {
                        *bot.pairing.lock().unwrap() = None;
                        let _ = call(&tok, "sendMessage", json!({ "chat_id": c, "text": crate::lang::welcome() }), 15);
                    }
                }
                if let Some(e) = event { let _ = app.emit("telegram", e); }
            }
        }
    });
}

/// Die Oberfläche ist bereit (hört auf Ereignisse): ist der Bot gekoppelt, jetzt abfragen.
/// Erst dann, damit beim Start keine Nachricht verloren geht.
#[tauri::command]
pub fn tg_resume(app: AppHandle, bot: State<Bot>) {
    if token().is_some() && chat_id().is_some() && !bot.running.load(Ordering::SeqCst) { start_polling(&app, &bot); }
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
    let mut buf = [0u8; 6];
    getrandom::getrandom(&mut buf).map_err(|e| e.to_string())?;
    let code: String = buf.iter().map(|b| (b'A' + b % 26) as char).collect();
    *bot.pairing.lock().unwrap() = Some((code.clone(), Instant::now()));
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
pub fn tg_clear(bot: State<Bot>) -> Result<(), String> {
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
        let msg = |chat: i64, text: &str| json!({ "update_id": 1, "message": { "chat": { "id": chat, "type": "private" }, "from": { "first_name": "Ilian" }, "text": text } });
        // Koppeln mit dem richtigen Code
        let (e, c) = handle_update(&msg(42, "/start ABCDEF"), None, Some("ABCDEF"));
        assert!(matches!(e, Some(Incoming::Paired { .. })) && c == Some(42));
        // Falscher Code oder fremder Chat: nichts
        assert!(handle_update(&msg(42, "/start XXXXXX"), None, Some("ABCDEF")).0.is_none());
        assert!(handle_update(&msg(7, "lösch alles"), Some(42), None).0.is_none());
        // Gekoppelter Chat: Text kommt an
        assert!(matches!(handle_update(&msg(42, "Bau die Login-Seite"), Some(42), None).0, Some(Incoming::Text { .. })));
        // Knöpfe nur aus dem gekoppelten Chat
        let cb = |chat: i64| json!({ "update_id": 2, "callback_query": { "id": "q1", "data": "ok:abc", "message": { "chat": { "id": chat } } } });
        assert!(matches!(handle_update(&cb(42), Some(42), None).0, Some(Incoming::Button { .. })));
        assert!(handle_update(&cb(9), Some(42), None).0.is_none());
        // So kommt es in der Oberfläche an
        let e = handle_update(&cb(42), Some(42), None).0.unwrap();
        assert_eq!(serde_json::to_value(e).unwrap(), json!({ "kind": "button", "data": "ok:abc", "callbackId": "q1" }));
    }
}
