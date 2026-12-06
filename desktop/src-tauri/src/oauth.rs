// Anmeldung bei MCP-Servern im Netz (Notion, Linear, Sentry …) nach dem MCP-Standard:
// Server fragt nach Anmeldung (401) → Anmelde-Server finden → Lenzo dort als App registrieren (Dynamic Client Registration)
// → dein Browser öffnet die Anmeldung (PKCE) → die Antwort kommt an einen kurzen Empfänger auf 127.0.0.1
// → Schlüssel holen und im Schlüsselbund ablegen. Läuft er ab, erneuert Lenzo ihn vor dem nächsten Chat.
use crate::keys;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    io::{Read, Write},
    net::TcpListener,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Url};

const UA: &str = "Lenzo-Desktop";
const WAIT: Duration = Duration::from_secs(300);

#[derive(Serialize, Deserialize, Clone)]
pub(crate) struct Saved {
    pub access_token: String,
    #[serde(default)]
    pub refresh_token: Option<String>,
    /// Sekunden seit 1970, 0 = unbekannt
    #[serde(default)]
    pub expires_at: u64,
    pub token_endpoint: String,
    pub client_id: String,
    #[serde(default)]
    pub client_secret: Option<String>,
    /// MCP-Adresse (Pflicht beim MCP-Standard), leer bei Google und Microsoft
    #[serde(default)]
    pub resource: String,
}

fn now() -> u64 { SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0) }
fn key_name(server: &str) -> String { format!("mcp-{server}") }
fn http() -> reqwest::blocking::Client {
    reqwest::blocking::Client::builder().timeout(Duration::from_secs(20)).user_agent(UA).build().unwrap_or_default()
}

/// Base64 ohne Polsterung, URL-tauglich (für PKCE und state)
pub fn b64url(bytes: &[u8]) -> String {
    crate::git::b64(bytes).replace('+', "-").replace('/', "_").trim_end_matches('=').to_string()
}
pub(crate) fn random(n: usize) -> Result<String, String> {
    let mut buf = vec![0u8; n];
    getrandom::getrandom(&mut buf).map_err(|e| e.to_string())?;
    Ok(b64url(&buf))
}
pub fn challenge(verifier: &str) -> String { b64url(&Sha256::digest(verifier.as_bytes())) }

/// Wert aus «WWW-Authenticate: Bearer resource_metadata="…"»
pub fn header_param(header: &str, name: &str) -> Option<String> {
    let i = header.find(&format!("{name}=\""))? + name.len() + 2;
    Some(header[i..].split('"').next()?.to_string())
}

/// Wo die Beschreibung eines Anmelde-Servers liegt (mit und ohne Pfad, OAuth und OpenID)
pub fn metadata_urls(issuer: &str) -> Vec<String> {
    let Ok(u) = Url::parse(issuer) else { return vec![] };
    let origin = u.origin().ascii_serialization();
    let path = u.path().trim_end_matches('/');
    let mut out = vec![];
    if !path.is_empty() {
        out.push(format!("{origin}/.well-known/oauth-authorization-server{path}"));
        out.push(format!("{origin}/.well-known/openid-configuration{path}"));
        out.push(format!("{issuer}/.well-known/openid-configuration"));
    }
    out.push(format!("{origin}/.well-known/oauth-authorization-server"));
    out.push(format!("{origin}/.well-known/openid-configuration"));
    out
}

struct AuthServer { authorize: String, token: String, register: String, scope: Option<String> }

fn get_json(url: &str) -> Option<Value> {
    let r = http().get(url).header("Accept", "application/json").send().ok()?;
    if !r.status().is_success() { return None; }
    r.json().ok()
}

