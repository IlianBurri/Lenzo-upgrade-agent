// Ein Bild der Seite fürs Handy, genau auf dem Stand, den du dort übernehmen kannst. Entweder von der App, die dafür
// kurz läuft (preview.rs, nur mit deiner Erlaubnis), oder von einer einfachen Seite ohne Startbefehl: die gibt Lenzo selbst heraus.
// Das Fenster dafür ist eigen, privat (ohne deine Anmeldungen), unsichtbar und kommt nicht aus der App hinaus.
use crate::{copies::copy_of, files::Root, outbox::{Kind, Out, Rows}, preview, telegram, tester};
use std::{
    fs,
    io::{BufRead, BufReader, Read, Write},
    net::{TcpListener, TcpStream},
    path::{Path, PathBuf},
    sync::{atomic::{AtomicBool, Ordering}, Arc, Mutex},
    time::{Duration, Instant},
};
use tauri::{AppHandle, Manager, State, Url};

#[cfg(not(target_os = "linux"))]
const LABEL: &str = "handybild";
static ONE: Mutex<()> = Mutex::new(());

/// Läuft schon eine App zum Ausprobieren oder ein Test? Dann stört Lenzo sie nicht für ein Bild.
#[tauri::command(async)]
pub fn phone_busy(app: AppHandle) -> bool { preview::active(&app) || tester::active(&app) }

/// Datei zu einer Adresse. Nur was im Ordner liegt, und nichts Verstecktes (.env, .git).
fn file_for(base: &Path, target: &str) -> Option<PathBuf> {
    let raw = target.split(['?', '#']).next()?.as_bytes();
    let mut out = vec![];
    let mut i = 0;
    while i < raw.len() {
        if raw[i] == b'%' { out.push(u8::from_str_radix(std::str::from_utf8(raw.get(i + 1..i + 3)?).ok()?, 16).ok()?); i += 3; } else { out.push(raw[i]); i += 1; }
    }
    let path = String::from_utf8(out).ok()?;
    let parts: Vec<&str> = path.split(['/', '\\']).filter(|p| !p.is_empty()).collect();
    if parts.iter().any(|p| p.starts_with('.') || p.contains(':')) { return None; }
    let mut full = base.to_path_buf();
    full.extend(parts);
    if full.is_dir() { full.push("index.html"); }
    let real = full.canonicalize().ok()?;
    (real.is_file() && real.starts_with(base.canonicalize().ok()?)).then_some(real)
}

fn mime(p: &Path) -> &'static str {
    match p.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase().as_str() {
        "html" | "htm" => "text/html; charset=utf-8", "css" => "text/css; charset=utf-8", "js" | "mjs" => "text/javascript; charset=utf-8",
        "json" => "application/json", "svg" => "image/svg+xml", "png" => "image/png", "jpg" | "jpeg" => "image/jpeg", "gif" => "image/gif",
        "webp" => "image/webp", "ico" => "image/x-icon", "woff" => "font/woff", "woff2" => "font/woff2", "ttf" => "font/ttf",
        _ => "application/octet-stream",
    }
}

fn answer(mut s: TcpStream, base: &Path, host: &str) -> std::io::Result<()> {
    s.set_read_timeout(Some(Duration::from_secs(5)))?;
    let mut head = BufReader::new(s.try_clone()?.take(16_384));
    let mut first = String::new();
    head.read_line(&mut first)?;
    // Nur wer genau diese Adresse aufruft, keine fremde Webseite über einen anderen Namen
    let mut ours = false;
    loop {
        let mut l = String::new();
        if head.read_line(&mut l)? == 0 || l.trim().is_empty() { break; }
        if let Some((k, v)) = l.split_once(':') { if k.eq_ignore_ascii_case("host") { ours = v.trim() == host; } }
    }
    let mut w = first.split_whitespace();
    let file = if ours && w.next() == Some("GET") { w.next().and_then(|t| file_for(base, t)) } else { None };
    let (code, kind, body) = match file.and_then(|f| fs::read(&f).ok().map(|b| (mime(&f), b))) { Some((k, b)) => ("200 OK", k, b), None => ("404 Not Found", "text/plain", vec![]) };
    s.write_all(format!("HTTP/1.1 {code}\r\nContent-Type: {kind}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n", body.len()).as_bytes())?;
    s.write_all(&body)
}

/// Gibt eine einfache Seite heraus, solange das Bild entsteht
struct Serve { url: Url, stop: Arc<AtomicBool> }
impl Drop for Serve { fn drop(&mut self) { self.stop.store(true, Ordering::SeqCst); } }
fn serve(base: PathBuf) -> Result<Serve, String> {
    let l = TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    l.set_nonblocking(true).map_err(|e| e.to_string())?;
    let host = l.local_addr().map_err(|e| e.to_string())?.to_string();
    let url = Url::parse(&format!("http://{host}/")).map_err(|e| e.to_string())?;
    let stop = Arc::new(AtomicBool::new(false));
    let end = stop.clone();
    std::thread::spawn(move || while !end.load(Ordering::SeqCst) {
        match l.accept() {
            Ok((s, _)) => { let (b, h) = (base.clone(), host.clone()); let _ = s.set_nonblocking(false); std::thread::spawn(move || { let _ = answer(s, &b, &h); }); }
            Err(_) => std::thread::sleep(Duration::from_millis(20)),
        }
    });
    Ok(Serve { url, stop })
}

