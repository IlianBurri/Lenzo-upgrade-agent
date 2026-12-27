// Lenzo als kleiner MCP-Server für Google und Microsoft 365. Claude Code startet die App mit «--mcp google» oder
// «--mcp microsoft» und spricht über stdin/stdout (eine JSON-RPC-Nachricht pro Zeile). Kein Fenster, keine Oberfläche.
// Werkzeuge: Kalender ansehen und Termine eintragen, Mail suchen und lesen, Entwürfe schreiben (nie selbst senden),
// Dateien suchen und lesen. Ob ein Agent sie ohne Rückfrage benutzt, entscheiden seine Rechte in Lenzo.
use crate::{oauth, workspace};
use serde_json::{json, Value};
use std::io::{BufRead, Write};
use std::time::Duration;

const MAX_TEXT: usize = 60_000;

// ------------------------------------------------------------ Hilfen (getestet)

/// Betreff mit Umlauten für E-Mail-Köpfe (RFC 2047)
pub fn encode_header(s: &str) -> String {
    if s.is_ascii() { s.to_string() } else { format!("=?UTF-8?B?{}?=", crate::git::b64(s.as_bytes())) }
}

/// Eine E-Mail im Rohformat für einen Gmail-Entwurf
pub fn raw_email(to: &str, subject: &str, body: &str) -> String {
    format!("To: {to}\r\nSubject: {}\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n{}", encode_header(subject), crate::git::b64(body.as_bytes()))
}

pub fn b64url_decode(s: &str) -> Vec<u8> {
    let val = |c: u8| match c { b'A'..=b'Z' => Some(c - b'A'), b'a'..=b'z' => Some(c - b'a' + 26), b'0'..=b'9' => Some(c - b'0' + 52), b'-' | b'+' => Some(62), b'_' | b'/' => Some(63), _ => None };
    let bits: Vec<u8> = s.bytes().filter_map(val).collect();
    let mut out = Vec::with_capacity(bits.len() * 3 / 4);
    for chunk in bits.chunks(4) {
        let n = chunk.iter().enumerate().fold(0u32, |acc, (i, &b)| acc | (b as u32) << (18 - 6 * i));
        out.push((n >> 16) as u8);
        if chunk.len() > 2 { out.push((n >> 8) as u8); }
        if chunk.len() > 3 { out.push(n as u8); }
    }
    out
}

/// Text einer Gmail-Nachricht: zuerst text/plain, sonst text/html ohne Tags
pub fn gmail_text(payload: &Value) -> String {
    fn find(p: &Value, mime: &str) -> Option<String> {
        if p["mimeType"] == mime {
            if let Some(d) = p["body"]["data"].as_str() { return Some(String::from_utf8_lossy(&b64url_decode(d)).into_owned()); }
        }
        p["parts"].as_array()?.iter().find_map(|c| find(c, mime))
    }
    find(payload, "text/plain").or_else(|| find(payload, "text/html").map(|h| crate::reader::html_to_text(&h).1)).unwrap_or_default()
}

/// Suchbegriff für die Drive-Abfrage (einfache Anführungszeichen maskieren)
pub fn drive_query(q: &str) -> String {
    format!("fullText contains '{}' and trashed = false", q.replace('\\', "\\\\").replace('\'', "\\'"))
}

fn cut(mut s: String) -> String { if s.len() > MAX_TEXT { s.truncate(s.floor_char_boundary(MAX_TEXT)); s.push_str("\n…"); } s }
fn arg<'a>(a: &'a Value, k: &str) -> Result<&'a str, String> { a[k].as_str().filter(|s| !s.trim().is_empty()).ok_or_else(|| format!("«{k}» fehlt.")) }
fn enc(s: &str) -> String { tauri::Url::parse("http://x/").map(|mut u| { u.query_pairs_mut().append_pair("q", s); u.query().unwrap_or("").trim_start_matches("q=").to_string() }).unwrap_or_default() }

// ------------------------------------------------------------ Werkzeug-Liste

fn tool(name: &str, description: &str, props: Value, required: &[&str]) -> Value {
    json!({ "name": name, "description": description, "inputSchema": { "type": "object", "properties": props, "required": required } })
}

