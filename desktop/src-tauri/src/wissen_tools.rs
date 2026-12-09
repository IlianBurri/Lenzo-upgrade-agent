// Agenten im «Wissen»: suchen, Seiten lesen, Tickets auflisten und neue Tickets anlegen. Mehr nicht: Seiten ändern
// oder löschen können Agenten hier bewusst nicht. Dieselben Werkzeuge gibt es für Claude Code als MCP-Server
// «lenzo-wissen» (eigener Prozess, «lenzo-desktop --mcp wissen») und für API-Agenten über den Befehl wissen_tool.
// Das Ticket-Format ist dasselbe wie in tickets.ts (YAML-Kopf, Datei in «<Projekt>/Tickets/<Nummer> <Titel>.md»).
use serde_json::{json, Value};
use std::{
    fs,
    io::{BufRead, Write},
    path::Path,
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::AppHandle;

use crate::wiki::{safe_join, tree};

const STATUSES: [&str; 4] = ["backlog", "offen", "in-arbeit", "erledigt"];
const PRIORITIES: [&str; 3] = ["hoch", "mittel", "niedrig"];

pub fn tools() -> Vec<Value> {
    let s = |d: &str| json!({ "type": "string", "description": d });
    vec![
        json!({ "name": "wissen_search", "description": "Im persönlichen Wissen des Nutzers suchen (Wiki-Seiten, Tickets, Meilensteine, Kontakte). Gibt Pfade und passende Zeilen zurück.", "inputSchema": { "type": "object", "properties": { "query": s("Suchbegriff") }, "required": ["query"] } }),
        json!({ "name": "wissen_read", "description": "Eine Seite aus dem Wissen lesen (Markdown, Pfad aus wissen_search oder wissen_tickets).", "inputSchema": { "type": "object", "properties": { "path": s("Pfad, z. B. «Lenzo/Plan.md»") }, "required": ["path"] } }),
        json!({ "name": "wissen_tickets", "description": "Tickets auflisten, optional gefiltert. Zeigt Nummer, Status, Priorität, Titel, Meilenstein und Pfad.", "inputSchema": { "type": "object", "properties": {
            "project": s("Projekt (oberster Ordner), z. B. «Lenzo»"),
            "status": { "type": "string", "enum": STATUSES, "description": "backlog = später" },
            "milestone": s("Name des Meilensteins") } } }),
        json!({ "name": "wissen_ticket_create", "description": "Ein neues Ticket anlegen. Der Nutzer sieht es danach auf seinem Board.", "inputSchema": { "type": "object", "properties": {
            "title": s("Kurzer Titel: was zu tun ist"),
            "project": s("Projekt (oberster Ordner), z. B. «Lenzo». Leer = ohne Projekt"),
            "status": { "type": "string", "enum": STATUSES, "description": "Standard: offen" },
            "priority": { "type": "string", "enum": PRIORITIES, "description": "Standard: mittel" },
            "milestone": s("Meilenstein, optional"),
            "labels": { "type": "array", "items": { "type": "string" }, "description": "Labels, optional" },
            "description": s("Beschreibung in Markdown, optional") }, "required": ["title"] } }),
    ]
}

// ---- YAML-Kopf (nur, was Tickets brauchen: «key: wert» und «key: [a, b]») ----

fn unquote(s: &str) -> String {
    let s = s.trim();
    if s.len() >= 2 && ((s.starts_with('"') && s.ends_with('"')) || (s.starts_with('\'') && s.ends_with('\''))) { s[1..s.len() - 1].replace("\\\"", "\"") } else { s.to_string() }
}

/// Felder aus dem Kopf. Listen kommen als durch Komma getrennter Text zurück.
pub fn front(md: &str) -> Vec<(String, String)> {
    let Some(rest) = md.strip_prefix("---\n").or_else(|| md.strip_prefix("---\r\n")) else { return vec![] };
    let Some(end) = rest.find("\n---") else { return vec![] };
    let mut out: Vec<(String, String)> = Vec::new();
    for line in rest[..end].lines() {
        if let Some(item) = line.trim_start().strip_prefix("- ").filter(|_| line.starts_with(char::is_whitespace)) {
            if let Some(last) = out.last_mut() { if !last.1.is_empty() { last.1.push_str(", "); } last.1.push_str(&unquote(item)); }
            continue;
        }
        let Some((k, v)) = line.split_once(':') else { continue };
        let v = v.trim();
        let v = if v.starts_with('[') && v.ends_with(']') { v[1..v.len() - 1].split(',').map(unquote).filter(|x| !x.is_empty()).collect::<Vec<_>>().join(", ") } else { unquote(v) };
        out.push((k.trim().to_string(), v));
    }
    out
}

fn quote(s: &str) -> String {
    let special = s.is_empty() || s.starts_with(|c: char| " -?:,[]{}#&*!|>'\"%@`".contains(c)) || s.contains(": ") || s.contains(" #") || s.ends_with(' ')
        || matches!(s.to_lowercase().as_str(), "true" | "false" | "null") || s.chars().all(|c| c.is_ascii_digit());
    if special { format!("\"{}\"", s.replace('"', "\\\"")) } else { s.to_string() }
}

// ---- Tickets ----

pub struct Ticket { pub path: String, pub id: String, pub title: String, pub status: String, pub priority: String, pub project: String, pub milestone: String }

fn get<'a>(f: &'a [(String, String)], k: &str) -> &'a str { f.iter().find(|(x, _)| x == k).map(|(_, v)| v.as_str()).unwrap_or("") }