/// Unter Linux zeichnet die Engine nur, was in einem gezeigten Fenster liegt. Ein Fenster im Speicher geht auch, ist aber
/// heikel: Passt die Grafik nicht, bricht die Engine den ganzen Prozess ab. Darum macht das ein eigener kleiner Prozess
/// (`lenzo --bild <Adresse> <Datei>`). Fällt er aus, fehlt nur das Bild, und Lenzo mit allen Agenten läuft weiter.
#[cfg(target_os = "linux")]
fn picture(app: &AppHandle, url: &Url) -> Result<Vec<u8>, String> {
    use std::process::{Command, Stdio};
    let dir = app.path().app_cache_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let file = dir.join("handybild.png");
    let _ = fs::remove_file(&file);
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let mut child = Command::new(exe).arg("--bild").arg(url.as_str()).arg(&file)
        .env("GDK_GL", "disable").env("WEBKIT_DISABLE_COMPOSITING_MODE", "1").env("WEBKIT_DISABLE_DMABUF_RENDERER", "1")
        .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().map_err(|e| e.to_string())?;
    let start = Instant::now();
    while child.try_wait().map_err(|e| e.to_string())?.is_none() {
        if start.elapsed() > Duration::from_secs(40) { let _ = child.kill(); let _ = child.wait(); break; }
        std::thread::sleep(Duration::from_millis(100));
    }
    let png = fs::read(&file).map_err(|_| "Das Bild der App kam nicht an.".to_string());
    let _ = fs::remove_file(&file);
    png
}

/// Der Hilfsprozess: Seite im Speicher öffnen, kurz warten, aufnehmen, fertig. Ohne Anmeldungen, ohne Downloads, ohne neue
/// Fenster, und nur die Adresse der App selbst.
#[cfg(target_os = "linux")]
pub fn shot_process(url: &str, file: &str) -> i32 {
    use gtk::{glib, prelude::*};
    use webkit2gtk::{gio, HardwareAccelerationPolicy, LoadEvent, NavigationPolicyDecision, NavigationPolicyDecisionExt, PolicyDecisionExt, PolicyDecisionType, SettingsExt, SnapshotOptions, SnapshotRegion, URIRequestExt, WebContext, WebContextExt, DownloadExt, WebView, WebViewExt};
    let Ok(home) = Url::parse(url) else { return 2 };
    if !tester::same_app(&home, &home) || gtk::init().is_err() { return 2; }
    let context = WebContext::new_ephemeral();
    context.connect_download_started(|_, d| d.cancel());
    let view = WebView::with_context(&context);
    if let Some(s) = WebViewExt::settings(&view) { s.set_hardware_acceleration_policy(HardwareAccelerationPolicy::Never); }
    view.connect_decide_policy(move |_, d, kind| {
        if kind == PolicyDecisionType::Response { return false; }
        let to = d.downcast_ref::<NavigationPolicyDecision>().and_then(|n| n.navigation_action()).and_then(|a| a.request()).and_then(|r| r.uri());
        let ok = kind == PolicyDecisionType::NavigationAction && to.and_then(|u| Url::parse(&u).ok()).is_some_and(|u| tester::same_app(&home, &u));
        if !ok { d.ignore(); }
        !ok
    });
    // Meldungsfenster hielten die Seite an
    view.connect_script_dialog(|_, _| true);
    let win = gtk::OffscreenWindow::new();
    win.set_default_size(1000, 720);
    view.set_size_request(1000, 720);
    win.add(&view);
    win.show_all();
    let shoot = {
        let (view, file, taken) = (view.clone(), file.to_string(), std::rc::Rc::new(std::cell::Cell::new(false)));
        move || {
            if taken.replace(true) { return; }
            let file = file.clone();
            view.snapshot(SnapshotRegion::Visible, SnapshotOptions::NONE, None::<&gio::Cancellable>, move |r| {
                if let Ok(s) = r { if let Ok(mut f) = fs::File::create(&file) { let _ = s.write_to_png(&mut f); } }
                gtk::main_quit();
            });
        }
    };
    let loaded = shoot.clone();
    // Viele Seiten zeichnen ihren Inhalt erst nach dem Laden
    view.connect_load_changed(move |_, e| if e == LoadEvent::Finished { let go = loaded.clone(); glib::timeout_add_local_once(Duration::from_millis(1200), go); });
    // Lädt etwas ewig, gilt das, was bis dahin zu sehen ist
    glib::timeout_add_local_once(Duration::from_secs(20), shoot);
    glib::timeout_add_local_once(Duration::from_secs(30), gtk::main_quit);
    view.load_uri(url);
    gtk::main();
    0
}

