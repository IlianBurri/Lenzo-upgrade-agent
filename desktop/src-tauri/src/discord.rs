// Lenzo über einen eigenen Discord-Bot, wie Telegram (telegram.rs): Freigaben mit Knöpfen, Ergebnisse, Aufträge.
// Läuft über deinen Rechner, ohne Server: Lenzo hält eine Verbindung zum Discord-Gateway offen, solange die App läuft.
// Sicherheit: Der Bot-Schlüssel liegt im Schlüsselbund. Angenommen werden nur Direktnachrichten und Knöpfe
// des einen gekoppelten Discord-Kontos (Koppeln mit einem Einmal-Code, 10 Minuten gültig).
use crate::{keys, telegram::Incoming};
use serde::Serialize;
use serde_json::{json, Value};
use std::{
    net::TcpStream,
    sync::{atomic::{AtomicBool, AtomicU64, Ordering}, Arc, Mutex},
    thread,
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter, Manager, State};
use tungstenite::{stream::MaybeTlsStream, Message, WebSocket};

const TOKEN_KEY: &str = "discord";
const USER_KEY: &str = "discord-user";
const CHANNEL_KEY: &str = "discord-channel";
const API: &str = "https://discord.com/api/v10";
const GATEWAY: &str = "wss://gateway.discord.gg/?v=10&encoding=json";
/// Nur Direktnachrichten (DIRECT_MESSAGES). Deren Inhalt bekommt ein Bot ohne Sonderrechte.
const INTENTS: u64 = 1 << 12;

#[derive(Default)]
pub struct Bot {
    running: Arc<AtomicBool>,
    generation: Arc<AtomicU64>,
    pairing: Mutex<Option<(String, Instant)>>,
}

fn token() -> Option<String> { keys::get(TOKEN_KEY).ok().flatten() }
fn paired_user() -> Option<String> { keys::get(USER_KEY).ok().flatten() }
fn channel() -> Option<String> { keys::get(CHANNEL_KEY).ok().flatten() }

fn rest(token: &str, method: reqwest::Method, path: &str, body: Option<Value>) -> Result<Value, String> {
    let mut req = reqwest::blocking::Client::builder().timeout(Duration::from_secs(15)).build().map_err(|e| e.to_string())?
        .request(method, format!("{API}{path}")).header("Authorization", format!("Bot {token}")).header("User-Agent", "Lenzo (https://lenzo.fun, 1)");
    if let Some(b) = body { req = req.json(&b); }
    let res = req.send().map_err(|e| format!("Discord nicht erreichbar: {e}"))?;
    let status = res.status();
    let v: Value = if status == reqwest::StatusCode::NO_CONTENT { Value::Null } else { res.json().unwrap_or(Value::Null) };
    if status.is_success() { Ok(v) } else { Err(format!("Discord: {}", v["message"].as_str().unwrap_or(status.as_str()))) }
}