pub fn tools(provider: &str) -> Vec<Value> {
    let days = json!({ "days": { "type": "integer", "description": "Wie viele Tage ab heute (Standard 7)" } });
    let event = json!({
        "title": { "type": "string" }, "start": { "type": "string", "description": "ISO 8601, z. B. 2026-11-20T14:00:00+01:00, oder 2026-11-20 für ganztägig" },
        "end": { "type": "string", "description": "wie start" }, "location": { "type": "string" }, "description": { "type": "string" }
    });
    let search = json!({ "query": { "type": "string" }, "max": { "type": "integer", "description": "höchstens so viele (Standard 10)" } });
    let id = json!({ "id": { "type": "string" } });
    let draft = json!({ "to": { "type": "string" }, "subject": { "type": "string" }, "body": { "type": "string" } });
    let (cal, mail, files, mail_hint) = if provider == "google" {
        ("Google Kalender", "Gmail", "Google Drive", "Gmail-Suchsyntax, z. B. from:anna newer_than:7d")
    } else {
        ("Outlook-Kalender", "Outlook", "OneDrive", "Suchbegriffe, z. B. Rechnung November")
    };
    vec![
        tool("calendar_list", &format!("Termine aus {cal} der nächsten Tage."), days, &[]),
        tool("calendar_create", &format!("Neuen Termin in {cal} eintragen."), event, &["title", "start", "end"]),
        tool("mail_search", &format!("E-Mails in {mail} suchen ({mail_hint}). Gibt ID, Absender, Betreff, Datum und Vorschau."), search.clone(), &["query"]),
        tool("mail_read", &format!("Eine E-Mail aus {mail} ganz lesen."), id.clone(), &["id"]),
        tool("mail_draft", &format!("Einen Entwurf in {mail} anlegen. Gesendet wird nichts, der Nutzer prüft und sendet selbst."), draft, &["to", "subject", "body"]),
        tool("files_search", &format!("Dateien in {files} suchen."), search, &["query"]),
        tool("files_read", &format!("Text einer Datei aus {files} lesen (Dokumente, Tabellen als Text)."), id, &["id"]),
    ]
}

// ------------------------------------------------------------ Aufrufe

struct Api { token: String, client: reqwest::blocking::Client }

impl Api {
    fn new(provider: &str) -> Result<Self, String> {
        let p = workspace::provider(provider)?;
        let token = oauth::ensure_token_key(&workspace::key(p)).ok_or("Nicht verbunden. In Lenzo unter Einstellungen → Verbindungen anmelden.")?;
        Ok(Api { token, client: reqwest::blocking::Client::builder().timeout(Duration::from_secs(30)).build().map_err(|e| e.to_string())? })
    }
    fn send(&self, req: reqwest::blocking::RequestBuilder) -> Result<Value, String> {
        let r = req.bearer_auth(&self.token).send().map_err(|e| format!("Dienst nicht erreichbar: {e}"))?;
        let status = r.status();
        let v: Value = r.json().unwrap_or(Value::Null);
        if status.is_success() { Ok(v) } else {
            Err(format!("Fehler {status}: {}", v["error"]["message"].as_str().or(v["error_description"].as_str()).unwrap_or("unbekannt")))
        }
    }
    fn get(&self, url: &str) -> Result<Value, String> { self.send(self.client.get(url)) }
    fn text(&self, url: &str) -> Result<String, String> {
        let r = self.client.get(url).bearer_auth(&self.token).send().map_err(|e| e.to_string())?;
        if !r.status().is_success() { return Err(format!("Fehler {}", r.status())); }
        r.text().map(cut).map_err(|e| e.to_string())
    }
}

fn days(a: &Value) -> i64 { a["days"].as_i64().unwrap_or(7).clamp(1, 60) }
fn max(a: &Value) -> i64 { a["max"].as_i64().unwrap_or(10).clamp(1, 25) }
fn iso_now_plus(days: i64) -> (String, String) {
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0);
    let fmt = |t: i64| {
        let (d, s) = (t.div_euclid(86_400), t.rem_euclid(86_400));
        // Tage seit 1970 → Datum (Algorithmus von Howard Hinnant)
        let z = d + 719_468;
        let era = z.div_euclid(146_097);
        let doe = z - era * 146_097;
        let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
        let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
        let mp = (5 * doy + 2) / 153;
        let day = doy - (153 * mp + 2) / 5 + 1;
        let month = if mp < 10 { mp + 3 } else { mp - 9 };
        let year = yoe + era * 400 + if month <= 2 { 1 } else { 0 };
        format!("{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}Z", s / 3600, s % 3600 / 60, s % 60)
    };
    (fmt(now), fmt(now + days * 86_400))
}
fn event_time(v: &str) -> Value {
    if v.len() == 10 { json!({ "date": v }) } else { json!({ "dateTime": v }) }
}

