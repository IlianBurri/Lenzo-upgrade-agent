// Lenzo über eine eigene Slack-App, wie Discord (discord.rs): Freigaben mit Knöpfen, Ergebnisse, Aufträge.
// Läuft über deinen Rechner, ohne Server: Socket Mode hält eine Verbindung zu Slack offen, solange die App läuft.
// Sicherheit: Beide Schlüssel liegen im Schlüsselbund. Angenommen werden nur Direktnachrichten und Knöpfe
// des einen gekoppelten Slack-Kontos (Koppeln mit einem Einmal-Code, 10 Minuten gültig).
use crate::{discord::set_timeout, keys, telegram::Incoming};
use serde::Serialize;
use serde_json::{json, Value};
use std::{
    sync::{atomic::{AtomicBool, AtomicU64, Ordering}, Arc, Mutex},
    thread,
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter, Manager, State};
use tungstenite::Message;

const BOT_KEY: &str = "slack-bot";
const APP_KEY: &str = "slack-app";
const USER_KEY: &str = "slack-user";
const CHANNEL_KEY: &str = "slack-channel";
const API: &str = "https://slack.com/api";

/// Vorlage für «Create New App → From a manifest»: Socket Mode, Direktnachrichten, Knöpfe. Nichts sonst.
pub const MANIFEST: &str = r#"{
  "display_information": { "name": "Mein Lenzo" },
  "features": {
    "bot_user": { "display_name": "Lenzo", "always_online": true },
    "app_home": { "messages_tab_enabled": true, "messages_tab_read_only_enabled": false }
  },
  "oauth_config": { "scopes": { "bot": ["chat:write", "im:history"] } },
  "settings": {
    "event_subscriptions": { "bot_events": ["message.im"] },
    "interactivity": { "is_enabled": true },
    "socket_mode_enabled": true
  }
}"#;

#[derive(Default)]
pub struct Bot {
    running: Arc<AtomicBool>,
    generation: Arc<AtomicU64>,
    pairing: Mutex<Option<(String, Instant)>>,
}

fn get(k: &str) -> Option<String> { keys::get(k).ok().flatten() }

fn call(token: &str, method: &str, body: Value) -> Result<Value, String> {
    let v: Value = reqwest::blocking::Client::builder().timeout(Duration::from_secs(15)).build().map_err(|e| e.to_string())?
        .post(format!("{API}/{method}")).bearer_auth(token).json(&body).send().map_err(|e| format!("Slack nicht erreichbar: {e}"))?
        .json().map_err(|e| e.to_string())?;
    if v["ok"].as_bool() == Some(true) { Ok(v) } else { Err(format!("Slack: {}", v["error"].as_str().unwrap_or("unbekannter Fehler"))) }
}