/// Bot-Schlüssel: drei Teile mit Punkten, nur Base64-Zeichen
pub fn token_ok(t: &str) -> bool {
    let parts: Vec<&str> = t.split('.').collect();
    parts.len() == 3 && t.len() >= 50 && parts.iter().all(|p| !p.is_empty() && p.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-'))
}

/// Ein Ereignis vom Gateway auswerten. Gibt das Ereignis für die Oberfläche und ggf. eine neue Kopplung (Konto, Kanal) zurück.
pub fn handle_event(kind: &str, d: &Value, paired: Option<&str>, code: Option<&str>) -> (Option<Incoming>, Option<(String, String)>) {
    match kind {
        "MESSAGE_CREATE" => {
            // Nur Direktnachrichten von Menschen
            if d.get("guild_id").is_some_and(|g| !g.is_null()) || d["author"]["bot"].as_bool() == Some(true) { return (None, None); }
            let (Some(user), Some(chan)) = (d["author"]["id"].as_str(), d["channel_id"].as_str()) else { return (None, None) };
            let text = d["content"].as_str().unwrap_or("").trim().to_string();
            if let Some(c) = code {
                if text == format!("start {c}") || text == format!("/start {c}") {
                    let name = d["author"]["global_name"].as_str().or(d["author"]["username"].as_str()).unwrap_or("du").to_string();
                    return (Some(Incoming::Paired { name }), Some((user.into(), chan.into())));
                }
            }
            if Some(user) == paired && !text.is_empty() { return (Some(Incoming::Text { text }), None); }
        }
        "INTERACTION_CREATE" => {
            // Typ 3: Knopf in einer Nachricht. In Direktnachrichten steht das Konto unter «user».
            let user = d["user"]["id"].as_str().or(d["member"]["user"]["id"].as_str());
            if d["type"].as_u64() == Some(3) && user.is_some() && user == paired {
                let (Some(id), Some(tok)) = (d["id"].as_str(), d["token"].as_str()) else { return (None, None) };
                return (Some(Incoming::Button { data: d["data"]["custom_id"].as_str().unwrap_or("").into(), callback_id: format!("{id}:{tok}") }), None);
            }
        }
        _ => {}
    }
    (None, None)
}

pub(crate) fn set_timeout(ws: &mut WebSocket<MaybeTlsStream<TcpStream>>, t: Duration) {
    let tcp = match ws.get_mut() {
        MaybeTlsStream::Plain(s) => s,
        MaybeTlsStream::Rustls(s) => s.get_mut(),
        _ => return,
    };
    let _ = tcp.set_read_timeout(Some(t));
}

/// Eine Gateway-Sitzung, bis die Verbindung abbricht oder eine neuere Generation übernimmt
fn session(app: &AppHandle, tok: &str, generation: &AtomicU64, gen: u64) -> Result<(), String> {
    let (mut ws, _) = tungstenite::connect(GATEWAY).map_err(|e| e.to_string())?;
    set_timeout(&mut ws, Duration::from_secs(1));
    let mut interval = Duration::from_secs(40);
    let mut last_beat = Instant::now();
    let mut seq = Value::Null;
    while generation.load(Ordering::SeqCst) == gen {
        if last_beat.elapsed() >= interval {
            ws.send(Message::text(json!({ "op": 1, "d": seq }).to_string())).map_err(|e| e.to_string())?;
            last_beat = Instant::now();
        }
        let msg = match ws.read() {
            Ok(m) => m,
            Err(tungstenite::Error::Io(e)) if matches!(e.kind(), std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut) => continue,
            Err(e) => return Err(e.to_string()),
        };
        let Message::Text(text) = msg else { if matches!(msg, Message::Close(_)) { return Err("Discord hat die Verbindung beendet".into()) } continue };
        let v: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
        if !v["s"].is_null() { seq = v["s"].clone(); }
        match v["op"].as_u64() {
            Some(10) => {
                interval = Duration::from_millis(v["d"]["heartbeat_interval"].as_u64().unwrap_or(40_000));
                ws.send(Message::text(json!({ "op": 2, "d": { "token": tok, "intents": INTENTS, "properties": { "os": "windows", "browser": "lenzo", "device": "lenzo" } } }).to_string())).map_err(|e| e.to_string())?;
            }
            Some(1) => { ws.send(Message::text(json!({ "op": 1, "d": seq }).to_string())).map_err(|e| e.to_string())?; last_beat = Instant::now(); }
            Some(7) | Some(9) => return Err("Discord verlangt eine neue Verbindung".into()),
            Some(0) => {
                let bot = app.state::<Bot>();
                let code = bot.pairing.lock().unwrap().as_ref().filter(|(_, t)| t.elapsed() < Duration::from_secs(600)).map(|(c, _)| c.clone());
                let paired = paired_user();
                let (event, new_pair) = handle_event(v["t"].as_str().unwrap_or(""), &v["d"], paired.as_deref(), code.as_deref());
                if let Some((user, chan)) = new_pair {
                    let saved = keys::entry(USER_KEY).and_then(|e| e.set_password(&user).map_err(|e| e.to_string()))
                        .and_then(|_| keys::entry(CHANNEL_KEY).and_then(|e| e.set_password(&chan).map_err(|e| e.to_string())));
                    if saved.is_ok() {
                        *bot.pairing.lock().unwrap() = None;
                        let _ = rest(tok, reqwest::Method::POST, &format!("/channels/{chan}/messages"), Some(json!({ "content": "Verbunden mit Lenzo. Ich schicke dir hier Freigaben und Ergebnisse. Schreib mir einen Auftrag, und dein Buddy übernimmt. /status zeigt, wer gerade arbeitet." })));
                    }
                }
                if let Some(e) = event { let _ = app.emit("discord", e); }
            }
            _ => {}
        }
    }
    Ok(())
}

/// Startet (oder ersetzt) die Verbindung. Bricht sie ab, verbindet Lenzo neu, mit wachsender Pause.
fn start(app: &AppHandle, bot: &Bot) {
    let Some(tok) = token() else { return };
    let gen = bot.generation.fetch_add(1, Ordering::SeqCst) + 1;
    let generation = bot.generation.clone();
    bot.running.store(true, Ordering::SeqCst);
    let app = app.clone();
    thread::spawn(move || {
        let mut fails = 0u64;
        while generation.load(Ordering::SeqCst) == gen {
            let started = Instant::now();
            let _ = session(&app, &tok, &generation, gen);
            fails = if started.elapsed() > Duration::from_secs(60) { 0 } else { fails + 1 };
            thread::sleep(Duration::from_secs((2 * fails).min(60)));
        }
    });
}

#[tauri::command]
pub fn dc_resume(app: AppHandle, bot: State<Bot>) {
    if token().is_some() && paired_user().is_some() && !bot.running.load(Ordering::SeqCst) { start(&app, &bot); }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status { bot: Option<String>, paired: bool, invite: Option<String> }

fn me(t: &str) -> Result<Value, String> { rest(t, reqwest::Method::GET, "/users/@me", None) }
/// Einladung auf einen eigenen Server, damit du dem Bot schreiben kannst (keine Rechte nötig)
fn invite(app_id: &str) -> String { format!("https://discord.com/oauth2/authorize?client_id={app_id}&scope=bot&permissions=0") }

#[tauri::command]
pub async fn dc_set_token(app: AppHandle, token: String) -> Result<String, String> {
    let t = token.trim().to_string();
    if !token_ok(&t) { return Err("Das sieht nicht nach einem Discord-Bot-Schlüssel aus.".into()); }
    let m = tauri::async_runtime::spawn_blocking({ let t = t.clone(); move || me(&t) }).await.map_err(|e| e.to_string())??;
    keys::entry(TOKEN_KEY)?.set_password(&t).map_err(|e| format!("Schlüssel konnte nicht gespeichert werden: {e}"))?;
    for k in [USER_KEY, CHANNEL_KEY] { let _ = keys::entry(k).map(|e| e.delete_credential()); }
    start(&app, &app.state::<Bot>());
    Ok(m["username"].as_str().unwrap_or("bot").to_string())
}

#[tauri::command]
pub async fn dc_status() -> Result<Status, String> {
    let Some(t) = token() else { return Ok(Status { bot: None, paired: false, invite: None }) };
    let m = tauri::async_runtime::spawn_blocking(move || me(&t)).await.map_err(|e| e.to_string())?.ok();
    Ok(Status {
        bot: m.as_ref().and_then(|m| m["username"].as_str().map(String::from)),
        invite: m.as_ref().and_then(|m| m["id"].as_str().map(invite)),
        paired: paired_user().is_some(),
    })
}

#[tauri::command]
pub fn dc_pair_start(app: AppHandle, bot: State<Bot>) -> Result<String, String> {
    token().ok_or("Erst den Bot-Schlüssel eintragen.")?;
    let mut buf = [0u8; 6];
    getrandom::getrandom(&mut buf).map_err(|e| e.to_string())?;
    let code: String = buf.iter().map(|b| (b'A' + b % 26) as char).collect();
    *bot.pairing.lock().unwrap() = Some((code.clone(), Instant::now()));
    if !bot.running.load(Ordering::SeqCst) { start(&app, &bot); }
    Ok(code)
}

#[tauri::command]
pub async fn dc_send(text: String, buttons: Vec<(String, String)>) -> Result<(), String> {
    let (Some(t), Some(c)) = (token(), channel()) else { return Ok(()) };
    let mut body = json!({ "content": text.chars().take(1900).collect::<String>() });
    if !buttons.is_empty() {
        let row: Vec<Value> = buttons.into_iter().filter(|(_, d)| d.len() <= 100).enumerate()
            .map(|(i, (label, data))| json!({ "type": 2, "style": if i == 0 { 3 } else { 4 }, "label": label, "custom_id": data })).collect();
        body["components"] = json!([{ "type": 1, "components": row }]);
    }
    tauri::async_runtime::spawn_blocking(move || rest(&t, reqwest::Method::POST, &format!("/channels/{c}/messages"), Some(body)).map(|_| ())).await.map_err(|e| e.to_string())?
}

/// Knopfdruck beantworten: eine kurze Rückmeldung, nur für dich sichtbar
#[tauri::command]
pub async fn dc_answer(callback_id: String, text: String) -> Result<(), String> {
    let Some(t) = token() else { return Ok(()) };
    let (id, itok) = callback_id.split_once(':').ok_or("Ungültige Rückmeldung.")?;
    let path = format!("/interactions/{id}/{itok}/callback");
    tauri::async_runtime::spawn_blocking(move || rest(&t, reqwest::Method::POST, &path, Some(json!({ "type": 4, "data": { "content": text, "flags": 64 } }))).map(|_| ()))
        .await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn dc_clear(bot: State<Bot>) -> Result<(), String> {
    bot.generation.fetch_add(1, Ordering::SeqCst);
    bot.running.store(false, Ordering::SeqCst);
    for k in [TOKEN_KEY, USER_KEY, CHANNEL_KEY] {
        match keys::entry(k)?.delete_credential() { Ok(()) | Err(keyring::Error::NoEntry) => {}, Err(e) => return Err(e.to_string()) }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tokens() {
        assert!(token_ok("MTIzNDU2Nzg5MDEyMzQ1Njc4OQ.GabcDE.abcdefghijklmnopqrstuvwxyz0123456789AB"));
        assert!(!token_ok("123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw"));
        assert!(!token_ok("a.b.c"));
    }

    #[test]
    fn only_the_paired_account_counts() {
        let dm = |user: &str, text: &str| json!({ "channel_id": "c1", "author": { "id": user, "username": "ilian" }, "content": text });
        let (e, p) = handle_event("MESSAGE_CREATE", &dm("u1", "start ABCDEF"), None, Some("ABCDEF"));
        assert!(matches!(e, Some(Incoming::Paired { .. })) && p == Some(("u1".into(), "c1".into())));
        assert!(handle_event("MESSAGE_CREATE", &dm("u1", "start XXXXXX"), None, Some("ABCDEF")).0.is_none());
        assert!(handle_event("MESSAGE_CREATE", &dm("u2", "lösch alles"), Some("u1"), None).0.is_none());
        assert!(matches!(handle_event("MESSAGE_CREATE", &dm("u1", "Bau die Login-Seite"), Some("u1"), None).0, Some(Incoming::Text { .. })));
        // Nachrichten auf Servern und von Bots zählen nicht
        let mut guild = dm("u1", "Bau was"); guild["guild_id"] = json!("g1");
        assert!(handle_event("MESSAGE_CREATE", &guild, Some("u1"), None).0.is_none());
        let mut bot = dm("u1", "Bau was"); bot["author"]["bot"] = json!(true);
        assert!(handle_event("MESSAGE_CREATE", &bot, Some("u1"), None).0.is_none());
        // Knöpfe nur vom gekoppelten Konto
        let click = |user: &str| json!({ "type": 3, "id": "i1", "token": "tok", "user": { "id": user }, "data": { "custom_id": "ok:abc" } });
        let e = handle_event("INTERACTION_CREATE", &click("u1"), Some("u1"), None).0.unwrap();
        assert_eq!(serde_json::to_value(e).unwrap(), json!({ "kind": "button", "data": "ok:abc", "callbackId": "i1:tok" }));
        assert!(handle_event("INTERACTION_CREATE", &click("u2"), Some("u1"), None).0.is_none());
    }
}