pub fn tickets(base: &Path) -> Vec<Ticket> {
    let mut out = Vec::new();
    for e in tree(base).into_iter().filter(|e| !e.dir) {
        let Ok(md) = fs::read_to_string(base.join(&e.path)) else { continue };
        let f = front(&md);
        if !get(&f, "typ").eq_ignore_ascii_case("ticket") { continue; }
        let name = e.path.rsplit('/').next().unwrap_or(&e.path).trim_end_matches(".md").to_string();
        let id = get(&f, "id").to_string();
        let title = name.strip_prefix(&format!("{id} ")).filter(|_| !id.is_empty()).unwrap_or(&name).to_string();
        let status = Some(get(&f, "status")).filter(|s| STATUSES.contains(s)).unwrap_or("offen").to_string();
        let priority = Some(get(&f, "prioritaet")).filter(|s| PRIORITIES.contains(s)).unwrap_or("mittel").to_string();
        let project = match get(&f, "projekt") { "" => e.path.split_once('/').map(|(p, _)| p.to_string()).unwrap_or_default(), p => p.to_string() };
        out.push(Ticket { path: e.path, id, title, status, priority, project, milestone: get(&f, "meilenstein").to_string() });
    }
    out
}

/// «Lenzo» → «LEN», «Ödland» → «ODL», ohne Projekt «T» (wie prefixOf in tickets.ts)
pub fn prefix_of(project: &str) -> String {
    let p: String = project.chars().map(|c| match c { 'ä' | 'Ä' => 'A', 'ö' | 'Ö' => 'O', 'ü' | 'Ü' => 'U', 'é' | 'è' | 'ê' | 'É' => 'E', 'à' | 'á' | 'â' => 'A', c => c })
        .filter(|c| c.is_ascii_alphabetic()).map(|c| c.to_ascii_uppercase()).take(3).collect();
    if p.is_empty() { "T".into() } else { p }
}

fn number(id: &str) -> u32 { id.rsplit('-').next().and_then(|n| n.parse().ok()).unwrap_or(0) }

pub fn next_id(project: &str, all: &[Ticket]) -> String {
    let prefix = prefix_of(project);
    let max = all.iter().filter(|t| t.id.starts_with(&format!("{prefix}-"))).map(|t| number(&t.id)).max().unwrap_or(0);
    format!("{prefix}-{}", max + 1)
}

/// Heutiges Datum (UTC) als JJJJ-MM-TT
pub fn today() -> String {
    let days = (SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0) / 86_400) as i64;
    // Aus Tagen seit 1970 das Datum (Howard Hinnant, civil_from_days)
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + if m <= 2 { 1 } else { 0 };
    format!("{y:04}-{m:02}-{d:02}")
}

fn text(args: &Value, key: &str) -> String { args[key].as_str().unwrap_or("").trim().to_string() }