fn google(name: &str, a: &Value) -> Result<String, String> {
    let api = Api::new("google")?;
    const CAL: &str = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
    const GM: &str = "https://gmail.googleapis.com/gmail/v1/users/me";
    match name {
        "calendar_list" => {
            let (from, to) = iso_now_plus(days(a));
            let v = api.get(&format!("{CAL}?timeMin={from}&timeMax={to}&singleEvents=true&orderBy=startTime&maxResults=100"))?;
            let rows: Vec<String> = v["items"].as_array().cloned().unwrap_or_default().iter().map(|e| {
                let s = e["start"]["dateTime"].as_str().or(e["start"]["date"].as_str()).unwrap_or("?");
                let en = e["end"]["dateTime"].as_str().or(e["end"]["date"].as_str()).unwrap_or("?");
                format!("- {s} bis {en}: {}{} [id {}]", e["summary"].as_str().unwrap_or("(ohne Titel)"), e["location"].as_str().map(|l| format!(" ({l})")).unwrap_or_default(), e["id"].as_str().unwrap_or(""))
            }).collect();
            Ok(if rows.is_empty() { "Keine Termine.".into() } else { rows.join("\n") })
        }
        "calendar_create" => {
            let body = json!({ "summary": arg(a, "title")?, "start": event_time(arg(a, "start")?), "end": event_time(arg(a, "end")?), "location": a["location"], "description": a["description"] });
            let v = api.send(api.client.post(CAL).json(&body))?;
            Ok(format!("Termin eingetragen: {}", v["htmlLink"].as_str().unwrap_or("")))
        }
        "mail_search" => {
            let v = api.get(&format!("{GM}/messages?q={}&maxResults={}", enc(arg(a, "query")?), max(a)))?;
            let mut rows = vec![];
            for m in v["messages"].as_array().cloned().unwrap_or_default() {
                let id = m["id"].as_str().unwrap_or("");
                let d = api.get(&format!("{GM}/messages/{id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date"))?;
                let h = |n: &str| d["payload"]["headers"].as_array().and_then(|hs| hs.iter().find(|x| x["name"] == n)).and_then(|x| x["value"].as_str()).unwrap_or("").to_string();
                rows.push(format!("- [id {id}] {} | {} | {}\n  {}", h("Date"), h("From"), h("Subject"), d["snippet"].as_str().unwrap_or("")));
            }
            Ok(if rows.is_empty() { "Keine E-Mails gefunden.".into() } else { rows.join("\n") })
        }
        "mail_read" => {
            let d = api.get(&format!("{GM}/messages/{}?format=full", enc(arg(a, "id")?)))?;
            let h = |n: &str| d["payload"]["headers"].as_array().and_then(|hs| hs.iter().find(|x| x["name"] == n)).and_then(|x| x["value"].as_str()).unwrap_or("").to_string();
            Ok(cut(format!("Von: {}\nAn: {}\nDatum: {}\nBetreff: {}\n\n{}", h("From"), h("To"), h("Date"), h("Subject"), gmail_text(&d["payload"]))))
        }
        "mail_draft" => {
            let raw = oauth::b64url(raw_email(arg(a, "to")?, arg(a, "subject")?, arg(a, "body")?).as_bytes());
            api.send(api.client.post(format!("{GM}/drafts")).json(&json!({ "message": { "raw": raw } })))?;
            Ok("Entwurf angelegt. Er liegt in Gmail unter «Entwürfe», gesendet ist nichts.".into())
        }
        "files_search" => {
            let v = api.get(&format!("https://www.googleapis.com/drive/v3/files?q={}&pageSize={}&fields=files(id,name,mimeType,modifiedTime)", enc(&drive_query(arg(a, "query")?)), max(a)))?;
            let rows: Vec<String> = v["files"].as_array().cloned().unwrap_or_default().iter()
                .map(|f| format!("- [id {}] {} ({}, geändert {})", f["id"].as_str().unwrap_or(""), f["name"].as_str().unwrap_or(""), f["mimeType"].as_str().unwrap_or(""), f["modifiedTime"].as_str().unwrap_or(""))).collect();
            Ok(if rows.is_empty() { "Keine Dateien gefunden.".into() } else { rows.join("\n") })
        }
        "files_read" => {
            let id = enc(arg(a, "id")?);
            let meta = api.get(&format!("https://www.googleapis.com/drive/v3/files/{id}?fields=name,mimeType"))?;
            let mime = meta["mimeType"].as_str().unwrap_or("");
            let export = match mime {
                "application/vnd.google-apps.document" | "application/vnd.google-apps.presentation" => Some("text/plain"),
                "application/vnd.google-apps.spreadsheet" => Some("text/csv"),
                _ => None,
            };
            let text = match export {
                Some(t) => api.text(&format!("https://www.googleapis.com/drive/v3/files/{id}/export?mimeType={}", enc(t)))?,
                None if mime.starts_with("text/") || mime.contains("json") || mime.contains("xml") => api.text(&format!("https://www.googleapis.com/drive/v3/files/{id}?alt=media"))?,
                None => return Err(format!("«{}» ist keine Textdatei ({mime}).", meta["name"].as_str().unwrap_or(""))),
            };
            Ok(format!("{}\n\n{text}", meta["name"].as_str().unwrap_or("")))
        }
        _ => Err(format!("Unbekanntes Werkzeug: {name}")),
    }
}