fn token_ok(t: &str, prefix: &str) -> bool {
    t.starts_with(prefix) && t.len() >= 30 && t.len() <= 300 && t.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

/// Ein Umschlag aus Socket Mode. Gibt das Ereignis für die Oberfläche und ggf. eine neue Kopplung (Konto, Kanal) zurück.
pub fn handle_envelope(v: &Value, paired: Option<&str>, code: Option<&str>) -> (Option<Incoming>, Option<(String, String)>) {
    let p = &v["payload"];
    match v["type"].as_str() {
        Some("events_api") => {
            let e = &p["event"];
            // Nur Direktnachrichten von Menschen, keine Bearbeitungen oder Bot-Nachrichten
            if e["type"] != "message" || e["channel_type"] != "im" || !e["bot_id"].is_null() || !e["subtype"].is_null() { return (None, None); }
            let (Some(user), Some(chan)) = (e["user"].as_str(), e["channel"].as_str()) else { return (None, None) };
            let text = e["text"].as_str().unwrap_or("").trim().to_string();
            if let Some(c) = code {
                if text == format!("start {c}") || text == format!("/start {c}") {
                    return (Some(Incoming::Paired { name: "deinem Slack-Konto".into() }), Some((user.into(), chan.into())));
                }
            }
            if Some(user) == paired && !text.is_empty() { return (Some(Incoming::Text { text }), None); }
        }
        Some("interactive") => {
            // Knopf in einer Nachricht. Die Antwort geht an die response_url, die nur zu Slack zeigen darf.
            let url = p["response_url"].as_str().unwrap_or("");
            if p["type"] == "block_actions" && p["user"]["id"].as_str().is_some_and(|u| Some(u) == paired) && url.starts_with("https://hooks.slack.com/") {
                return (Some(Incoming::Button { data: p["actions"][0]["value"].as_str().unwrap_or("").into(), callback_id: url.into() }), None);
            }
        }
        _ => {}
    }
    (None, None)
}

/// Eine Socket-Mode-Sitzung, bis die Verbindung abbricht oder eine neuere Generation übernimmt
fn session(app: &AppHandle, bot_tok: &str, app_tok: &str, generation: &AtomicU64, gen: u64) -> Result<(), String> {
    let url = call(app_tok, "apps.connections.open", json!({}))?["url"].as_str().ok_or("Slack gab keine Adresse.")?.to_string();
    let (mut ws, _) = tungstenite::connect(url.as_str()).map_err(|e| e.to_string())?;
    set_timeout(&mut ws, Duration::from_secs(1));
    while generation.load(Ordering::SeqCst) == gen {
        let msg = match ws.read() {
            Ok(m) => m,
            Err(tungstenite::Error::Io(e)) if matches!(e.kind(), std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut) => continue,
            Err(e) => return Err(e.to_string()),
        };
        let Message::Text(text) = msg else { if matches!(msg, Message::Close(_)) { return Err("Slack hat die Verbindung beendet".into()) } continue };
        let v: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
        if v["type"] == "disconnect" { return Err("Slack verlangt eine neue Verbindung".into()); }
        // Jeden Umschlag sofort bestätigen, sonst schickt Slack ihn nochmal
        if let Some(id) = v["envelope_id"].as_str() { ws.send(Message::text(json!({ "envelope_id": id }).to_string())).map_err(|e| e.to_string())?; }
        let bot = app.state::<Bot>();
        let code = bot.pairing.lock().unwrap().as_ref().filter(|(_, t)| t.elapsed() < Duration::from_secs(600)).map(|(c, _)| c.clone());
        let (event, new_pair) = handle_envelope(&v, get(USER_KEY).as_deref(), code.as_deref());
        if let Some((user, chan)) = new_pair {
            let saved = keys::entry(USER_KEY).and_then(|e| e.set_password(&user).map_err(|e| e.to_string()))
                .and_then(|_| keys::entry(CHANNEL_KEY).and_then(|e| e.set_password(&chan).map_err(|e| e.to_string())));
            if saved.is_ok() {
                *bot.pairing.lock().unwrap() = None;
                let _ = call(bot_tok, "chat.postMessage", json!({ "channel": chan, "text": "Verbunden mit Lenzo. Ich schicke dir hier Freigaben und Ergebnisse. Schreib mir einen Auftrag, und dein Buddy übernimmt. /status zeigt, wer gerade arbeitet." }));
            }
        }
        if let Some(e) = event { let _ = app.emit("slack", e); }
    }
    Ok(())
}

/// Startet (oder ersetzt) die Verbindung. Bricht sie ab, verbindet Lenzo neu, mit wachsender Pause.
fn start(app: &AppHandle, bot: &Bot) {
    let (Some(bot_tok), Some(app_tok)) = (get(BOT_KEY), get(APP_KEY)) else { return };
    let gen = bot.generation.fetch_add(1, Ordering::SeqCst) + 1;
    let generation = bot.generation.clone();
    bot.running.store(true, Ordering::SeqCst);
    let app = app.clone();
    thread::spawn(move || {
        let mut fails = 0u64;
        while generation.load(Ordering::SeqCst) == gen {
            let started = Instant::now();
            let _ = session(&app, &bot_tok, &app_tok, &generation, gen);
            fails = if started.elapsed() > Duration::from_secs(60) { 0 } else { fails + 1 };
            thread::sleep(Duration::from_secs((2 * fails).min(60)));
        }
    });
}

#[tauri::command]
pub fn sl_resume(app: AppHandle, bot: State<Bot>) {
    if get(USER_KEY).is_some() && !bot.running.load(Ordering::SeqCst) { start(&app, &bot); }
}

#[tauri::command]
pub fn sl_manifest() -> &'static str { MANIFEST }

#[derive(Serialize)]
pub struct Status { bot: Option<String>, team: Option<String>, paired: bool }

#[tauri::command]
pub async fn sl_set_tokens(app: AppHandle, bot_token: String, app_token: String) -> Result<String, String> {
    let (b, a) = (bot_token.trim().to_string(), app_token.trim().to_string());
    if !token_ok(&b, "xoxb-") { return Err("Der Bot-Schlüssel beginnt mit xoxb- (OAuth & Permissions).".into()); }
    if !token_ok(&a, "xapp-") { return Err("Der App-Schlüssel beginnt mit xapp- (Basic Information → App-Level Tokens).".into()); }
    let me = tauri::async_runtime::spawn_blocking({
        let (b, a) = (b.clone(), a.clone());
        move || { let me = call(&b, "auth.test", json!({}))?; call(&a, "apps.connections.open", json!({}))?; Ok::<_, String>(me) }
    }).await.map_err(|e| e.to_string())??;
    keys::entry(BOT_KEY)?.set_password(&b).map_err(|e| format!("Schlüssel konnte nicht gespeichert werden: {e}"))?;
    keys::entry(APP_KEY)?.set_password(&a).map_err(|e| format!("Schlüssel konnte nicht gespeichert werden: {e}"))?;
    for k in [USER_KEY, CHANNEL_KEY] { let _ = keys::entry(k).map(|e| e.delete_credential()); }
    start(&app, &app.state::<Bot>());
    Ok(me["user"].as_str().unwrap_or("bot").to_string())
}

#[tauri::command]
pub async fn sl_status() -> Result<Status, String> {
    let Some(t) = get(BOT_KEY) else { return Ok(Status { bot: None, team: None, paired: false }) };
    let me = tauri::async_runtime::spawn_blocking(move || call(&t, "auth.test", json!({}))).await.map_err(|e| e.to_string())?.ok();
    Ok(Status {
        bot: me.as_ref().and_then(|m| m["user"].as_str().map(String::from)),
        team: me.as_ref().and_then(|m| m["team"].as_str().map(String::from)),
        paired: get(USER_KEY).is_some(),
    })
}

#[tauri::command]
pub fn sl_pair_start(app: AppHandle, bot: State<Bot>) -> Result<String, String> {
    get(BOT_KEY).ok_or("Erst die Schlüssel eintragen.")?;
    let mut buf = [0u8; 6];
    getrandom::getrandom(&mut buf).map_err(|e| e.to_string())?;
    let code: String = buf.iter().map(|b| (b'A' + b % 26) as char).collect();
    *bot.pairing.lock().unwrap() = Some((code.clone(), Instant::now()));
    if !bot.running.load(Ordering::SeqCst) { start(&app, &bot); }
    Ok(code)
}

/// Nachricht mit optionalen Knöpfen (erster grün, zweiter rot)
pub fn message(chan: &str, text: &str, buttons: Vec<(String, String)>) -> Value {
    let text: String = text.chars().take(3900).collect();
    let mut body = json!({ "channel": chan, "text": text });
    if !buttons.is_empty() {
        let els: Vec<Value> = buttons.into_iter().filter(|(_, d)| d.len() <= 2000).enumerate()
            .map(|(i, (label, data))| json!({ "type": "button", "action_id": format!("lenzo-{i}"), "style": if i == 0 { "primary" } else { "danger" }, "text": { "type": "plain_text", "text": label }, "value": data })).collect();
        body["blocks"] = json!([{ "type": "section", "text": { "type": "plain_text", "text": text } }, { "type": "actions", "elements": els }]);
    }
    body
}

#[tauri::command]
pub async fn sl_send(text: String, buttons: Vec<(String, String)>) -> Result<(), String> {
    let (Some(t), Some(c)) = (get(BOT_KEY), get(CHANNEL_KEY)) else { return Ok(()) };
    tauri::async_runtime::spawn_blocking(move || call(&t, "chat.postMessage", message(&c, &text, buttons)).map(|_| ())).await.map_err(|e| e.to_string())?
}

/// Knopfdruck beantworten: eine kurze Rückmeldung, nur für dich sichtbar
#[tauri::command]
pub async fn sl_answer(callback_id: String, text: String) -> Result<(), String> {
    if !callback_id.starts_with("https://hooks.slack.com/") { return Err("Ungültige Rückmeldung.".into()); }
    tauri::async_runtime::spawn_blocking(move || {
        reqwest::blocking::Client::new().post(&callback_id).timeout(Duration::from_secs(15))
            .json(&json!({ "response_type": "ephemeral", "replace_original": false, "text": text })).send().map(|_| ()).map_err(|e| e.to_string())
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn sl_clear(bot: State<Bot>) -> Result<(), String> {
    bot.generation.fetch_add(1, Ordering::SeqCst);
    bot.running.store(false, Ordering::SeqCst);
    for k in [BOT_KEY, APP_KEY, USER_KEY, CHANNEL_KEY] {
        match keys::entry(k)?.delete_credential() { Ok(()) | Err(keyring::Error::NoEntry) => {}, Err(e) => return Err(e.to_string()) }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tokens_and_manifest() {
        assert!(token_ok("xoxb-1234567890-1234567890123-AbCdEfGhIjKlMnOpQrStUvWx", "xoxb-"));
        assert!(!token_ok("xapp-1-A0123-123-abc def", "xapp-"));
        assert!(!token_ok("xoxp-1234567890-1234567890123-AbCdEfGhIjKlMnOpQrStUvWx", "xoxb-"));
        let m: Value = serde_json::from_str(MANIFEST).unwrap();
        assert_eq!(m["settings"]["socket_mode_enabled"], true);
    }

    #[test]
    fn only_the_paired_account_counts() {
        let dm = |user: &str, text: &str| json!({ "type": "events_api", "envelope_id": "e1", "payload": { "event": { "type": "message", "channel_type": "im", "user": user, "channel": "D1", "text": text } } });
        let (e, p) = handle_envelope(&dm("U1", "start ABCDEF"), None, Some("ABCDEF"));
        assert!(matches!(e, Some(Incoming::Paired { .. })) && p == Some(("U1".into(), "D1".into())));
        assert!(handle_envelope(&dm("U1", "start XXXXXX"), None, Some("ABCDEF")).0.is_none());
        assert!(handle_envelope(&dm("U2", "lösch alles"), Some("U1"), None).0.is_none());
        assert!(matches!(handle_envelope(&dm("U1", "Bau die Login-Seite"), Some("U1"), None).0, Some(Incoming::Text { .. })));
        // Kanäle, Bots und Bearbeitungen zählen nicht
        let mut chan = dm("U1", "Bau was"); chan["payload"]["event"]["channel_type"] = json!("channel");
        assert!(handle_envelope(&chan, Some("U1"), None).0.is_none());
        let mut bot = dm("U1", "Bau was"); bot["payload"]["event"]["bot_id"] = json!("B1");
        assert!(handle_envelope(&bot, Some("U1"), None).0.is_none());
        let mut edit = dm("U1", "Bau was"); edit["payload"]["event"]["subtype"] = json!("message_changed");
        assert!(handle_envelope(&edit, Some("U1"), None).0.is_none());
        // Knöpfe nur vom gekoppelten Konto und nur mit Antwortadresse bei Slack
        let click = |user: &str, url: &str| json!({ "type": "interactive", "payload": { "type": "block_actions", "user": { "id": user }, "response_url": url, "actions": [{ "value": "ok:abc" }] } });
        let e = handle_envelope(&click("U1", "https://hooks.slack.com/actions/T/1/x"), Some("U1"), None).0.unwrap();
        assert_eq!(serde_json::to_value(e).unwrap(), json!({ "kind": "button", "data": "ok:abc", "callbackId": "https://hooks.slack.com/actions/T/1/x" }));
        assert!(handle_envelope(&click("U2", "https://hooks.slack.com/actions/T/1/x"), Some("U1"), None).0.is_none());
        assert!(handle_envelope(&click("U1", "https://evil.example/x"), Some("U1"), None).0.is_none());
    }

    #[test]
    fn buttons() {
        let m = message("D1", "Darf ich?", vec![("Erlauben".into(), "ok:1".into()), ("Ablehnen".into(), "no:1".into())]);
        assert_eq!(m["blocks"][1]["elements"][0]["style"], "primary");
        assert_eq!(m["blocks"][1]["elements"][1]["value"], "no:1");
        assert!(message("D1", "Hallo", vec![]).get("blocks").is_none());
    }
}
