// Eine Mitteilung fürs gesperrte Handy abschicken (webPush.ts verschlüsselt sie). Die Adresse kommt vom Handy, darum geht
// sie nur an die bekannten Dienste der Browser: sonst könnte Lenzo jede beliebige Adresse aufrufen, auch im eigenen Netz.
use std::time::Duration;
use tauri::Url;

fn known(u: &Url) -> bool {
    if u.scheme() != "https" || u.port().is_some() || !u.username().is_empty() { return false; }
    let h = u.host_str().unwrap_or("");
    ["fcm.googleapis.com", "updates.push.services.mozilla.com"].contains(&h) || [".push.apple.com", ".notify.windows.com", ".push.services.mozilla.com"].iter().any(|e| h.ends_with(e))
}

/// Gibt den Status des Dienstes zurück. 404 und 410 heissen: das Handy hat Mitteilungen abgeschaltet.
#[tauri::command]
pub async fn push_send(endpoint: String, auth: String, body: String) -> Result<u16, String> {
    // Der Netzaufruf blockiert: auf einem eigenen Faden, sonst bricht er in Tauris Laufzeit ab
    tauri::async_runtime::spawn_blocking(move || send(&endpoint, &auth, &body)).await.map_err(|e| e.to_string())?
}

fn send(endpoint: &str, auth: &str, body: &str) -> Result<u16, String> {
    let url = Url::parse(endpoint).map_err(|e| e.to_string())?;
    #[cfg(debug_assertions)]
    let test = std::env::var("LENZO_TEST_PUSH").is_ok_and(|b| endpoint.starts_with(&b));
    #[cfg(not(debug_assertions))]
    let test = false;
    if !test && !known(&url) { return Err("Diesen Dienst für Mitteilungen kennt Lenzo nicht.".into()); }
    if body.len() > 6000 || auth.chars().any(|c| c.is_control()) { return Err("Zu gross.".into()); }
    let data = crate::wstools::b64url_decode(body);
    let r = reqwest::blocking::Client::builder().timeout(Duration::from_secs(20)).redirect(reqwest::redirect::Policy::none()).build().map_err(|e| e.to_string())?
        .post(url).header("Authorization", auth).header("Content-Encoding", "aes128gcm").header("Content-Type", "application/octet-stream")
        .header("TTL", "43200").header("Urgency", "high").body(data).send().map_err(|e| e.without_url().to_string())?;
    Ok(r.status().as_u16())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_push_services_of_the_browsers() {
        let ok = |u: &str| known(&Url::parse(u).unwrap());
        for u in ["https://fcm.googleapis.com/fcm/send/x", "https://web.push.apple.com/abc", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://wns2-par02p.notify.windows.com/w/?token=x"] { assert!(ok(u), "{u}"); }
        for u in ["http://fcm.googleapis.com/x", "https://192.168.1.1/x", "https://localhost/x", "https://push.apple.com.boese.example/x", "https://boese-push.apple.com.example/", "https://fcm.googleapis.com:8443/x", "https://a@fcm.googleapis.com/x"] { assert!(!ok(u), "{u}"); }
    }
}
