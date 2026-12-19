// Sleepless mit Hotspot: Ist das Internet weg, verbindet Lenzo den gewählten Handy-Hotspot. Ist danach ein bekanntes
// WLAN wieder in Reichweite, geht es dorthin zurück (spart Handy-Daten). Nur solange Sleepless an ist.
// Linux: NetworkManager (nmcli). Windows: netsh wlan. Der Hotspot ist ein gespeichertes WLAN des Systems.
use crate::proc::NoWindow;
use serde_json::json;
use std::{
    net::{SocketAddr, TcpStream},
    process::Command,
    sync::{atomic::{AtomicU64, Ordering}, Arc, Mutex},
    thread,
    time::Duration,
};
use tauri::{AppHandle, Emitter, State};

/// Alle so viele Sekunden prüfen
const TICK: u64 = 10;
/// So viele Prüfungen ohne Internet, bevor Lenzo auf den Hotspot wechselt (30 s)
const OFFLINE_TICKS: u32 = 3;
/// Auf dem Hotspot so oft nach einem bekannten WLAN schauen (alle 60 s)
const BACK_TICKS: u32 = 6;

#[derive(Default)]
pub struct Watch {
    hotspot: Mutex<Option<String>>,
    /// Jede neue Einstellung bekommt eine Nummer; ein alter Wächter sieht die neue Nummer und hört auf
    generation: Arc<AtomicU64>,
}

/// Was der Wächter als Nächstes tut
#[derive(Debug, PartialEq)]
pub enum Step {
    Wait,
    ToHotspot,
    Back(String),
}

/// Zustand des Wächters zwischen zwei Prüfungen
#[derive(Default, Debug)]
pub struct Memory {
    offline: u32,
    /// Lenzo selbst hat auf den Hotspot gewechselt (nur dann geht es auch zurück)
    switched: bool,
    since_check: u32,
}

/// Entscheidet aus dem Zustand, ob gewechselt wird. `visible` sind bekannte WLANs in Reichweite (ohne Hotspot).
pub fn decide(m: &mut Memory, online: bool, current: Option<&str>, hotspot: &str, visible: &[String]) -> Step {
    let on_hotspot = current == Some(hotspot);
    if !on_hotspot { m.switched = false; }
    if online { m.offline = 0; } else { m.offline += 1; }
    if !online && !on_hotspot && m.offline >= OFFLINE_TICKS {
        m.offline = 0;
        m.switched = true;
        m.since_check = 0;
        return Step::ToHotspot;
    }
    if on_hotspot && m.switched {
        m.since_check += 1;
        if m.since_check >= BACK_TICKS {
            m.since_check = 0;
            if let Some(w) = visible.first() { return Step::Back(w.clone()); }
        }
    }
    Step::Wait
}

/// Internet erreichbar? Zwei bekannte Adressen, kurze Wartezeit. Funktioniert gleich unter Linux und Windows.
fn online() -> bool {
    ["1.1.1.1:443", "8.8.8.8:53"].iter().any(|a| {
        a.parse::<SocketAddr>().map(|s| TcpStream::connect_timeout(&s, Duration::from_secs(3)).is_ok()).unwrap_or(false)
    })
}

fn run(cmd: &str, args: &[&str]) -> Option<String> {
    let o = Command::new(cmd).args(args).no_window().output().ok()?;
    o.status.success().then(|| String::from_utf8_lossy(&o.stdout).into_owned())
}

/// nmcli -t: «Name:Typ», Doppelpunkte im Namen sind mit \ geschützt
pub fn parse_nmcli(out: &str, kind: &str) -> Vec<String> {
    out.lines()
        .filter_map(|l| {
            let mut fields = Vec::new();
            let (mut cur, mut esc) = (String::new(), false);
            for c in l.chars() {
                match (esc, c) {
                    (true, _) => { cur.push(c); esc = false; }
                    (false, '\\') => esc = true,
                    (false, ':') => fields.push(std::mem::take(&mut cur)),
                    _ => cur.push(c),
                }
            }
            fields.push(cur);
            (fields.len() >= 2 && fields[1] == kind && !fields[0].is_empty()).then(|| fields[0].clone())
        })
        .collect()
}