pub fn create_ticket(base: &Path, args: &Value, date: &str) -> Result<String, String> {
    let title = text(args, "title").replace(['\\', '/', ':', '*', '?', '"', '<', '>', '|'], "-");
    if title.is_empty() { return Err("Titel fehlt.".into()); }
    let project = text(args, "project");
    if project.contains('/') || project.starts_with('.') || project == "Kontakte" { return Err("Ungültiges Projekt.".into()); }
    let status = Some(text(args, "status")).filter(|s| STATUSES.contains(&s.as_str())).unwrap_or_else(|| "offen".into());
    let priority = Some(text(args, "priority")).filter(|s| PRIORITIES.contains(&s.as_str())).unwrap_or_else(|| "mittel".into());
    let id = next_id(&project, &tickets(base));
    let mut lines = vec!["typ: ticket".to_string(), format!("id: {id}"), format!("status: {status}"), format!("prioritaet: {priority}"), format!("erstellt: {}", quote(date))];
    let milestone = text(args, "milestone");
    if !milestone.is_empty() { lines.push(format!("meilenstein: {}", quote(&milestone))); }
    let labels: Vec<String> = args["labels"].as_array().map(|a| a.iter().filter_map(|v| v.as_str()).map(|s| quote(s.trim())).filter(|s| !s.is_empty()).collect()).unwrap_or_default();
    if !labels.is_empty() { lines.push(format!("labels: [{}]", labels.join(", "))); }
    let desc = text(args, "description");
    let content = format!("---\n{}\n---\n\n{}", lines.join("\n"), if desc.is_empty() { String::new() } else { format!("{desc}\n") });
    let rel = format!("{}Tickets/{id} {title}.md", if project.is_empty() { String::new() } else { format!("{project}/") });
    let path = safe_join(base, &rel)?;
    if path.exists() { return Err("Dieses Ticket gibt es schon.".into()); }
    if let Some(dir) = path.parent() { fs::create_dir_all(dir).map_err(|e| e.to_string())?; }
    fs::write(&path, content).map_err(|e| e.to_string())?;
    Ok(format!("Ticket {id} angelegt: {rel}"))
}

const LABEL: [(&str, &str); 4] = [("backlog", "später"), ("offen", "offen"), ("in-arbeit", "in Arbeit"), ("erledigt", "erledigt")];

pub fn call(base: &Path, name: &str, args: &Value) -> Result<String, String> {
    match name {
        "wissen_search" => {
            let q = text(args, "query");
            if q.is_empty() { return Err("Suchbegriff fehlt.".into()); }
            let hits: Vec<_> = crate::llm::search(base, &q).into_iter().filter(|h| h.path.ends_with(".md") && !h.path.split('/').any(|p| p.starts_with('.'))).take(40).collect();
            if hits.is_empty() { return Ok("Nichts gefunden.".into()); }
            Ok(hits.iter().map(|h| if h.line == 0 { format!("{} (Name passt)", h.path) } else { format!("{}:{}: {}", h.path, h.line, h.text) }).collect::<Vec<_>>().join("\n"))
        }
        "wissen_read" => {
            let p = text(args, "path");
            if !p.to_lowercase().ends_with(".md") { return Err("Nur Seiten (.md) lassen sich lesen.".into()); }
            fs::read_to_string(safe_join(base, &p)?).map_err(|_| "Seite nicht gefunden.".into())
        }
        "wissen_tickets" => {
            let (project, status, milestone) = (text(args, "project"), text(args, "status"), text(args, "milestone"));
            let list: Vec<_> = tickets(base).into_iter()
                .filter(|t| project.is_empty() || t.project.eq_ignore_ascii_case(&project))
                .filter(|t| status.is_empty() || t.status == status)
                .filter(|t| milestone.is_empty() || t.milestone.eq_ignore_ascii_case(&milestone)).collect();
            if list.is_empty() { return Ok("Keine Tickets.".into()); }
            Ok(list.iter().map(|t| {
                let st = LABEL.iter().find(|(k, _)| *k == t.status).map(|(_, v)| *v).unwrap_or(&t.status);
                let ms = if t.milestone.is_empty() { String::new() } else { format!(", Meilenstein {}", t.milestone) };
                format!("{} [{st}, {}{ms}] {} ({})", if t.id.is_empty() { "–" } else { &t.id }, t.priority, t.title, t.path)
            }).collect::<Vec<_>>().join("\n"))
        }
        "wissen_ticket_create" => create_ticket(base, args, &today()),
        _ => Err("Unbekanntes Werkzeug.".into()),
    }
}

/// Für API-Agenten (apiAgent.ts): gleiche Werkzeuge wie der MCP-Server
#[tauri::command]
pub fn wissen_tool(app: AppHandle, name: String, args: Value) -> Result<String, String> {
    call(&crate::wiki::root(&app)?, &name, &args)
}

