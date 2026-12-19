// Obsidian-Vaults pro Projekt (Einstellungen → Verbindungen). Lenzo findet die Vaults, die Obsidian kennt (obsidian.json),
// oder du wählst einen Ordner. Welcher Vault zu welchem Projekt gehört, steht nur auf diesem Rechner (App-Daten, obsidian.json),
// nicht im Projekt: der Pfad ist persönlich. Agenten bekommen den Vault als MCP-Server «lenzo-obsidian»
// («lenzo-desktop --mcp obsidian»): suchen, auflisten und lesen sind frei, schreiben fragt immer (permissions.ts).
use serde::Serialize;
use serde_json::{json, Map, Value};
use std::{
    fs,
    io::{BufRead, Write},
    path::{Path, PathBuf},
};
use tauri::{AppHandle, Manager};

use crate::wiki::{safe_join, tree};

const MAX_NOTE: usize = 200_000;

#[derive(Serialize, Debug, PartialEq)]
pub struct Vault { pub name: String, pub path: String }

/// Orte von obsidian.json: Linux (normal, Flatpak, Snap), macOS, Windows
fn config_files(home: &Path, appdata: Option<&Path>) -> Vec<PathBuf> {
    let mut v = vec![
        home.join(".config/obsidian/obsidian.json"),
        home.join(".var/app/md.obsidian.Obsidian/config/obsidian/obsidian.json"),
        home.join("snap/obsidian/current/.config/obsidian/obsidian.json"),
        home.join("Library/Application Support/obsidian/obsidian.json"),
    ];
    if let Some(a) = appdata { v.push(a.join("obsidian/obsidian.json")); }
    v
}

/// Vaults aus den Dateien von Obsidian, nur Ordner, die es noch gibt, ohne Doppelte
pub fn found(home: &Path, appdata: Option<&Path>) -> Vec<Vault> {
    let mut out: Vec<Vault> = Vec::new();
    for f in config_files(home, appdata) {
        let Some(v) = fs::read_to_string(&f).ok().and_then(|t| serde_json::from_str::<Value>(&t).ok()) else { continue };
        let Some(map) = v["vaults"].as_object() else { continue };
        let mut list: Vec<(i64, String)> = map.values().filter_map(|x| Some((x["ts"].as_i64().unwrap_or(0), x["path"].as_str()?.to_string()))).collect();
        list.sort_by_key(|x| std::cmp::Reverse(x.0));
        for (_, p) in list {
            if !Path::new(&p).is_dir() || out.iter().any(|x| x.path == p) { continue; }
            out.push(Vault { name: name_of(&p), path: p });
        }
    }
    out
}

fn name_of(p: &str) -> String { Path::new(p).file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| p.to_string()) }

fn store(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join("obsidian.json"))
}

fn links(app: &AppHandle) -> Map<String, Value> {
    store(app).ok().and_then(|p| fs::read_to_string(p).ok()).and_then(|t| serde_json::from_str::<Value>(&t).ok())
        .and_then(|v| v.as_object().cloned()).unwrap_or_default()
}

/// Vault des Projekts, nur wenn der Ordner noch da ist
pub fn vault_of(app: &AppHandle, root: &str) -> Option<PathBuf> {
    links(app).get(root).and_then(|v| v.as_str()).map(PathBuf::from).filter(|p| p.is_dir())
}

#[tauri::command]
pub fn obsidian_vaults(app: AppHandle) -> Vec<Vault> {
    let Ok(home) = app.path().home_dir() else { return vec![] };
    let appdata = std::env::var_os("APPDATA").map(PathBuf::from);
    found(&home, appdata.as_deref())
}

/// Alle Verknüpfungen Projekt → Vault (für die Karte unter Verbindungen)
#[tauri::command]
pub fn obsidian_links(app: AppHandle) -> Map<String, Value> { links(&app) }

/// Vault mit einem Projekt verbinden (path = None trennt)
#[tauri::command]
pub fn obsidian_link(app: AppHandle, root: String, path: Option<String>) -> Result<(), String> {
    if root.trim().is_empty() { return Err("Kein Projekt.".into()); }
    let mut map = links(&app);
    match path {
        Some(p) => {
            let dir = PathBuf::from(&p);
            if !dir.is_dir() { return Err("Diesen Ordner gibt es nicht.".into()); }
            if Path::new(&root).starts_with(&dir) || dir.starts_with(&root) { return Err("Der Vault darf nicht im Projekt liegen und das Projekt nicht im Vault.".into()); }
            map.insert(root, json!(p));
        }
        None => { map.remove(&root); }
    }
    let f = store(&app)?;
    fs::create_dir_all(f.parent().ok_or("Kein App-Ordner.")?).map_err(|e| e.to_string())?;
    fs::write(f, Value::Object(map).to_string()).map_err(|e| e.to_string())
}

// ---- Werkzeuge für Agenten ----

