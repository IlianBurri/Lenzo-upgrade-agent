// Sleepless: Solange der Schalter an ist und Lenzo läuft, schläft der Laptop weder beim Zuklappen noch im Leerlauf.
// Windows: Energieeinstellung «Zuklappen» auf «Nichts unternehmen». Der alte Wert wird gemerkt und beim
// Ausschalten oder Beenden von Lenzo zurückgestellt. Leerlauf: Lenzo meldet Windows «System wird gebraucht».
// Linux: eine Sperre bei systemd-logind (systemd-inhibit) für Zuklappen, Schlafen und Leerlauf. Sie hängt an
// Lenzos Prozess und endet von selbst, wenn Lenzo beendet wird oder abstürzt; an den Einstellungen ändert sich nichts.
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
pub struct Awake {
    on: Arc<AtomicBool>,
    /// Linux: der laufende systemd-inhibit, solange Sleepless an ist
    #[allow(dead_code)]
    inhibit: std::sync::Mutex<Option<std::process::Child>>,
}

/// Was systemd-logind gesperrt wird: Zuklappen (wird sonst trotz Schlaf-Sperre ausgeführt), Schlafen und Leerlauf
#[allow(dead_code)]
pub const INHIBIT_WHAT: &str = "handle-lid-switch:sleep:idle";

/// Befehl für die Sperre: hält, bis der Lenzo-Prozess `pid` endet (auch nach einem Absturz)
#[allow(dead_code)]
pub fn inhibit_args(pid: u32) -> Vec<String> {
    vec![
        format!("--what={INHIBIT_WHAT}"),
        "--who=Lenzo".into(),
        "--why=Agenten arbeiten weiter (Sleepless)".into(),
        "--mode=block".into(),
        "tail".into(), format!("--pid={pid}"), "-f".into(), "/dev/null".into(),
    ]
}

#[cfg(target_os = "linux")]
fn linux_on(state: &Awake) -> Result<(), String> {
    let mut g = state.inhibit.lock().unwrap();
    // Läuft die Sperre noch? Dann nichts tun
    if let Some(c) = g.as_mut() { if matches!(c.try_wait(), Ok(None)) { return Ok(()); } }
    let mut child = Command::new("systemd-inhibit").args(inhibit_args(std::process::id()))
        .stdin(std::process::Stdio::null()).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::piped())
        .spawn().map_err(|e| format!("systemd-inhibit nicht gefunden ({e}). Sleepless braucht unter Linux systemd."))?;
    // Lehnt logind ab (z. B. keine Berechtigung), endet der Prozess sofort mit einer Meldung
    thread::sleep(Duration::from_millis(300));
    if let Ok(Some(status)) = child.try_wait() {
        let mut msg = String::new();
        if let Some(mut e) = child.stderr.take() { use std::io::Read; let _ = e.read_to_string(&mut msg); }
        return Err(format!("Das System hat die Sperre abgelehnt ({status}): {}", msg.trim()));
    }
    *g = Some(child);
    Ok(())
}

#[cfg(target_os = "linux")]
fn linux_off(state: &Awake) {
    if let Some(mut c) = state.inhibit.lock().unwrap().take() { let _ = c.kill(); let _ = c.wait(); }
}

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

/// Ausschalten: unter Linux die Sperre lösen, unter Windows den alten Wert zurückstellen
pub fn restore(app: &AppHandle) -> Result<(), String> {
    #[cfg(target_os = "linux")]
    { if let Some(s) = app.try_state::<Awake>() { linux_off(&s); } return Ok(()); }
    #[allow(unreachable_code)]
    restore_windows(app)
}

/// Alten Wert zurückstellen, falls Lenzo ihn geändert hat (auch nach einem Absturz beim nächsten Start)
#[allow(dead_code)]
fn restore_windows(app: &AppHandle) -> Result<(), String> {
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
    #[cfg(target_os = "linux")]
    { return linux_on(&state); }
    #[cfg(target_os = "macos")]
    { return Err("Sleepless gibt es zurzeit für Windows und Linux.".into()); }
    #[allow(unreachable_code)]
    awake_windows(&app, &state)
}