fn microsoft(name: &str, a: &Value) -> Result<String, String> {
    let api = Api::new("microsoft")?;
    const G: &str = "https://graph.microsoft.com/v1.0/me";
    match name {
        "calendar_list" => {
            let (from, to) = iso_now_plus(days(a));
            let v = api.get(&format!("{G}/calendarView?startDateTime={from}&endDateTime={to}&$orderby=start/dateTime&$top=100&$select=subject,start,end,location,id"))?;
            let rows: Vec<String> = v["value"].as_array().cloned().unwrap_or_default().iter().map(|e| {
                format!("- {} bis {} (UTC): {}{} [id {}]", e["start"]["dateTime"].as_str().unwrap_or("?"), e["end"]["dateTime"].as_str().unwrap_or("?"), e["subject"].as_str().unwrap_or("(ohne Titel)"),
                    e["location"]["displayName"].as_str().filter(|l| !l.is_empty()).map(|l| format!(" ({l})")).unwrap_or_default(), e["id"].as_str().unwrap_or(""))
            }).collect();
            Ok(if rows.is_empty() { "Keine Termine.".into() } else { rows.join("\n") })
        }
        "calendar_create" => {
            let (start, end) = (arg(a, "start")?, arg(a, "end")?);
            let all_day = start.len() == 10;
            let t = |v: &str| if all_day { json!({ "dateTime": format!("{v}T00:00:00"), "timeZone": "UTC" }) } else { json!({ "dateTime": v, "timeZone": "UTC" }) };
            let body = json!({ "subject": arg(a, "title")?, "start": t(start), "end": t(end), "isAllDay": all_day,
                "location": { "displayName": a["location"].as_str().unwrap_or("") }, "body": { "contentType": "Text", "content": a["description"].as_str().unwrap_or("") } });
            let v = api.send(api.client.post(format!("{G}/events")).json(&body))?;
            Ok(format!("Termin eingetragen: {}", v["webLink"].as_str().unwrap_or("")))
        }
        "mail_search" => {
            let v = api.send(api.client.get(format!("{G}/messages?$search=\"{}\"&$top={}&$select=id,subject,from,receivedDateTime,bodyPreview", enc(arg(a, "query")?), max(a))).header("ConsistencyLevel", "eventual"))?;
            let rows: Vec<String> = v["value"].as_array().cloned().unwrap_or_default().iter().map(|m| format!("- [id {}] {} | {} | {}\n  {}",
                m["id"].as_str().unwrap_or(""), m["receivedDateTime"].as_str().unwrap_or(""), m["from"]["emailAddress"]["address"].as_str().unwrap_or(""), m["subject"].as_str().unwrap_or(""), m["bodyPreview"].as_str().unwrap_or(""))).collect();
            Ok(if rows.is_empty() { "Keine E-Mails gefunden.".into() } else { rows.join("\n") })
        }
        "mail_read" => {
            let m = api.send(api.client.get(format!("{G}/messages/{}?$select=subject,from,toRecipients,receivedDateTime,body", enc(arg(a, "id")?))).header("Prefer", "outlook.body-content-type=\"text\""))?;
            let to: Vec<&str> = m["toRecipients"].as_array().map(|r| r.iter().filter_map(|x| x["emailAddress"]["address"].as_str()).collect()).unwrap_or_default();
            Ok(cut(format!("Von: {}\nAn: {}\nDatum: {}\nBetreff: {}\n\n{}", m["from"]["emailAddress"]["address"].as_str().unwrap_or(""), to.join(", "), m["receivedDateTime"].as_str().unwrap_or(""), m["subject"].as_str().unwrap_or(""), m["body"]["content"].as_str().unwrap_or(""))))
        }
        "mail_draft" => {
            let body = json!({ "subject": arg(a, "subject")?, "body": { "contentType": "Text", "content": arg(a, "body")? }, "toRecipients": [{ "emailAddress": { "address": arg(a, "to")? } }] });
            api.send(api.client.post(format!("{G}/messages")).json(&body))?;
            Ok("Entwurf angelegt. Er liegt in Outlook unter «Entwürfe», gesendet ist nichts.".into())
        }
        "files_search" => {
            let q = arg(a, "query")?.replace('\'', "''");
            let v = api.get(&format!("{G}/drive/root/search(q='{}')?$top={}&$select=id,name,file,lastModifiedDateTime", enc(&q), max(a)))?;
            let rows: Vec<String> = v["value"].as_array().cloned().unwrap_or_default().iter().map(|f| format!("- [id {}] {} ({}, geändert {})",
                f["id"].as_str().unwrap_or(""), f["name"].as_str().unwrap_or(""), f["file"]["mimeType"].as_str().unwrap_or("Ordner"), f["lastModifiedDateTime"].as_str().unwrap_or(""))).collect();
            Ok(if rows.is_empty() { "Keine Dateien gefunden.".into() } else { rows.join("\n") })
        }
        "files_read" => {
            let id = enc(arg(a, "id")?);
            let meta = api.get(&format!("{G}/drive/items/{id}?$select=name,file"))?;
            let mime = meta["file"]["mimeType"].as_str().unwrap_or("");
            let name = meta["name"].as_str().unwrap_or("");
            // Word, Excel und PowerPoint gibt OneDrive als PDF, nicht als Text; Text- und Datenformate direkt
            if !(mime.starts_with("text/") || mime.contains("json") || mime.contains("xml") || mime.contains("csv")) {
                return Err(format!("«{name}» ist keine Textdatei ({mime}). Lesen geht für Text, CSV, JSON, Markdown."));
            }
            Ok(format!("{name}\n\n{}", api.text(&format!("{G}/drive/items/{id}/content"))?))
        }
        _ => Err(format!("Unbekanntes Werkzeug: {name}")),
    }
}