pub fn tools() -> Vec<Value> {
    let s = |d: &str| json!({ "type": "string", "description": d });
    vec![
        json!({ "name": "obsidian_search", "description": "Im Obsidian-Vault dieses Projekts suchen (Notizen als Markdown). Gibt Pfade und passende Zeilen zurück.", "inputSchema": { "type": "object", "properties": { "query": s("Suchbegriff") }, "required": ["query"] } }),
        json!({ "name": "obsidian_list", "description": "Notizen und Ordner im Vault auflisten, optional nur in einem Ordner.", "inputSchema": { "type": "object", "properties": { "folder": s("Ordner im Vault, leer = alles") } } }),
        json!({ "name": "obsidian_read", "description": "Eine Notiz aus dem Vault lesen (Pfad aus obsidian_search oder obsidian_list).", "inputSchema": { "type": "object", "properties": { "path": s("Pfad der Notiz, z. B. «Startup/Lean Canvas.md»") }, "required": ["path"] } }),
        json!({ "name": "obsidian_write", "description": "Eine Notiz im Vault anlegen, ergänzen oder ersetzen. Der Nutzer bestätigt jede Änderung. Links wie in Obsidian: [[Notiz]].", "inputSchema": { "type": "object", "properties": {
            "path": s("Pfad der Notiz, endet auf .md"),
            "content": s("Markdown"),
            "mode": { "type": "string", "enum": ["neu", "anhaengen", "ersetzen"], "description": "neu = nur wenn es die Notiz noch nicht gibt (Standard), anhaengen = unten ergänzen, ersetzen = ganz überschreiben" } }, "required": ["path", "content"] } }),
    ]
}

fn text(args: &Value, key: &str) -> String { args[key].as_str().unwrap_or("").trim().to_string() }

fn note(base: &Path, rel: &str) -> Result<PathBuf, String> {
    if !rel.to_lowercase().ends_with(".md") { return Err("Nur Notizen (.md).".into()); }
    safe_join(base, rel)
}

pub fn call(base: &Path, name: &str, args: &Value) -> Result<String, String> {
    if !base.is_dir() { return Err("Kein Vault verbunden.".into()); }
    match name {
        "obsidian_search" => {
            let q = text(args, "query");
            if q.is_empty() { return Err("Suchbegriff fehlt.".into()); }
            let hits: Vec<_> = crate::llm::search(base, &q).into_iter().filter(|h| h.path.ends_with(".md") && !h.path.split('/').any(|p| p.starts_with('.'))).take(40).collect();
            if hits.is_empty() { return Ok("Nichts gefunden.".into()); }
            Ok(hits.iter().map(|h| if h.line == 0 { format!("{} (Name passt)", h.path) } else { format!("{}:{}: {}", h.path, h.line, h.text) }).collect::<Vec<_>>().join("\n"))
        }
        "obsidian_list" => {
            let folder = text(args, "folder").trim_matches('/').to_string();
            if !folder.is_empty() { safe_join(base, &folder)?; }
            let list: Vec<String> = tree(base).into_iter()
                .filter(|e| e.dir || e.path.ends_with(".md"))
                .filter(|e| folder.is_empty() || e.path.starts_with(&format!("{folder}/")))
                .map(|e| if e.dir { format!("{}/", e.path) } else { e.path }).take(400).collect();
            Ok(if list.is_empty() { "Leer.".into() } else { list.join("\n") })
        }
        "obsidian_read" => fs::read_to_string(note(base, &text(args, "path"))?).map_err(|_| "Notiz nicht gefunden.".into()),
        "obsidian_write" => {
            let rel = text(args, "path");
            let path = note(base, &rel)?;
            let content = args["content"].as_str().unwrap_or("");
            if content.len() > MAX_NOTE { return Err("Die Notiz ist zu lang.".into()); }
            let mode = match text(args, "mode").as_str() { "" => "neu".to_string(), m => m.to_string() };
            if let Some(dir) = path.parent() { fs::create_dir_all(dir).map_err(|e| e.to_string())?; }
            match mode.as_str() {
                "neu" => {
                    if path.exists() { return Err("Diese Notiz gibt es schon. Nimm «anhaengen» oder «ersetzen».".into()); }
                    fs::write(&path, content).map_err(|e| e.to_string())?;
                    Ok(format!("Notiz angelegt: {rel}"))
                }
                "anhaengen" => {
                    let old = fs::read_to_string(&path).unwrap_or_default();
                    let sep = if old.is_empty() || old.ends_with("\n\n") { "" } else if old.ends_with('\n') { "\n" } else { "\n\n" };
                    fs::write(&path, format!("{old}{sep}{content}")).map_err(|e| e.to_string())?;
                    Ok(format!("Notiz ergänzt: {rel}"))
                }
                "ersetzen" => { fs::write(&path, content).map_err(|e| e.to_string())?; Ok(format!("Notiz ersetzt: {rel}")) }
                _ => Err("Unbekannter Modus.".into()),
            }
        }
        _ => Err("Unbekanntes Werkzeug.".into()),
    }
}

