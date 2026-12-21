// Kalender über den privaten iCal-Link (Google, Outlook, Apple, Proton …): nur lesen.
// Der Link ist wie ein Passwort und liegt deshalb im Schlüsselbund. Lenzo holt die Datei, gelesen wird sie in calendar.ts.
use crate::keys;
use std::{io::Read, time::Duration};

const KEY: &str = "kalender";
const MAX: u64 = 8_000_000;

/// webcal:// ist dasselbe wie https://
pub fn normalize(url: &str) -> Result<String, String> {
    let u = url.trim();
    let u = u.strip_prefix("webcal://").map(|r| format!("https://{r}")).unwrap_or_else(|| u.to_string());
    if !u.starts_with("https://") || u.len() > 2000 || u.contains(char::is_whitespace) { return Err("Das ist kein iCal-Link (https:// oder webcal://).".into()); }
    Ok(u)
}

/// Fehler ohne Adresse melden: der Link ist wie ein Passwort
fn fetch(url: &str) -> Result<String, String> {
    let r = reqwest::blocking::Client::builder().timeout(Duration::from_secs(20)).user_agent("Lenzo-Desktop").build().map_err(|e| e.to_string())?
        .get(url).send().map_err(|e| format!("Kalender nicht erreichbar: {}", e.without_url()))?;
    if !r.status().is_success() { return Err(format!("Der Kalender antwortet mit {}.", r.status())); }
    let mut body = String::new();
    r.take(MAX).read_to_string(&mut body).map_err(|e| e.to_string())?;
    if !body.contains("BEGIN:VCALENDAR") { return Err("Unter diesem Link liegt kein Kalender (keine iCal-Datei).".into()); }
    Ok(body)
}

/// Link prüfen (einmal laden) und speichern
#[tauri::command]
pub async fn calendar_set(url: String) -> Result<(), String> {
    let url = normalize(&url)?;
    tauri::async_runtime::spawn_blocking(move || {
        fetch(&url)?;
        keys::entry(KEY)?.set_password(&url).map_err(|e| format!("Link konnte nicht gespeichert werden: {e}"))
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn calendar_status() -> bool { keys::get(KEY).ok().flatten().is_some() }

#[tauri::command]
pub fn calendar_clear() -> Result<(), String> {
    match keys::entry(KEY)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

/// Den Kalender als iCal-Text holen
#[tauri::command]
pub async fn calendar_fetch() -> Result<String, String> {
    let url = keys::get(KEY)?.ok_or("Kein Kalender verbunden.")?;
    tauri::async_runtime::spawn_blocking(move || fetch(&url)).await.map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::{fetch, normalize};

    #[test]
    fn errors_do_not_show_the_link() {
        let e = fetch("http://127.0.0.1:1/ical/GEHEIM/basic.ics").unwrap_err();
        assert!(e.starts_with("Kalender nicht erreichbar") && !e.contains("GEHEIM"), "{e}");
    }

    #[test]
    fn links() {
        assert_eq!(normalize("webcal://p01.icloud.com/x").unwrap(), "https://p01.icloud.com/x");
        assert!(normalize("https://calendar.google.com/calendar/ical/abc/basic.ics").is_ok());
        assert!(normalize("http://unsicher.ch/a.ics").is_err());
        assert!(normalize("file:///etc/passwd").is_err());
    }
}