/// netsh: Zeilen «    Profil für alle Benutzer : Name» (Sprache egal, nur der Teil nach « : » zählt)
pub fn parse_netsh_profiles(out: &str) -> Vec<String> {
    out.lines()
        .filter(|l| l.starts_with("    ") && l.contains(" : "))
        .filter_map(|l| l.split_once(" : ").map(|(_, n)| n.trim().to_string()))
        .filter(|n| !n.is_empty())
        .collect()
}

/// netsh wlan show networks / show interfaces: Zeilen «SSID 1 : Name» bzw. «    SSID   : Name» (nicht BSSID)
pub fn parse_netsh_ssids(out: &str) -> Vec<String> {
    out.lines()
        .map(str::trim)
        .filter(|l| l.starts_with("SSID"))
        .filter_map(|l| l.split_once(" : ").map(|(_, n)| n.trim().to_string()))
        .filter(|n| !n.is_empty())
        .collect()
}

/// Gespeicherte WLANs des Systems
fn saved() -> Vec<String> {
    if cfg!(target_os = "linux") {
        run("nmcli", &["-t", "-f", "NAME,TYPE", "connection", "show"]).map(|o| parse_nmcli(&o, "802-11-wireless")).unwrap_or_default()
    } else if cfg!(windows) {
        run("netsh", &["wlan", "show", "profiles"]).map(|o| parse_netsh_profiles(&o)).unwrap_or_default()
    } else {
        Vec::new()
    }
}

/// Aktives WLAN (Name des gespeicherten Profils)
fn current() -> Option<String> {
    if cfg!(target_os = "linux") {
        run("nmcli", &["-t", "-f", "NAME,TYPE", "connection", "show", "--active"]).and_then(|o| parse_nmcli(&o, "802-11-wireless").into_iter().next())
    } else if cfg!(windows) {
        run("netsh", &["wlan", "show", "interfaces"]).and_then(|o| parse_netsh_ssids(&o).into_iter().next())
    } else {
        None
    }
}

/// Bekannte WLANs in Reichweite, ohne den Hotspot
fn visible_known(hotspot: &str) -> Vec<String> {
    let seen = if cfg!(target_os = "linux") {
        run("nmcli", &["-t", "-f", "SSID", "device", "wifi", "list", "--rescan", "yes"]).map(|o| o.lines().map(|l| l.replace("\\:", ":")).collect::<Vec<_>>()).unwrap_or_default()
    } else if cfg!(windows) {
        run("netsh", &["wlan", "show", "networks"]).map(|o| parse_netsh_ssids(&o)).unwrap_or_default()
    } else {
        Vec::new()
    };
    saved().into_iter().filter(|n| n != hotspot && seen.contains(n)).collect()
}

fn connect(name: &str) -> bool {
    if cfg!(target_os = "linux") {
        run("nmcli", &["connection", "up", "id", name]).is_some()
    } else if cfg!(windows) {
        run("netsh", &["wlan", "connect", &format!("name={name}")]).is_some()
    } else {
        false
    }
}

#[tauri::command]
pub fn wifi_saved() -> Vec<String> {
    let mut v = saved();
    v.sort();
    v.dedup();
    v
}