// ------------------------------------------------------------ MCP über stdin/stdout

/// Antwort auf eine Nachricht. None für Mitteilungen (ohne id).
pub fn handle(provider: &str, msg: &Value, call: &dyn Fn(&str, &Value) -> Result<String, String>) -> Option<Value> {
    let id = msg.get("id")?.clone();
    let method = msg["method"].as_str().unwrap_or("");
    let result = match method {
        "initialize" => json!({
            "protocolVersion": msg["params"]["protocolVersion"].as_str().unwrap_or("2025-06-18"),
            "capabilities": { "tools": {} },
            "serverInfo": { "name": format!("lenzo-{provider}"), "version": env!("CARGO_PKG_VERSION") },
        }),
        "ping" => json!({}),
        "tools/list" => json!({ "tools": tools(provider) }),
        "tools/call" => {
            let name = msg["params"]["name"].as_str().unwrap_or("");
            let args = msg["params"]["arguments"].clone();
            match call(name, &args) {
                Ok(text) => json!({ "content": [{ "type": "text", "text": text }] }),
                Err(e) => json!({ "content": [{ "type": "text", "text": e }], "isError": true }),
            }
        }
        _ => return Some(json!({ "jsonrpc": "2.0", "id": id, "error": { "code": -32601, "message": format!("Unbekannt: {method}") } })),
    };
    Some(json!({ "jsonrpc": "2.0", "id": id, "result": result }))
}