pub fn handle(base: &Path, msg: &Value) -> Option<Value> {
    let id = msg.get("id")?.clone();
    let result = match msg["method"].as_str().unwrap_or("") {
        "initialize" => json!({
            "protocolVersion": msg["params"]["protocolVersion"].as_str().unwrap_or("2025-06-18"),
            "capabilities": { "tools": {} },
            "serverInfo": { "name": "lenzo-wissen", "version": env!("CARGO_PKG_VERSION") },
        }),
        "ping" => json!({}),
        "tools/list" => json!({ "tools": tools() }),
        "tools/call" => match call(base, msg["params"]["name"].as_str().unwrap_or(""), &msg["params"]["arguments"]) {
            Ok(text) => json!({ "content": [{ "type": "text", "text": text }] }),
            Err(e) => json!({ "content": [{ "type": "text", "text": e }], "isError": true }),
        },
        m => return Some(json!({ "jsonrpc": "2.0", "id": id, "error": { "code": -32601, "message": format!("Unbekannt: {m}") } })),
    };
    Some(json!({ "jsonrpc": "2.0", "id": id, "result": result }))
}

/// MCP-Server über stdin/stdout. Der Ordner des Wissens kommt von der App (LENZO_WISSEN_ROOT).
pub fn run_stdio() {
    let base = std::env::var("LENZO_WISSEN_ROOT").map(std::path::PathBuf::from).unwrap_or_default();
    let mut out = std::io::stdout();
    for line in std::io::stdin().lock().lines().map_while(Result::ok) {
        let Ok(msg) = serde_json::from_str::<Value>(&line) else { continue };
        if let Some(reply) = handle(&base, &msg) { let _ = writeln!(out, "{reply}"); let _ = out.flush(); }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn vault() -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("lenzo-wissen-tools-{}-{}", std::process::id(), SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos()));
        fs::create_dir_all(dir.join("Lenzo/Tickets")).unwrap();
        fs::write(dir.join("Lenzo/Tickets/LEN-3 Login.md"), "---\ntyp: ticket\nid: LEN-3\nstatus: in-arbeit\nprioritaet: hoch\nmeilenstein: Beta\nlabels:\n  - bug\n---\n\nText\n").unwrap();
        fs::write(dir.join("Start.md"), "# Start\n\nDer Login klemmt.\n").unwrap();
        dir
    }

    #[test]
    fn lists_and_creates_tickets_like_the_board() {
        let dir = vault();
        assert_eq!(front("---\ntyp: ticket\nlabels: [a, \"b: c\"]\n---\n"), vec![("typ".into(), "ticket".into()), ("labels".into(), "a, b: c".into())]);
        let list = call(&dir, "wissen_tickets", &json!({ "project": "lenzo" })).unwrap();
        assert!(list.contains("LEN-3 [in Arbeit, hoch, Meilenstein Beta] Login (Lenzo/Tickets/LEN-3 Login.md)"), "{list}");
        assert_eq!(call(&dir, "wissen_tickets", &json!({ "status": "erledigt" })).unwrap(), "Keine Tickets.");
        let made = create_ticket(&dir, &json!({ "title": "Logo: neu", "project": "Lenzo", "milestone": "Beta", "labels": ["design"], "description": "Rund statt eckig." }), "2026-11-24").unwrap();
        assert_eq!(made, "Ticket LEN-4 angelegt: Lenzo/Tickets/LEN-4 Logo- neu.md");
        let md = fs::read_to_string(dir.join("Lenzo/Tickets/LEN-4 Logo- neu.md")).unwrap();
        assert_eq!(md, "---\ntyp: ticket\nid: LEN-4\nstatus: offen\nprioritaet: mittel\nerstellt: 2026-11-24\nmeilenstein: Beta\nlabels: [design]\n---\n\nRund statt eckig.\n");
        assert!(create_ticket(&dir, &json!({ "title": "x", "project": "../weg" }), "2026-11-24").is_err());
        assert!(create_ticket(&dir, &json!({ "title": " " }), "2026-11-24").is_err());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn reads_and_searches_but_stays_inside() {
        let dir = vault();
        assert!(call(&dir, "wissen_search", &json!({ "query": "klemmt" })).unwrap().contains("Start.md:3"));
        assert!(call(&dir, "wissen_read", &json!({ "path": "Start.md" })).unwrap().contains("Login klemmt"));
        assert!(call(&dir, "wissen_read", &json!({ "path": "../../etc/passwd.md" })).is_err());
        assert!(call(&dir, "wissen_read", &json!({ "path": "geheim.txt" })).is_err());
        assert_eq!(prefix_of("Ödland"), "ODL");
        assert_eq!(prefix_of(""), "T");
        assert_eq!(today().len(), 10);
        let r = handle(&dir, &json!({ "jsonrpc": "2.0", "id": 1, "method": "tools/list" })).unwrap();
        assert_eq!(r["result"]["tools"].as_array().unwrap().len(), 4);
        let _ = fs::remove_dir_all(dir);
    }
}
