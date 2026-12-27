// Sleepless mit Hotspot: Ist das Internet weg, verbindet Lenzo den gewählten Handy-Hotspot. Ist danach ein bekanntes
// WLAN wieder in Reichweite, geht es dorthin zurück (spart Handy-Daten). Nur solange Sleepless an ist.
// Linux: NetworkManager (nmcli), und Bluetooth, wenn der Hotspot im WLAN nicht zu sehen ist. Windows: netsh wlan. Der Hotspot ist ein gespeichertes WLAN des Systems.
use crate::proc::NoWindow;
use serde_json::json;
use std::{
    net::{SocketAddr, TcpStream, ToSocketAddrs},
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
    /// Bluetooth-Verbindung, die Lenzo selbst aufgebaut hat
    bt: Arc<Mutex<Option<String>>>,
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

/// Für Aufträge, die ohne Netz stehen geblieben sind: geht es wieder?
#[tauri::command(async)]
pub fn net_online() -> bool {
    // Nur für Tests an der App: solange diese Datei da ist, gilt das Netz als weg
    #[cfg(debug_assertions)]
    if let Ok(f) = std::env::var("LENZO_TEST_OFFLINE") { return !std::path::Path::new(&f).exists(); }
    // Schulen und Firmen sperren die zwei Adressen oben manchmal. Darum zählt auch, ob ein Anbieter zu erreichen ist.
    online() || ["api.anthropic.com:443", "chatgpt.com:443", "github.com:443"].iter().any(|h| {
        h.to_socket_addrs().is_ok_and(|mut a| a.any(|s| TcpStream::connect_timeout(&s, Duration::from_secs(3)).is_ok()))
    })
}

fn run(cmd: &str, args: &[&str]) -> Option<String> {
    let o = Command::new(cmd).args(args).no_window().output().ok()?;
    o.status.success().then(|| String::from_utf8_lossy(&o.stdout).into_owned())
}

/// nmcli -t: Felder mit Doppelpunkt getrennt, Doppelpunkte im Inhalt sind mit \ geschützt
fn fields(line: &str) -> Vec<String> {
    let mut out = Vec::new();
    let (mut cur, mut esc) = (String::new(), false);
    for c in line.chars() {
        match (esc, c) {
            (true, _) => { cur.push(c); esc = false; }
            (false, '\\') => esc = true,
            (false, ':') => out.push(std::mem::take(&mut cur)),
            _ => cur.push(c),
        }
    }
    out.push(cur);
    out
}

/// «Name:Typ» → alle Namen dieses Typs
pub fn parse_nmcli(out: &str, kind: &str) -> Vec<String> {
    out.lines().map(fields).filter(|f| f.len() >= 2 && f[1] == kind && !f[0].is_empty()).map(|mut f| f.swap_remove(0)).collect()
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

/// Alle WLANs in Reichweite
fn in_range() -> Vec<String> {
    if cfg!(target_os = "linux") {
        run("nmcli", &["-t", "-f", "SSID", "device", "wifi", "list", "--rescan", "yes"]).map(|o| o.lines().map(|l| l.replace("\\:", ":")).collect::<Vec<_>>()).unwrap_or_default()
    } else if cfg!(windows) {
        run("netsh", &["wlan", "show", "networks"]).map(|o| parse_netsh_ssids(&o)).unwrap_or_default()
    } else {
        Vec::new()
    }
}

/// Bekannte WLANs in Reichweite, ohne den Hotspot
fn visible_known(hotspot: &str) -> Vec<String> {
    let seen = in_range();
    saved().into_iter().filter(|n| n != hotspot && seen.contains(n)).collect()
}

fn connect(name: &str) -> bool {
    if cfg!(target_os = "linux") {
        run("nmcli", &["-w", "30", "connection", "up", "id", name]).is_some()
    } else if cfg!(windows) {
        run("netsh", &["wlan", "connect", &format!("name={name}")]).is_some()
    } else {
        false
    }
}

// ---- Bluetooth (nur Linux) ----
// Ein gesperrtes iPhone versteckt seinen Hotspot im WLAN, über Bluetooth nimmt es den Laptop trotzdem an. Das ist langsamer,
// darum nur, wenn der Hotspot im WLAN nicht zu sehen ist. NetworkManager legt die Verbindung nach dem Koppeln selbst an
// und nennt sie «<Handy> Network».
const BT_SUFFIX: &str = " Network";

/// Bluetooth-Verbindung, die zum gewählten Hotspot gehört
pub fn bt_for(hotspot: &str, bluetooth: &[String]) -> Option<String> {
    bluetooth.iter().find(|b| *b == hotspot || b.strip_suffix(BT_SUFFIX) == Some(hotspot)).cloned()
}

fn bt_saved() -> Vec<String> {
    if !cfg!(target_os = "linux") { return Vec::new(); }
    run("nmcli", &["-t", "-f", "NAME,TYPE", "connection", "show"]).map(|o| parse_nmcli(&o, "bluetooth")).unwrap_or_default()
}

/// Gerät der aktiven Verbindung: für WLAN und (mit Namen) für Bluetooth
fn device_of(kind: &str, name: Option<&str>) -> Option<(String, String)> {
    if !cfg!(target_os = "linux") { return None; }
    run("nmcli", &["-t", "-f", "NAME,TYPE,DEVICE", "connection", "show", "--active"]).and_then(|o| find_device(&o, kind, name))
}
/// «Name:Typ:Gerät» → (Name, Gerät)
pub fn find_device(out: &str, kind: &str, name: Option<&str>) -> Option<(String, String)> {
    out.lines().map(fields).find(|f| f.len() >= 3 && f[1] == kind && !f[2].is_empty() && name.is_none_or(|n| f[0] == n)).map(|f| (f[0].clone(), f[2].clone()))
}
const WIFI: &str = "802-11-wireless";

/// Bluetooth verbinden. Hängt der Laptop noch an einem WLAN ohne Internet, bekommt Bluetooth den Vorrang.
fn bt_up(id: &str) -> bool {
    // Ein iPhone trennt den ersten Versuch manchmal gleich wieder, der nächste klappt
    let up = (0..3).any(|n| {
        if n > 0 { thread::sleep(Duration::from_secs(2)); }
        run("nmcli", &["-w", "25", "connection", "up", "id", id]).is_some()
    });
    if !up { return false; }
    if device_of(WIFI, None).is_some() { bt_first(id); }
    true
}
/// Gilt nur, bis die Verbindung endet. An den gespeicherten Einstellungen ändert sich nichts.
fn bt_first(id: &str) {
    if let Some((_, dev)) = device_of("bluetooth", Some(id)) { run("nmcli", &["device", "modify", &dev, "ipv4.route-metric", "50", "ipv6.route-metric", "50"]); }
}
fn bt_down(id: &str) { run("nmcli", &["-w", "10", "connection", "down", "id", id]); }

/// Internet über genau dieses Gerät? So zeigt sich, ob das WLAN taugt, bevor Bluetooth getrennt wird.
#[cfg(target_os = "linux")]
fn online_via(dev: &str) -> bool {
    use socket2::{Domain, Socket, Type};
    ["1.1.1.1:443", "8.8.8.8:53"].iter().any(|a| {
        let Ok(to) = a.parse::<SocketAddr>() else { return false };
        Socket::new(Domain::IPV4, Type::STREAM, None).is_ok_and(|s| s.bind_device(Some(dev.as_bytes())).is_ok() && s.connect_timeout(&to.into(), Duration::from_secs(3)).is_ok())
    })
}
#[cfg(not(target_os = "linux"))]
fn online_via(_: &str) -> bool { false }

/// Handy verbinden: im WLAN, wenn es dort zu sehen ist, sonst über Bluetooth. Some(Some(id)) = über diese Bluetooth-Verbindung.
fn to_hotspot(hotspot: &str) -> Option<Option<String>> {
    let Some(bt) = bt_for(hotspot, &bt_saved()) else { return connect(hotspot).then_some(None) };
    if saved().iter().any(|n| n == hotspot) && in_range().iter().any(|n| n == hotspot) && connect(hotspot) { return Some(None); }
    bt_up(&bt).then_some(Some(bt))
}

/// Beim Ausschalten und Beenden: Hängt der Laptop wieder an einem WLAN, wird Bluetooth getrennt. Sonst bleibt es, damit du online bleibst.
pub fn release(state: &Watch) {
    let Some(bt) = state.bt.lock().ok().and_then(|mut b| b.take()) else { return };
    if device_of(WIFI, None).is_some() { bt_down(&bt); }
}

/// Geht Bluetooth zu diesem Handy? None = auf diesem System nicht vorgesehen
#[tauri::command]
pub async fn hotspot_bluetooth(hotspot: String) -> Option<bool> {
    if !cfg!(target_os = "linux") { return None; }
    tauri::async_runtime::spawn_blocking(move || bt_for(&hotspot, &bt_saved()).is_some()).await.ok()
}

#[tauri::command]
pub fn wifi_saved() -> Vec<String> {
    let mut v = saved();
    // Handys, die nur über Bluetooth gekoppelt sind
    v.extend(bt_saved().iter().map(|b| b.strip_suffix(BT_SUFFIX).unwrap_or(b).to_string()));
    v.sort();
    v.dedup();
    v
}

/// Wächter an (mit Hotspot) oder aus (None). Wird von Sleepless aufgerufen.
#[tauri::command]
pub fn net_watch_set(app: AppHandle, state: State<Watch>, hotspot: Option<String>) -> Result<(), String> {
    let hotspot = hotspot.filter(|h| !h.trim().is_empty());
    {
        let mut now = state.hotspot.lock().map_err(|e| e.to_string())?;
        // Läuft schon (z. B. die Oberfläche hat neu geladen): weiterlaufen lassen, sonst fiele die Verbindung weg
        if hotspot.is_some() && *now == hotspot { return Ok(()); }
        *now = hotspot.clone();
    }
    let gen = state.generation.fetch_add(1, Ordering::SeqCst) + 1;
    release(&state);
    let Some(hotspot) = hotspot else { return Ok(()) };
    if !(cfg!(target_os = "linux") || cfg!(windows)) { return Err("Der Hotspot-Wechsel geht unter Windows und Linux.".into()); }
    let (generation, bt) = (state.generation.clone(), state.bt.clone());
    thread::spawn(move || {
        let mut m = Memory::default();
        // Lenzo wurde unterwegs neu gestartet, und Bluetooth läuft noch von vorher: übernehmen, damit es später zurückgeht
        if device_of(WIFI, None).is_none() {
            if let Some(id) = bt_for(&hotspot, &bt_saved()).filter(|id| device_of("bluetooth", Some(id)).is_some()) {
                m.switched = true;
                *bt.lock().unwrap() = Some(id);
            }
        }
        while generation.load(Ordering::SeqCst) == gen {
            if let Some((to, hotspot, ok, over)) = tick(&mut m, &bt, &hotspot) {
                let _ = app.emit("net-switch", json!({ "to": to, "hotspot": hotspot, "ok": ok, "bluetooth": over }));
            }
            thread::sleep(Duration::from_secs(TICK));
        }
    });
    Ok(())
}

/// Eine Prüfung. Gibt zurück, was zu melden ist: (Netz, ist es der Hotspot, geklappt, über Bluetooth)
fn tick(m: &mut Memory, bt: &Mutex<Option<String>>, hotspot: &str) -> Option<(String, bool, bool, bool)> {
    let is_online = online();
    let wifi = device_of(WIFI, None);
    let over = bt.lock().unwrap().clone().filter(|id| device_of("bluetooth", Some(id)).is_some());
    if let Some(id) = &over {
        if let Some((name, dev)) = &wifi {
            // Das System ist von selbst wieder in einem WLAN. Hat es Internet, braucht es Bluetooth nicht mehr.
            if online_via(dev) {
                bt_down(id);
                *bt.lock().unwrap() = None;
                if name == hotspot { return None; }
                *m = Memory::default();
                return Some((name.clone(), false, true, false));
            }
            if !is_online { bt_first(id); }
        }
    } else { *bt.lock().unwrap() = None; }
    let cur = if over.is_some() { Some(hotspot.to_string()) } else { current() };
    // Nach bekannten WLANs nur suchen, wenn es gleich gebraucht wird (Suchen kostet ein paar Sekunden)
    let need_scan = cur.as_deref() == Some(hotspot) && m.switched && m.since_check + 1 >= BACK_TICKS;
    let visible = if need_scan { visible_known(hotspot) } else { Vec::new() };
    match decide(m, is_online, cur.as_deref(), hotspot, &visible) {
        Step::ToHotspot => {
            let via = to_hotspot(hotspot);
            let over = via.clone().flatten();
            *bt.lock().unwrap() = over.clone();
            Some((hotspot.to_string(), true, via.is_some(), over.is_some()))
        }
        // Bluetooth bleibt verbunden, bis das WLAN wirklich Internet hat. Das prüft der nächste Durchgang.
        Step::Back(name) if over.is_some() => {
            if wifi.is_none_or(|(n, _)| n != name) { connect(&name); }
            None
        }
        Step::Back(name) => {
            if connect(&name) && { thread::sleep(Duration::from_secs(8)); online() } { return Some((name, false, true, false)); }
            // Das WLAN hat kein Internet: zurück zum Handy, gemeldet wird nur, wenn auch das nicht geht
            let via = to_hotspot(hotspot);
            m.switched = true;
            *bt.lock().unwrap() = via.clone().flatten();
            via.is_none().then(|| (hotspot.to_string(), true, false, false))
        }
        Step::Wait => None,
    }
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

    #[test]
    fn findet_die_bluetooth_verbindung_zum_handy() {
        let bt = vec!["Kopfhörer Network".to_string(), "Iphone 16 von Ilian Network".to_string()];
        assert_eq!(bt_for("Iphone 16 von Ilian", &bt).as_deref(), Some("Iphone 16 von Ilian Network"));
        assert_eq!(bt_for("Iphone 16 von Ilian Network", &bt).as_deref(), Some("Iphone 16 von Ilian Network"));
        assert_eq!(bt_for("Iphone 16", &bt), None);
    }

    #[test]
    fn findet_das_geraet_der_aktiven_verbindung() {
        let out = "WN\\:5G:802-11-wireless:wlp0s20f3\nHandy Network:bluetooth:84\\:0F\\:4C\nlo:loopback:lo\n";
        assert_eq!(find_device(out, WIFI, None), Some(("WN:5G".into(), "wlp0s20f3".into())));
        assert_eq!(find_device(out, "bluetooth", Some("Handy Network")), Some(("Handy Network".into(), "84:0F:4C".into())));
        assert_eq!(find_device(out, "bluetooth", Some("Anderes")), None);
    }

    /// Mit echtem Handy, das WLAN bleibt an: LENZO_HOTSPOT="Mein Handy" cargo test --lib net::tests::echt -- --ignored --nocapture
    #[cfg(target_os = "linux")]
    #[test]
    #[ignore]
    fn echt_ueber_bluetooth_und_zurueck() {
        let hotspot = std::env::var("LENZO_HOTSPOT").unwrap();
        let id = bt_for(&hotspot, &bt_saved()).expect("Handy nicht gekoppelt");
        let (wifi, wlan) = device_of(WIFI, None).expect("braucht ein WLAN");
        assert!(bt_up(&id));
        thread::sleep(Duration::from_secs(4));
        let route = run("ip", &["route", "get", "1.1.1.1"]).unwrap();
        println!("Weg mit Bluetooth: {}", route.lines().next().unwrap_or(""));
        let (bt_online, wlan_online) = (online(), online_via(&wlan));
        let state = Mutex::new(Some(id.clone()));
        let said = tick(&mut Memory { switched: true, ..Memory::default() }, &state, &hotspot);
        bt_down(&id);
        println!("online {bt_online}, WLAN {wlan_online}, gemeldet {said:?}");
        assert!(!route.contains(&wlan), "Bluetooth hat keinen Vorrang");
        assert!(bt_online && wlan_online);
        assert_eq!(said, Some((wifi, false, true, false)));
        assert!(state.lock().unwrap().is_none() && device_of("bluetooth", Some(&id)).is_none());
    }

    /// Der ganze Weg, trennt das WLAN für etwa zwei Minuten: LENZO_HOTSPOT="Mein Handy" cargo test --lib net::tests::ganz -- --ignored --nocapture
    #[cfg(target_os = "linux")]
    #[test]
    #[ignore]
    fn ganz_ohne_wlan_und_zurueck() {
        let hotspot = std::env::var("LENZO_HOTSPOT").unwrap();
        let (_, wlan) = device_of(WIFI, None).expect("braucht ein WLAN");
        run("nmcli", &["device", "disconnect", &wlan]).unwrap();
        let (state, mut m, start, mut said) = (Mutex::new(None), Memory::default(), std::time::Instant::now(), Vec::new());
        while start.elapsed() < Duration::from_secs(240) && said.len() < 2 {
            if let Some(s) = tick(&mut m, &state, &hotspot) {
                println!("{:>3} s: {s:?}, online: {}", start.elapsed().as_secs(), online());
                said.push(s);
            }
            if said.len() < 2 { thread::sleep(Duration::from_secs(TICK)); }
        }
        if let Some(id) = state.lock().unwrap().take() { bt_down(&id); }
        if device_of(WIFI, None).is_none() { run("nmcli", &["device", "connect", &wlan]); }
        assert!(said.len() == 2 && said[0].1 && said[0].2 && !said[1].1 && said[1].2, "{said:?}");
    }
}
