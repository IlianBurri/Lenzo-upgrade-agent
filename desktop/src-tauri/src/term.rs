// Eingebettetes Terminal: PowerShell in einem Pseudo-Terminal (ConPTY), im geöffneten Projektordner.
use crate::files::Root;
use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};
use serde_json::json;
use std::{
    collections::HashMap,
    io::{Read, Write},
    sync::{
        atomic::{AtomicU32, Ordering},
        Mutex,
    },
    thread,
};
use tauri::{AppHandle, Emitter, State};

struct Term {
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    child: Box<dyn Child + Send + Sync>,
}

#[derive(Default)]
pub struct Terms {
    map: Mutex<HashMap<u32, Term>>,
    next: AtomicU32,
}

fn size(rows: u16, cols: u16) -> PtySize {
    PtySize { rows, cols, pixel_width: 0, pixel_height: 0 }
}

#[tauri::command]
pub fn term_start(app: AppHandle, root: State<Root>, terms: State<Terms>, dir: String, rows: u16, cols: u16) -> Result<u32, String> {
    let pair = native_pty_system().openpty(size(rows, cols)).map_err(|e| e.to_string())?;
    let mut cmd = CommandBuilder::new("powershell.exe");
    cmd.arg("-NoLogo");
    cmd.cwd(root.project(&dir)?);
    let child = pair.slave.spawn_command(cmd).map_err(|e| e.to_string())?;
    drop(pair.slave);
    let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
    let writer = pair.master.take_writer().map_err(|e| e.to_string())?;
    let id = terms.next.fetch_add(1, Ordering::Relaxed) + 1;

    thread::spawn(move || {
        let mut buf = [0u8; 8192];
        let mut pending: Vec<u8> = Vec::new(); // unvollständige UTF-8-Zeichen am Ende eines Blocks
        while let Ok(n) = reader.read(&mut buf) {
            if n == 0 { break; }
            pending.extend_from_slice(&buf[..n]);
            let text = match std::str::from_utf8(&pending) {
                Ok(s) => { let s = s.to_string(); pending.clear(); s }
                Err(e) if e.error_len().is_none() => {
                    let valid = e.valid_up_to();
                    let s = String::from_utf8_lossy(&pending[..valid]).into_owned();
                    pending.drain(..valid);
                    s
                }
                Err(_) => { let s = String::from_utf8_lossy(&pending).into_owned(); pending.clear(); s }
            };
            if !text.is_empty() { let _ = app.emit("term", json!({ "id": id, "data": text })); }
        }
        let _ = app.emit("term", json!({ "id": id, "closed": true }));
    });

    terms.map.lock().unwrap().insert(id, Term { master: pair.master, writer, child });
    Ok(id)
}

#[tauri::command]
pub fn term_write(terms: State<Terms>, id: u32, data: String) -> Result<(), String> {
    let mut map = terms.map.lock().unwrap();
    let t = map.get_mut(&id).ok_or("Terminal nicht gefunden.")?;
    t.writer.write_all(data.as_bytes()).and_then(|_| t.writer.flush()).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn term_resize(terms: State<Terms>, id: u32, rows: u16, cols: u16) -> Result<(), String> {
    let map = terms.map.lock().unwrap();
    let t = map.get(&id).ok_or("Terminal nicht gefunden.")?;
    t.master.resize(size(rows, cols)).map_err(|e| e.to_string())
}

/// Alle beenden: die Oberfläche hat neu geladen und kennt sie nicht mehr
pub fn stop_all(terms: &Terms) {
    for (_, mut t) in terms.map.lock().unwrap().drain() { let _ = t.child.kill(); }
}

#[tauri::command]
pub fn term_stop(terms: State<Terms>, id: u32) {
    if let Some(mut t) = terms.map.lock().unwrap().remove(&id) {
        let _ = t.child.kill();
    }
}
