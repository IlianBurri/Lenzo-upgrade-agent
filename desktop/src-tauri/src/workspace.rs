// Google (Gmail, Kalender, Drive) und Microsoft 365 (Outlook, Kalender, OneDrive) mit deinem eigenen App-Zugang.
// Beide erlauben keine Registrierung per Klick, deshalb trägst du einmal die Client-ID deiner App ein
// (Google: Typ «Desktop-App», dazu deren Client-Secret, das bei Desktop-Apps kein Geheimnis ist; Microsoft: nur die ID).
// Anmeldung im Browser mit PKCE, Schlüssel im Schlüsselbund. Die Werkzeuge für die Agenten stehen in wstools.rs.
use crate::oauth::{self, Saved};
use serde::Serialize;
use tauri::Url;

pub struct Provider {
    pub id: &'static str,
    authorize: &'static str,
    token: &'static str,
    scope: &'static str,
    /// Microsoft verlangt «localhost» als Rückgabe-Adresse, Google nimmt 127.0.0.1
    host: &'static str,
    path: &'static str,
    extra: &'static [(&'static str, &'static str)],
}

pub const GOOGLE: Provider = Provider {
    id: "google",
    authorize: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    scope: "openid email https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.compose https://www.googleapis.com/auth/drive.readonly",
    host: "127.0.0.1",
    path: "/callback",
    // Damit Google einen Erneuerungs-Schlüssel mitgibt
    extra: &[("access_type", "offline"), ("prompt", "consent")],
};

pub const MICROSOFT: Provider = Provider {
    id: "microsoft",
    authorize: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    token: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    scope: "offline_access openid User.Read Calendars.ReadWrite Mail.ReadWrite Files.Read",
    host: "localhost",
    path: "",
    extra: &[],
};

pub fn provider(id: &str) -> Result<&'static Provider, String> {
    match id { "google" => Ok(&GOOGLE), "microsoft" => Ok(&MICROSOFT), _ => Err("Unbekannter Anbieter.".into()) }
}

/// Eintrag im Schlüsselbund
pub fn key(p: &Provider) -> String { format!("ws-{}", p.id) }

fn id_ok(id: &str) -> bool { !id.is_empty() && id.len() <= 200 && id.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '.' | '_')) }

/// Adresse der Anmeldeseite
pub fn authorize_url(p: &Provider, client_id: &str, redirect: &str, challenge: &str, state: &str) -> Result<Url, String> {
    let mut url = Url::parse(p.authorize).map_err(|e| e.to_string())?;
    {
        let mut q = url.query_pairs_mut();
        q.append_pair("response_type", "code").append_pair("client_id", client_id).append_pair("redirect_uri", redirect)
            .append_pair("scope", p.scope).append_pair("code_challenge", challenge).append_pair("code_challenge_method", "S256").append_pair("state", state);
        for (k, v) in p.extra { q.append_pair(k, v); }
    }
    Ok(url)
}

fn connect(p: &Provider, client_id: &str, client_secret: Option<String>) -> Result<(), String> {
    if !id_ok(client_id) { return Err("Das sieht nicht nach einer Client-ID aus.".into()); }
    if p.id == "google" && client_secret.as_deref().unwrap_or("").is_empty() { return Err("Google braucht zusätzlich das Client-Secret der Desktop-App.".into()); }
    let listener = oauth::loopback()?;
    let redirect = format!("http://{}:{}{}", p.host, listener.port, p.path);
    let verifier = oauth::random(48)?;
    let state = oauth::random(24)?;
    let url = authorize_url(p, client_id, &redirect, &oauth::challenge(&verifier), &state)?;
    oauth::open_external(url.as_str())?;
    let code = oauth::wait_for_code(listener, &state)?;
    let mut form = vec![("grant_type", "authorization_code"), ("code", code.as_str()), ("redirect_uri", redirect.as_str()), ("client_id", client_id), ("code_verifier", verifier.as_str())];
    if let Some(s) = &client_secret { form.push(("client_secret", s.as_str())); }
    let v = oauth::token_request(p.token, &form)?;
    if v["refresh_token"].as_str().is_none() { return Err("Kein Erneuerungs-Schlüssel erhalten. Bitte nochmal verbinden.".into()); }
    oauth::store_key(&key(p), &Saved {
        access_token: v["access_token"].as_str().unwrap_or_default().into(),
        refresh_token: v["refresh_token"].as_str().map(String::from),
        expires_at: oauth::expires(&v),
        token_endpoint: p.token.into(),
        client_id: client_id.into(),
        client_secret,
        resource: String::new(),
    })
}

#[tauri::command]
pub async fn ws_connect(provider_id: String, client_id: String, client_secret: Option<String>) -> Result<(), String> {
    let p = provider(&provider_id)?;
    let secret = client_secret.map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
    tauri::async_runtime::spawn_blocking(move || connect(p, client_id.trim(), secret)).await.map_err(|e| e.to_string())?
}

#[derive(Serialize)]
pub struct WsStatus { google: bool, microsoft: bool }

#[tauri::command]
pub fn ws_status() -> WsStatus {
    WsStatus { google: oauth::load_key(&key(&GOOGLE)).is_some(), microsoft: oauth::load_key(&key(&MICROSOFT)).is_some() }
}

#[tauri::command]
pub fn ws_disconnect(provider_id: String) -> Result<(), String> {
    let p = provider(&provider_id)?;
    match crate::keys::entry(&key(p))?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

/// Pfad dieser App: Claude Code startet sie im Werkzeug-Modus (--mcp google|microsoft)
#[tauri::command]
pub fn self_exe() -> Result<String, String> {
    std::env::current_exe().map(|p| p.to_string_lossy().into_owned()).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_login_urls() {
        let u = authorize_url(&GOOGLE, "123-abc.apps.googleusercontent.com", "http://127.0.0.1:5000/callback", "CH", "ST").unwrap();
        let q: std::collections::HashMap<_, _> = u.query_pairs().into_owned().collect();
        assert_eq!(q["access_type"], "offline");
        assert_eq!(q["code_challenge_method"], "S256");
        assert!(q["scope"].contains("gmail.compose") && !q["scope"].contains("gmail.send"));
        let m = authorize_url(&MICROSOFT, "11111111-2222-3333-4444-555555555555", "http://localhost:5000", "CH", "ST").unwrap();
        assert!(m.as_str().starts_with("https://login.microsoftonline.com/common/"));
        assert!(!m.query_pairs().any(|(_, v)| v.contains("Mail.Send")));
        assert!(provider("x").is_err());
        assert!(!id_ok("a b"));
    }
}