pub fn handle(base: &Path, msg: &Value) -> Option<Value> {
    let id = msg.get("id")?.clone();
    let result = match msg["method"].as_str().unwrap_or("") {
        "initialize" => json!({
            "protocolVersion": msg["params"]["protocolVersion"].as_str().unwrap_or("2025-06-18"),
            "capabilities": { "tools": {} },
            "serverInfo": { "name": "lenzo-obsidian", "version": env!("CARGO_PKG_VERSION") },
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

/// MCP-Server über stdin/stdout. Der Vault kommt von der App (LENZO_OBSIDIAN_ROOT).
pub fn run_stdio() {
    let base = std::env::var("LENZO_OBSIDIAN_ROOT").map(PathBuf::from).unwrap_or_default();
    let mut out = std::io::stdout();
    for line in std::io::stdin().lock().lines().map_while(Result::ok) {
        let Ok(msg) = serde_json::from_str::<Value>(&line) else { continue };
        if let Some(reply) = handle(&base, &msg) { let _ = writeln!(out, "{reply}"); let _ = out.flush(); }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn tmp(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("lenzo-obsidian-{tag}-{}-{}", std::process::id(), SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos()));
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn finds_vaults_obsidian_knows() {
        let home = tmp("home");
        let (a, b) = (home.join("Notizen/Schule"), home.join("Startup"));
        fs::create_dir_all(&a).unwrap();
        fs::create_dir_all(&b).unwrap();
        fs::create_dir_all(home.join(".config/obsidian")).unwrap();
        let cfg = json!({ "vaults": {
            "1": { "path": a, "ts": 100 }, "2": { "path": b, "ts": 200 }, "3": { "path": home.join("weg"), "ts": 300 } } });
        fs::write(home.join(".config/obsidian/obsidian.json"), cfg.to_string()).unwrap();
        let v = found(&home, None);
        assert_eq!(v.iter().map(|x| x.name.as_str()).collect::<Vec<_>>(), ["Startup", "Schule"]);
        assert!(found(&tmp("leer"), None).is_empty());
        let _ = fs::remove_dir_all(home);
    }

    #[test]
    fn reads_freely_writes_only_inside() {
        let v = tmp("vault");
        fs::create_dir_all(v.join("Startup")).unwrap();
        fs::create_dir_all(v.join(".obsidian")).unwrap();
        fs::write(v.join("Startup/Lean Canvas.md"), "# Lean Canvas\n\nProblem: Lernende finden keine Lehrstelle.\n").unwrap();
        assert!(call(&v, "obsidian_search", &json!({ "query": "Lehrstelle" })).unwrap().contains("Startup/Lean Canvas.md:3"));
        let list = call(&v, "obsidian_list", &json!({})).unwrap();
        assert!(list.contains("Startup/") && list.contains("Startup/Lean Canvas.md") && !list.contains(".obsidian"), "{list}");
        assert!(call(&v, "obsidian_read", &json!({ "path": "Startup/Lean Canvas.md" })).unwrap().contains("Problem"));
        assert!(call(&v, "obsidian_read", &json!({ "path": "../x.md" })).is_err());
        assert!(call(&v, "obsidian_read", &json!({ "path": ".obsidian/app.json" })).is_err());
        assert_eq!(call(&v, "obsidian_write", &json!({ "path": "Startup/Ideen.md", "content": "- Kanban" })).unwrap(), "Notiz angelegt: Startup/Ideen.md");
        assert!(call(&v, "obsidian_write", &json!({ "path": "Startup/Ideen.md", "content": "x" })).is_err());
        call(&v, "obsidian_write", &json!({ "path": "Startup/Ideen.md", "content": "- Lean", "mode": "anhaengen" })).unwrap();
        assert_eq!(fs::read_to_string(v.join("Startup/Ideen.md")).unwrap(), "- Kanban\n\n- Lean");
        call(&v, "obsidian_write", &json!({ "path": "Startup/Ideen.md", "content": "neu", "mode": "ersetzen" })).unwrap();
        assert_eq!(fs::read_to_string(v.join("Startup/Ideen.md")).unwrap(), "neu");
        assert!(call(&v, "obsidian_write", &json!({ "path": "../../boese.md", "content": "x" })).is_err());
        assert!(call(&v, "obsidian_write", &json!({ "path": "skript.sh", "content": "x" })).is_err());
        assert!(call(&tmp("nix").join("weg"), "obsidian_list", &json!({})).is_err());
        let r = handle(&v, &json!({ "jsonrpc": "2.0", "id": 1, "method": "tools/list" })).unwrap();
        assert_eq!(r["result"]["tools"].as_array().unwrap().len(), 4);
        let _ = fs::remove_dir_all(v);
    }
}