#[cfg(not(target_os = "linux"))]
fn close(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(LABEL) { let _ = w.destroy(); }
    let start = Instant::now();
    while app.get_webview_window(LABEL).is_some() && start.elapsed() < Duration::from_secs(3) { std::thread::sleep(Duration::from_millis(30)); }
}

/// Windows zeichnet ein verstecktes Fenster nicht: es steht darum weit neben dem Bildschirm
#[cfg(not(target_os = "linux"))]
fn picture(app: &AppHandle, url: &Url) -> Result<Vec<u8>, String> {
    use tauri::{webview::NewWindowResponse, WebviewUrl, WebviewWindowBuilder};
    close(app);
    let home = url.clone();
    let w = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::External(url.clone()))
        .title("Lenzo").inner_size(1000.0, 720.0).position(-20_000.0, -20_000.0).focused(false).skip_taskbar(true).incognito(true)
        .initialization_script(tester::WATCH)
        .on_navigation(move |u| tester::same_app(&home, u))
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .on_download(|_, _| false)
        .build().map_err(|e| e.to_string())?;
    crate::browsectl::settle_in(app, LABEL, Duration::from_secs(15), None);
    // Viele Seiten zeichnen ihren Inhalt erst nach dem Laden
    std::thread::sleep(Duration::from_millis(1200));
    let png = crate::shot::take(&w);
    close(app);
    png
}

/// Bild machen und ans Handy schicken: über Telegram, wenn es verbunden ist, und zurück an die Oberfläche für die eigene
/// Seite (phoneHub.ts). `None`: gerade läuft schon eine App. `page`: eine einfache Seite wie index.html, sonst muss die App für diesen Stand laufen.
#[tauri::command(async)]
#[allow(clippy::too_many_arguments)]
pub fn phone_shot(app: AppHandle, root: State<Root>, dir: String, agent: String, tree: String, page: Option<String>, caption: String, rows: Rows, to: String, key: String) -> Result<Option<String>, String> {
    let c = copy_of(&app, &root, &dir, &agent)?;
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let served;
    let url = match page {
        Some(p) => {
            if phone_busy(app.clone()) { return Ok(None); }
            if !crate::copies::PAGES.contains(&p.as_str()) { return Err("Diese Seite kennt Lenzo nicht.".into()); }
            let (path, _) = c.prepare_preview(&tree)?;
            served = serve(path.join(p).parent().ok_or("Diese Seite kennt Lenzo nicht.")?.to_path_buf())?;
            served.url.clone()
        }
        None => Url::parse(&preview::running(&app, &c.project, &agent, &tree).ok_or("Die App läuft nicht mehr.")?).map_err(|e| e.to_string())?,
    };
    let png = picture(&app, &url)?;
    let shown = crate::git::b64(&png);
    if !telegram::tg_ready() { return Ok(Some(shown)); }
    let folder = app.path().app_data_dir().map_err(|e| e.to_string())?.join("Handybilder");
    fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
    let mut id = [0u8; 8];
    getrandom::getrandom(&mut id).map_err(|e| e.to_string())?;
    let file = folder.join(format!("{}.png", id.iter().map(|b| format!("{b:02x}")).collect::<String>()));
    fs::write(&file, png).map_err(|e| e.to_string())?;
    telegram::queue(&app, Out { kind: Kind::Photo, text: caption, rows, to, key, file: file.to_string_lossy().into(), ..Default::default() });
    Ok(Some(shown))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn serves_only_files_of_the_page() {
        let dir = std::env::temp_dir().join(format!("lenzo-seite-{}", std::process::id()));
        fs::create_dir_all(dir.join("seite/bilder")).unwrap();
        fs::write(dir.join("geheim.txt"), "x").unwrap();
        fs::write(dir.join("seite/index.html"), "<h1>Hallo</h1>").unwrap();
        fs::write(dir.join("seite/.env"), "x").unwrap();
        fs::write(dir.join("seite/bilder/a b.svg"), "<svg/>").unwrap();
        let base = dir.join("seite");
        assert!(file_for(&base, "/").is_some_and(|p| p.ends_with("index.html")));
        assert!(file_for(&base, "/bilder/a%20b.svg?v=1").is_some());
        for bad in ["/../geheim.txt", "/%2e%2e/geheim.txt", "/..%2fgeheim.txt", "/.env", "/%", "/fehlt.html", "/bilder"] { assert!(file_for(&base, bad).is_none(), "{bad}"); }
        let s = serve(base).unwrap();
        let get = |u: &str| reqwest::blocking::get(format!("{}{u}", s.url)).unwrap();
        assert_eq!(get("").text().unwrap(), "<h1>Hallo</h1>");
        assert_eq!(get(".env").status(), 404);
        // Über einen fremden Namen gibt es nichts
        assert_eq!(reqwest::blocking::Client::new().get(s.url.clone()).header("Host", "boese.example").send().unwrap().status(), 404);
        let _ = fs::remove_dir_all(dir);
    }
}