fn discover(mcp_url: &str) -> Result<AuthServer, String> {
    let u = Url::parse(mcp_url).map_err(|_| "Ungültige Adresse.".to_string())?;
    // 1. Ohne Anmeldung anklopfen: der Server sagt, wo seine Beschreibung liegt
    let probe = http().post(mcp_url).header("Accept", "application/json, text/event-stream")
        .json(&json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize", "params": { "protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": { "name": "Lenzo", "version": "0.1" } } }))
        .send().map_err(|e| format!("Server nicht erreichbar: {e}"))?;
    if probe.status().is_success() { return Err("Dieser Server braucht keine Anmeldung.".into()); }
    let www = probe.headers().get("www-authenticate").and_then(|v| v.to_str().ok()).unwrap_or("").to_string();
    let mut scope = header_param(&www, "scope");
    // 2. Beschreibung der Ressource: welcher Anmelde-Server zuständig ist
    let resource_meta = header_param(&www, "resource_metadata")
        .and_then(|m| get_json(&m))
        .or_else(|| get_json(&format!("{}/.well-known/oauth-protected-resource{}", u.origin().ascii_serialization(), u.path().trim_end_matches('/'))))
        .or_else(|| get_json(&format!("{}/.well-known/oauth-protected-resource", u.origin().ascii_serialization())));
    let issuer = resource_meta.as_ref().and_then(|m| m["authorization_servers"][0].as_str().map(String::from)).unwrap_or_else(|| u.origin().ascii_serialization());
    if scope.is_none() {
        scope = resource_meta.as_ref().and_then(|m| m["scopes_supported"].as_array())
            .map(|a| a.iter().filter_map(|s| s.as_str()).collect::<Vec<_>>().join(" ")).filter(|s| !s.is_empty());
    }
    // 3. Beschreibung des Anmelde-Servers
    let meta = metadata_urls(&issuer).iter().find_map(|m| get_json(m)).ok_or("Der Anmelde-Server beschreibt sich nicht (keine OAuth-Metadaten).")?;
    let field = |k: &str| meta[k].as_str().map(String::from);
    Ok(AuthServer {
        authorize: field("authorization_endpoint").ok_or("Keine Anmeldeseite angegeben.")?,
        token: field("token_endpoint").ok_or("Keine Schlüsselstelle angegeben.")?,
        register: field("registration_endpoint").ok_or("Dieser Dienst erlaubt keine Anmeldung per Klick (keine App-Registrierung). Er lässt sich nur mit einem eigenen Schlüssel verbinden.")?,
        scope,
    })
}

/// Öffnet eine https-Adresse im Standard-Browser des Systems
pub(crate) fn open_external(url: &str) -> Result<(), String> {
    if !url.starts_with("https://") { return Err("Nur https-Adressen.".into()); }
    #[cfg(target_os = "linux")]
    let r = std::process::Command::new("xdg-open").arg(url).spawn();
    #[cfg(target_os = "macos")]
    let r = std::process::Command::new("open").arg(url).spawn();
    #[cfg(target_os = "windows")]
    let r = std::process::Command::new("rundll32").args(["url.dll,FileProtocolHandler", url]).spawn();
    r.map(|_| ()).map_err(|e| format!("Browser konnte nicht geöffnet werden: {e}"))
}

/// Link aus der Oberfläche im Standard-Browser öffnen (z. B. die Nennung unter «Über Lenzo»), nur https
#[tauri::command]
pub fn open_link(url: String) -> Result<(), String> { open_external(&url) }

/// Kurzer Empfänger für die Antwort der Anmeldung: 127.0.0.1 und, wenn möglich, [::1] auf demselben Port
/// (Microsoft verlangt «localhost», das der Browser auch als IPv6 auflösen kann).
pub(crate) struct Loopback { v4: TcpListener, v6: Option<TcpListener>, pub port: u16 }

pub(crate) fn loopback() -> Result<Loopback, String> {
    let v4 = TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    let port = v4.local_addr().map_err(|e| e.to_string())?.port();
    let v6 = TcpListener::bind(("::1", port)).ok();
    for l in std::iter::once(&v4).chain(v6.iter()) { l.set_nonblocking(true).map_err(|e| e.to_string())?; }
    Ok(Loopback { v4, v6, port })
}

/// Wartet auf GET /callback?code=…&state=… (oder / bei Microsoft) und antwortet mit einer kurzen Seite
pub(crate) fn wait_for_code(listener: Loopback, state: &str) -> Result<String, String> {
    let start = Instant::now();
    loop {
        if start.elapsed() > WAIT { return Err("Die Anmeldung hat zu lange gedauert. Bitte nochmal.".into()); }
        let accepted = std::iter::once(&listener.v4).chain(listener.v6.iter()).find_map(|l| match l.accept() {
            Ok(s) => Some(Ok(s)),
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => None,
            Err(e) => Some(Err(e)),
        });
        let (mut stream, _) = match accepted {
            Some(Ok(s)) => s,
            Some(Err(e)) => return Err(e.to_string()),
            None => { std::thread::sleep(Duration::from_millis(200)); continue; }
        };
        let _ = stream.set_nonblocking(false);
        let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
        let mut buf = [0u8; 4096];
        let n = stream.read(&mut buf).unwrap_or(0);
        let req = String::from_utf8_lossy(&buf[..n]);
        let path = req.lines().next().and_then(|l| l.split_whitespace().nth(1)).unwrap_or("");
        let Ok(u) = Url::parse(&format!("http://127.0.0.1{path}")) else { continue };
        if u.path() != "/callback" && u.path() != "/" { let _ = stream.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n"); continue; }
        let q: std::collections::HashMap<_, _> = u.query_pairs().into_owned().collect();
        let (ok, text) = match (q.get("state"), q.get("code"), q.get("error")) {
            (Some(s), Some(code), _) if s == state => (Some(code.clone()), "Verbunden. Du kannst dieses Fenster schliessen und zu Lenzo zurück."),
            (_, _, Some(_)) => (None, "Die Anmeldung wurde abgebrochen. Du kannst dieses Fenster schliessen."),
            _ => (None, "Diese Antwort passt nicht zur Anmeldung von Lenzo."),
        };
        let body = format!("<!doctype html><meta charset=utf-8><title>Lenzo</title><body style=\"font:16px system-ui;padding:40px\"><p>{text}</p>");
        let _ = stream.write_all(format!("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len()).as_bytes());
        return ok.ok_or_else(|| match q.get("error_description").or(q.get("error")) { Some(e) => format!("Abgebrochen: {e}"), None => text.to_string() });
    }
}

fn store(server: &str, s: &Saved) -> Result<(), String> { store_key(&key_name(server), s) }
fn load(server: &str) -> Option<Saved> { load_key(&key_name(server)) }
pub(crate) fn store_key(key: &str, s: &Saved) -> Result<(), String> {
    keys::entry(key)?.set_password(&serde_json::to_string(s).map_err(|e| e.to_string())?).map_err(|e| format!("Schlüssel konnte nicht gespeichert werden: {e}"))
}
pub(crate) fn load_key(key: &str) -> Option<Saved> { serde_json::from_str(&keys::get(key).ok()??).ok() }

pub(crate) fn token_request(endpoint: &str, form: &[(&str, &str)]) -> Result<Value, String> {
    let r = http().post(endpoint).header("Accept", "application/json").form(form).send().map_err(|e| format!("Schlüsselstelle nicht erreichbar: {e}"))?;
    let ok = r.status().is_success();
    let v: Value = r.json().unwrap_or(Value::Null);
    if ok && v["access_token"].is_string() { Ok(v) } else {
        Err(format!("Kein Schlüssel erhalten: {}", v["error_description"].as_str().or(v["error"].as_str()).unwrap_or("unbekannter Fehler")))
    }
}

pub(crate) fn expires(v: &Value) -> u64 { v["expires_in"].as_u64().map(|s| now() + s).unwrap_or(0) }

/// Ganze Anmeldung für einen Server
fn connect(server: &str, mcp_url: &str) -> Result<(), String> {
    let auth = discover(mcp_url)?;
    let listener = loopback()?;
    let redirect = format!("http://127.0.0.1:{}/callback", listener.port);
    // Lenzo als App beim Dienst registrieren (für diese Anmeldung)
    let reg = http().post(&auth.register).header("Accept", "application/json")
        .json(&json!({ "client_name": "Lenzo", "redirect_uris": [redirect], "grant_types": ["authorization_code", "refresh_token"], "response_types": ["code"], "token_endpoint_auth_method": "none" }))
        .send().map_err(|e| format!("Registrierung nicht erreichbar: {e}"))?;
    let reg: Value = reg.json().map_err(|e| e.to_string())?;
    let client_id = reg["client_id"].as_str().ok_or_else(|| format!("Registrierung abgelehnt: {}", reg["error_description"].as_str().or(reg["error"].as_str()).unwrap_or("?")))?.to_string();
    let client_secret = reg["client_secret"].as_str().map(String::from);
    let verifier = random(48)?;
    let state = random(24)?;
    let mut url = Url::parse(&auth.authorize).map_err(|_| "Ungültige Anmeldeseite.".to_string())?;
    {
        let mut q = url.query_pairs_mut();
        q.append_pair("response_type", "code").append_pair("client_id", &client_id).append_pair("redirect_uri", &redirect)
            .append_pair("code_challenge", &challenge(&verifier)).append_pair("code_challenge_method", "S256")
            .append_pair("state", &state).append_pair("resource", mcp_url);
        if let Some(s) = &auth.scope { q.append_pair("scope", s); }
    }
    open_external(url.as_str())?;
    let code = wait_for_code(listener, &state)?;
    let mut form = vec![("grant_type", "authorization_code"), ("code", code.as_str()), ("redirect_uri", redirect.as_str()), ("client_id", client_id.as_str()), ("code_verifier", verifier.as_str()), ("resource", mcp_url)];
    if let Some(s) = &client_secret { form.push(("client_secret", s.as_str())); }
    let v = token_request(&auth.token, &form)?;
    store(server, &Saved {
        access_token: v["access_token"].as_str().unwrap_or_default().into(),
        refresh_token: v["refresh_token"].as_str().map(String::from),
        expires_at: expires(&v),
        token_endpoint: auth.token,
        client_id,
        client_secret,
        resource: mcp_url.into(),
    })
}

/// Gültiger Schlüssel für einen verbundenen Server, bei Bedarf erneuert. None = nicht (mehr) verbunden.
pub fn ensure_token(server: &str) -> Option<String> { ensure_token_key(&key_name(server)) }

/// Wie ensure_token, aber für einen beliebigen Eintrag im Schlüsselbund (auch Google und Microsoft)
pub(crate) fn ensure_token_key(key: &str) -> Option<String> {
    let mut s = load_key(key)?;
    if s.expires_at == 0 || s.expires_at > now() + 60 { return Some(s.access_token); }
    let refresh = s.refresh_token.clone()?;
    let mut form = vec![("grant_type", "refresh_token"), ("refresh_token", refresh.as_str()), ("client_id", s.client_id.as_str())];
    if !s.resource.is_empty() { form.push(("resource", s.resource.as_str())); }
    if let Some(sec) = &s.client_secret { form.push(("client_secret", sec.as_str())); }
    let v = token_request(&s.token_endpoint, &form).ok()?;
    s.access_token = v["access_token"].as_str()?.into();
    if let Some(r) = v["refresh_token"].as_str() { s.refresh_token = Some(r.into()); }
    s.expires_at = expires(&v);
    store_key(key, &s).ok()?;
    Some(s.access_token)
}

#[tauri::command]
pub async fn mcp_oauth_connect(app: AppHandle, name: String) -> Result<(), String> {
    let server = crate::mcp::load(&app).into_iter().find(|s| s.name == name).ok_or("Diesen Server gibt es nicht (erst speichern).")?;
    if server.kind != "http" || !server.url.starts_with("https://") { return Err("Anmelden geht nur bei Servern mit https-Adresse.".into()); }
    let url = server.url.trim().to_string();
    tauri::async_runtime::spawn_blocking(move || connect(&name, &url)).await.map_err(|e| e.to_string())?
}

/// Welche der genannten Server verbunden sind
#[tauri::command]
pub fn mcp_oauth_status(names: Vec<String>) -> Vec<String> {
    names.into_iter().filter(|n| load(n).is_some()).collect()
}

#[tauri::command]
pub fn mcp_oauth_disconnect(name: String) -> Result<(), String> {
    match keys::entry(&key_name(&name))?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pkce_like_rfc7636() {
        // Beispiel aus RFC 7636, Anhang B
        assert_eq!(challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
        assert_eq!(random(32).unwrap().len(), 43);
    }

    #[test]
    fn reads_headers_and_metadata_urls() {
        let h = r#"Bearer realm="OAuth", resource_metadata="https://mcp.notion.com/.well-known/oauth-protected-resource/mcp", scope="default""#;
        assert_eq!(header_param(h, "resource_metadata").as_deref(), Some("https://mcp.notion.com/.well-known/oauth-protected-resource/mcp"));
        assert_eq!(header_param(h, "scope").as_deref(), Some("default"));
        assert_eq!(header_param(h, "fehlt"), None);
        let urls = metadata_urls("https://access.stripe.com/mcp");
        assert_eq!(urls[0], "https://access.stripe.com/.well-known/oauth-authorization-server/mcp");
        assert_eq!(metadata_urls("https://mcp.linear.app")[0], "https://mcp.linear.app/.well-known/oauth-authorization-server");
    }
}

#[cfg(test)]
mod live {
    /// Nur von Hand: cargo test live_discover -- --ignored (braucht Internet)
    #[test]
    #[ignore]
    fn live_discover() {
        for u in ["https://mcp.notion.com/mcp", "https://mcp.linear.app/mcp", "https://mcp.sentry.dev/mcp", "https://mcp.supabase.com/mcp", "https://mcp.stripe.com", "https://mcp.atlassian.com/v1/mcp", "https://mcp.vercel.com"] {
            match super::discover(u) {
                Ok(a) => println!("OK  {u}\n    {}\n    {}\n    scope={:?}", a.authorize, a.register, a.scope),
                Err(e) => println!("ERR {u}: {e}"),
            }
        }
    }
}
