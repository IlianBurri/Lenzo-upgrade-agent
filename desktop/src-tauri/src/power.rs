// Sleepless: Solange der Schalter an ist und Lenzo läuft, schläft der Laptop weder beim Zuklappen noch im Leerlauf.
// Zuklappen: Windows-Energieeinstellung «Zuklappen» auf «Nichts unternehmen». Der alte Wert wird gemerkt und beim
// Ausschalten oder Beenden von Lenzo zurückgestellt. Leerlauf: Lenzo meldet Windows «System wird gebraucht».
use crate::proc::NoWindow;
use std::{
    fs,
    path::PathBuf,
    process::Command,
    sync::{atomic::{AtomicBool, Ordering}, Arc},
    thread,
    time::Duration,
};
use tauri::{AppHandle, Manager, State};

const SUB_BUTTONS: &str = "4f971e89-eebd-4455-a8de-9e59040e7347";
const LIDACTION: &str = "5ca83367-6e45-459f-a27b-476b1d01c936";

#[derive(Default)]
pub struct Awake { on: Arc<AtomicBool> }

fn backup_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join("sleepless-backup.txt"))
}

fn powercfg(args: &[&str]) -> Result<String, String> {
    let o = Command::new("powercfg").args(args).no_window().output().map_err(|e| format!("powercfg nicht gefunden: {e}"))?;
    if o.status.success() { Ok(String::from_utf8_lossy(&o.stdout).into()) } else {
        Err(format!("Windows hat die Energieeinstellung abgelehnt: {}", String::from_utf8_lossy(&o.stdout).trim()))
    }
}

/// Aktuelle Werte «Zuklappen» (Netz, Akku) aus der Registry des aktiven Schemas. Fehlen sie, gilt «Energie sparen» (1).
fn current_lid() -> (u32, u32) {
    let scheme = powercfg(&["/getactivescheme"]).ok()
        .and_then(|s| s.split_whitespace().find(|w| w.len() == 36 && w.matches('-').count() == 4).map(String::from));
    let read = |name: &str| -> Option<u32> {
        let key = format!(r"HKLM\SYSTEM\CurrentControlSet\Control\Power\User\PowerSchemes\{}\{SUB_BUTTONS}\{LIDACTION}", scheme.as_deref()?);
        let o = Command::new("reg").args(["query", &key, "/v", name]).no_window().output().ok()?;
        parse_reg_dword(&String::from_utf8_lossy(&o.stdout))
    };
    (read("ACSettingIndex").unwrap_or(1), read("DCSettingIndex").unwrap_or(1))
}

/// «    ACSettingIndex    REG_DWORD    0x1» → 1
pub fn parse_reg_dword(out: &str) -> Option<u32> {
    let hex = out.split_whitespace().skip_while(|w| *w != "REG_DWORD").nth(1)?;
    u32::from_str_radix(hex.trim_start_matches("0x"), 16).ok()
}

fn set_lid(ac: u32, dc: u32) -> Result<(), String> {
    powercfg(&["/setacvalueindex", "SCHEME_CURRENT", SUB_BUTTONS, LIDACTION, &ac.to_string()])?;
    powercfg(&["/setdcvalueindex", "SCHEME_CURRENT", SUB_BUTTONS, LIDACTION, &dc.to_string()])?;
    powercfg(&["/setactive", "SCHEME_CURRENT"]).map(|_| ())
}

/// Hält Windows wach, solange `on` gesetzt ist (der Zustand gilt pro Faden, darum ein eigener)
fn hold_awake(on: Arc<AtomicBool>) {
    thread::spawn(move || {
        #[cfg(windows)]
        unsafe {
            use windows_sys::Win32::System::Power::{SetThreadExecutionState, ES_CONTINUOUS, ES_SYSTEM_REQUIRED};
            SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED);
        }
        while on.load(Ordering::SeqCst) { thread::sleep(Duration::from_secs(2)); }
        #[cfg(windows)]
        unsafe {
            use windows_sys::Win32::System::Power::{SetThreadExecutionState, ES_CONTINUOUS};
            SetThreadExecutionState(ES_CONTINUOUS);
        }
    });
}

/// Alten Wert zurückstellen, falls Lenzo ihn geändert hat (auch nach einem Absturz beim nächsten Start)
pub fn restore(app: &AppHandle) -> Result<(), String> {
    let path = backup_path(app)?;
    let Ok(saved) = fs::read_to_string(&path) else { return Ok(()) };
    let mut it = saved.split_whitespace().filter_map(|v| v.parse::<u32>().ok());
    if let (Some(ac), Some(dc)) = (it.next(), it.next()) { set_lid(ac, dc)?; }
    fs::remove_file(&path).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn awake_set(app: AppHandle, state: State<Awake>, on: bool) -> Result<(), String> {
    if !on {
        state.on.store(false, Ordering::SeqCst);
        return restore(&app);
    }
    let path = backup_path(&app)?;
    if !path.exists() {
        let (ac, dc) = current_lid();
        fs::create_dir_all(path.parent().ok_or("Kein App-Ordner.")?).map_err(|e| e.to_string())?;
        fs::write(&path, format!("{ac} {dc}")).map_err(|e| e.to_string())?;
    }
    if let Err(e) = set_lid(0, 0) { let _ = restore(&app); return Err(e); }
    if !state.on.swap(true, Ordering::SeqCst) { hold_awake(state.on.clone()); }
    Ok(())
}

#[cfg(test)]
mod tests {
    #[test]
    fn reads_reg_output() {
        let out = "\r\nHKEY_LOCAL_MACHINE\\SYSTEM\\...\r\n    ACSettingIndex    REG_DWORD    0x1\r\n";
        assert_eq!(super::parse_reg_dword(out), Some(1));
        assert_eq!(super::parse_reg_dword("    DCSettingIndex    REG_DWORD    0x0"), Some(0));
        assert_eq!(super::parse_reg_dword("Fehler: nicht gefunden"), None);
    }
}