/// Wächter an (mit Hotspot) oder aus (None). Wird von Sleepless aufgerufen.
#[tauri::command]
pub fn net_watch_set(app: AppHandle, state: State<Watch>, hotspot: Option<String>) -> Result<(), String> {
    let hotspot = hotspot.filter(|h| !h.trim().is_empty());
    *state.hotspot.lock().map_err(|e| e.to_string())? = hotspot.clone();
    let gen = state.generation.fetch_add(1, Ordering::SeqCst) + 1;
    let Some(hotspot) = hotspot else { return Ok(()) };
    if !(cfg!(target_os = "linux") || cfg!(windows)) { return Err("Der Hotspot-Wechsel geht unter Windows und Linux.".into()); }
    let generation = state.generation.clone();
    thread::spawn(move || {
        let mut m = Memory::default();
        while generation.load(Ordering::SeqCst) == gen {
            let is_online = online();
            let cur = current();
            // Nach bekannten WLANs nur suchen, wenn es gleich gebraucht wird (Suchen kostet ein paar Sekunden)
            let need_scan = cur.as_deref() == Some(hotspot.as_str()) && m.switched && m.since_check + 1 >= BACK_TICKS;
            let visible = if need_scan { visible_known(&hotspot) } else { Vec::new() };
            match decide(&mut m, is_online, cur.as_deref(), &hotspot, &visible) {
                Step::ToHotspot => {
                    let ok = connect(&hotspot);
                    let _ = app.emit("net-switch", json!({ "to": hotspot, "hotspot": true, "ok": ok }));
                }
                Step::Back(wifi) => {
                    let ok = connect(&wifi) && { thread::sleep(Duration::from_secs(8)); online() };
                    if !ok { connect(&hotspot); m.switched = true; }
                    let _ = app.emit("net-switch", json!({ "to": if ok { &wifi } else { &hotspot }, "hotspot": !ok, "ok": ok }));
                }
                Step::Wait => {}
            }
            thread::sleep(Duration::from_secs(TICK));
        }
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wechselt_erst_nach_30_sekunden_ohne_internet() {
        let mut m = Memory::default();
        assert_eq!(decide(&mut m, false, Some("Schule"), "Handy", &[]), Step::Wait);
        assert_eq!(decide(&mut m, false, Some("Schule"), "Handy", &[]), Step::Wait);
        assert_eq!(decide(&mut m, false, None, "Handy", &[]), Step::ToHotspot);
        // Internet kurz da: Zähler fängt neu an
        let mut m = Memory::default();
        decide(&mut m, false, None, "Handy", &[]);
        decide(&mut m, true, None, "Handy", &[]);
        assert_eq!(decide(&mut m, false, None, "Handy", &[]), Step::Wait);
    }

    #[test]
    fn geht_zurueck_ins_wlan_nur_wenn_lenzo_gewechselt_hat() {
        let mut m = Memory::default();
        for _ in 0..3 { decide(&mut m, false, None, "Handy", &[]); }
        let schule = vec!["Schule".to_string()];
        for _ in 0..5 { assert_eq!(decide(&mut m, true, Some("Handy"), "Handy", &schule), Step::Wait); }
        assert_eq!(decide(&mut m, true, Some("Handy"), "Handy", &schule), Step::Back("Schule".into()));
        // Selbst auf den Hotspot gewechselt: Lenzo lässt es so
        let mut m = Memory::default();
        for _ in 0..10 { assert_eq!(decide(&mut m, true, Some("Handy"), "Handy", &schule), Step::Wait); }
    }

    #[test]
    fn liest_nmcli_und_netsh() {
        let nm = "Iphone 16 von Ilian:802-11-wireless\nWN\\:5G:802-11-wireless\ntailscale0:tun\n";
        assert_eq!(parse_nmcli(nm, "802-11-wireless"), vec!["Iphone 16 von Ilian", "WN:5G"]);
        let prof = "Profile auf Schnittstelle WLAN:\n\nGruppenrichtlinienprofile (schreibgeschützt)\n---------------------------------\n    <Kein>\n\nBenutzerprofile\n---------------\n    Profil für alle Benutzer : Schule\n    Profil für alle Benutzer : iPhone von Ilian\n";
        assert_eq!(parse_netsh_profiles(prof), vec!["Schule", "iPhone von Ilian"]);
        let nets = "SSID 1 : Schule\n    Netzwerktyp             : Infrastruktur\n    BSSID 1                 : aa:bb\nSSID 2 : iPhone von Ilian\n";
        assert_eq!(parse_netsh_ssids(nets), vec!["Schule", "iPhone von Ilian"]);
        let iface = "    Name                   : WLAN\n    SSID                   : Schule\n    BSSID                  : aa:bb\n";
        assert_eq!(parse_netsh_ssids(iface), vec!["Schule"]);
    }
}