/// Werkzeug-Modus: läuft, bis Claude Code die Verbindung schliesst
pub fn run_stdio(provider: &str) {
    if workspace::provider(provider).is_err() { eprintln!("Unbekannter Anbieter: {provider}"); return; }
    let call = |name: &str, a: &Value| if provider == "google" { google(name, a) } else { microsoft(name, a) };
    let stdin = std::io::stdin();
    let mut out = std::io::stdout();
    for line in stdin.lock().lines().map_while(Result::ok) {
        let Ok(msg) = serde_json::from_str::<Value>(&line) else { continue };
        if let Some(reply) = handle(provider, &msg, &call) {
            let _ = writeln!(out, "{reply}");
            let _ = out.flush();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn email_helpers() {
        assert_eq!(encode_header("Hallo"), "Hallo");
        assert_eq!(encode_header("Grüsse"), "=?UTF-8?B?R3LDvHNzZQ==?=");
        let raw = raw_email("anna@x.ch", "Offerte", "Guten Tag");
        assert!(raw.starts_with("To: anna@x.ch\r\nSubject: Offerte\r\n"));
        assert!(raw.ends_with(&crate::git::b64("Guten Tag".as_bytes())));
        assert_eq!(drive_query("Anna's Plan"), "fullText contains 'Anna\\'s Plan' and trashed = false");
    }

    #[test]
    fn reads_gmail_bodies() {
        let data = oauth::b64url("Hallo Welt".as_bytes());
        let p = json!({ "mimeType": "multipart/alternative", "parts": [ { "mimeType": "text/html", "body": { "data": oauth::b64url(b"<p>HTML</p>") } }, { "mimeType": "text/plain", "body": { "data": data } } ] });
        assert_eq!(gmail_text(&p), "Hallo Welt");
        let only_html = json!({ "mimeType": "text/html", "body": { "data": oauth::b64url("<p>Nur &amp; HTML</p>".as_bytes()) } });
        assert_eq!(gmail_text(&only_html), "Nur & HTML");
    }

    #[test]
    fn speaks_mcp() {
        let call = |n: &str, _: &Value| if n == "calendar_list" { Ok("- Termin".to_string()) } else { Err("nein".to_string()) };
        let init = handle("google", &json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize", "params": { "protocolVersion": "2025-06-18" } }), &call).unwrap();
        assert_eq!(init["result"]["serverInfo"]["name"], "lenzo-google");
        assert!(handle("google", &json!({ "jsonrpc": "2.0", "method": "notifications/initialized" }), &call).is_none());
        let list = handle("google", &json!({ "jsonrpc": "2.0", "id": 2, "method": "tools/list" }), &call).unwrap();
        let names: Vec<_> = list["result"]["tools"].as_array().unwrap().iter().map(|t| t["name"].as_str().unwrap().to_string()).collect();
        assert_eq!(names, ["calendar_list", "calendar_create", "mail_search", "mail_read", "mail_draft", "files_search", "files_read"]);
        assert!(!names.iter().any(|n| n.contains("send")));
        let ok = handle("google", &json!({ "jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": { "name": "calendar_list", "arguments": {} } }), &call).unwrap();
        assert_eq!(ok["result"]["content"][0]["text"], "- Termin");
        let bad = handle("google", &json!({ "jsonrpc": "2.0", "id": 4, "method": "tools/call", "params": { "name": "x", "arguments": {} } }), &call).unwrap();
        assert_eq!(bad["result"]["isError"], true);
        assert_eq!(handle("google", &json!({ "jsonrpc": "2.0", "id": 5, "method": "weg" }), &call).unwrap()["error"]["code"], -32601);
    }

    #[test]
    fn dates_from_epoch() {
        let (from, to) = iso_now_plus(1);
        assert_eq!(from.len(), 20);
        assert!(from < to);
    }
}