#[allow(dead_code)]
fn awake_windows(app: &AppHandle, state: &State<Awake>) -> Result<(), String> {
    let app = app.clone();
    let path = backup_path(&app)?;
    if !path.exists() {
        let (ac, dc) = current_lid();
        fs::create_dir_all(path.parent().ok_or("Kein App-Ordner.")?).map_err(|e| e.to_string())?;
        fs::write(&path, format!("{ac} {dc}")).map_err(|e| e.to_string())?;
    }
    if let Err(e) = set_lid(0, 0) { let _ = restore_windows(&app); return Err(e); }
    if !state.on.swap(true, Ordering::SeqCst) { hold_awake(state.on.clone()); }
    Ok(())
}

/// Ladestand in Prozent, und ob der Laptop gerade vom Akku lebt
#[derive(serde::Serialize, Debug, PartialEq)]
pub struct Battery { percent: u8, discharging: bool }

/// None ohne Akku (oder wo Lenzo ihn nicht lesen kann)
#[tauri::command(async)]
pub fn battery_status() -> Option<Battery> {
    #[cfg(debug_assertions)]
    if let Ok(dir) = std::env::var("LENZO_TEST_BATTERY") { return battery_in(std::path::Path::new(&dir)); }
    #[cfg(windows)]
    {
        use windows_sys::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
        let mut s: SYSTEM_POWER_STATUS = unsafe { std::mem::zeroed() };
        if unsafe { GetSystemPowerStatus(&mut s) } == 0 { return None; }
        // 128 heisst «kein Akku», 255 «unbekannt»
        if s.BatteryFlag & 128 != 0 || s.BatteryLifePercent > 100 { return None; }
        return Some(Battery { percent: s.BatteryLifePercent, discharging: s.ACLineStatus == 0 });
    }
    #[allow(unreachable_code)]
    battery_in(std::path::Path::new("/sys/class/power_supply"))
}

/// Alle Akkus des Laptops zusammen. Maus und Kopfhörer melden sich dort auch, zählen aber nicht.
fn battery_in(dir: &std::path::Path) -> Option<Battery> {
    let (mut sum, mut n, mut discharging) = (0u32, 0u32, false);
    for e in fs::read_dir(dir).ok()?.flatten() {
        let read = |f: &str| fs::read_to_string(e.path().join(f)).map(|s| s.trim().to_string()).unwrap_or_default();
        if read("type") != "Battery" || read("scope") == "Device" { continue; }
        let Ok(p) = read("capacity").parse::<u32>() else { continue };
        sum += p.min(100);
        n += 1;
        discharging |= read("status") == "Discharging";
    }
    (n > 0).then(|| Battery { percent: (sum / n) as u8, discharging })
}

#[cfg(test)]
mod tests {
    #[test]
    fn battery_of_the_laptop_only() {
        let dir = std::env::temp_dir().join(format!("lenzo-akku-{}", std::process::id()));
        let put = |name: &str, files: &[(&str, &str)]| { let d = dir.join(name); std::fs::create_dir_all(&d).unwrap(); for (f, t) in files { std::fs::write(d.join(f), t).unwrap(); } };
        put("AC", &[("type", "Mains\n")]);
        put("maus", &[("type", "Battery\n"), ("scope", "Device\n"), ("capacity", "3\n"), ("status", "Discharging\n")]);
        assert_eq!(super::battery_in(&dir), None);
        put("BAT0", &[("type", "Battery\n"), ("capacity", "18\n"), ("status", "Discharging\n")]);
        assert_eq!(super::battery_in(&dir), Some(super::Battery { percent: 18, discharging: true }));
        put("BAT0", &[("status", "Charging\n")]);
        assert_eq!(super::battery_in(&dir), Some(super::Battery { percent: 18, discharging: false }));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn reads_reg_output() {
        let out = "\r\nHKEY_LOCAL_MACHINE\\SYSTEM\\...\r\n    ACSettingIndex    REG_DWORD    0x1\r\n";
        assert_eq!(super::parse_reg_dword(out), Some(1));
        assert_eq!(super::parse_reg_dword("    DCSettingIndex    REG_DWORD    0x0"), Some(0));
        assert_eq!(super::parse_reg_dword("Fehler: nicht gefunden"), None);
    }

    #[test]
    fn linux_lock_follows_lenzo() {
        let a = super::inhibit_args(4242);
        assert!(a.contains(&"--what=handle-lid-switch:sleep:idle".to_string()), "Zuklappen muss mit gesperrt sein");
        assert!(a.contains(&"--mode=block".to_string()));
        assert_eq!(&a[a.len() - 4..], ["tail", "--pid=4242", "-f", "/dev/null"], "endet mit dem Lenzo-Prozess");
    }
}
