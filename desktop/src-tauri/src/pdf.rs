// Die Oberfläche als PDF speichern (BusinessTab.tsx blendet dafür nur das Dokument ein, siehe @media print in styles.css).
// Ohne Druckfenster: das würde unter Linux ohne Eltern-Fenster aufgehen und Lenzo aus dem Vollbild holen (siehe pick.rs).
use crate::pick::pick_save;
use std::{path::Path, sync::mpsc, time::Duration};
use tauri::{AppHandle, WebviewWindow};

type Done = Result<(), String>;

/// Fragt, wohin, und schreibt das PDF (A4). None = abgebrochen.
#[tauri::command]
pub async fn pdf_save(app: AppHandle, window: WebviewWindow, title: Option<String>, name: String) -> Result<Option<String>, String> {
    let Some(mut path) = pick_save(app, window.clone(), title, Some(name)).await? else { return Ok(None) };
    if !path.to_lowercase().ends_with(".pdf") { path.push_str(".pdf"); }
    tauri::async_runtime::spawn_blocking(move || {
        let (tx, rx) = mpsc::channel::<Done>();
        let to = path.clone();
        window.with_webview(move |p| start(p, &to, tx)).map_err(|e| e.to_string())?;
        rx.recv_timeout(Duration::from_secs(60)).map_err(|_| "Das PDF wurde nicht fertig.".to_string())??;
        if !Path::new(&path).metadata().is_ok_and(|m| m.len() > 0) { return Err("Das PDF wurde nicht fertig.".into()); }
        Ok(Some(path))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(target_os = "linux")]
fn start(p: tauri::webview::PlatformWebview, path: &str, tx: mpsc::Sender<Done>) { print_to(&p.inner(), path, tx) }

/// GTK druckt über den Drucker «In Datei drucken», und dessen Name ist übersetzt: er kommt darum aus GTK selbst
#[cfg(target_os = "linux")]
fn print_to(view: &webkit2gtk::WebView, path: &str, tx: mpsc::Sender<Done>) {
    use gtk::glib;
    use webkit2gtk::{PrintOperation, PrintOperationExt};
    let uri = match glib::filename_to_uri(path, None) { Ok(u) => u, Err(e) => { let _ = tx.send(Err(e.to_string())); return; } };
    let settings = gtk::PrintSettings::new();
    settings.set_printer(&glib::dgettext(Some("gtk30"), "Print to File"));
    settings.set("output-uri", Some(&uri));
    settings.set("output-file-format", Some("pdf"));
    let page = gtk::PageSetup::new();
    page.set_paper_size_and_default_margins(&gtk::PaperSize::new(Some("iso_a4")));
    for set in [gtk::PageSetup::set_top_margin, gtk::PageSetup::set_bottom_margin, gtk::PageSetup::set_left_margin, gtk::PageSetup::set_right_margin] { set(&page, 18.0, gtk::Unit::Mm); }
    let op = PrintOperation::new(view);
    op.set_print_settings(&settings);
    op.set_page_setup(&page);
    let failed = tx.clone();
    op.connect_failed(move |_, e| { let _ = failed.send(Err(format!("Das PDF konnte nicht gespeichert werden: {e}"))); });
    // Bis zum Ende festhalten, sonst bricht der Druck ab. Nach einem Fehler meldet GTK auch «fertig», dann zählt der Fehler.
    let keep = std::cell::RefCell::new(Some(op.clone()));
    op.connect_finished(move |_| { let _ = tx.send(Ok(())); keep.borrow_mut().take(); });
    op.print();
}

#[cfg(windows)]
fn start(p: tauri::webview::PlatformWebview, path: &str, tx: mpsc::Sender<Done>) {
    use webview2_com::{Microsoft::Web::WebView2::Win32::{ICoreWebView2Environment6, ICoreWebView2_7}, PrintToPdfCompletedHandler};
    use windows::core::{Interface, HSTRING};
    let later = tx.clone();
    let started = (|| -> windows::core::Result<()> {
        unsafe {
            // Masse in Zoll: A4 mit 18 mm Rand
            let s = p.environment().cast::<ICoreWebView2Environment6>()?.CreatePrintSettings()?;
            s.SetPageWidth(8.27)?;
            s.SetPageHeight(11.69)?;
            s.SetMarginTop(0.71)?;
            s.SetMarginBottom(0.71)?;
            s.SetMarginLeft(0.71)?;
            s.SetMarginRight(0.71)?;
            s.SetShouldPrintHeaderAndFooter(false)?;
            let done = PrintToPdfCompletedHandler::create(Box::new(move |r, ok| {
                let _ = later.send(match r { Err(e) => Err(format!("Das PDF konnte nicht gespeichert werden: {e}")), Ok(()) if !ok => Err("Das PDF wurde nicht fertig.".into()), _ => Ok(()) });
                Ok(())
            }));
            p.controller().CoreWebView2()?.cast::<ICoreWebView2_7>()?.PrintToPdf(&HSTRING::from(path), &s, &done)
        }
    })();
    if let Err(e) = started { let _ = tx.send(Err(format!("Das PDF konnte nicht gespeichert werden: {e}"))); }
}

#[cfg(not(any(target_os = "linux", windows)))]
fn start(_: tauri::webview::PlatformWebview, _: &str, tx: mpsc::Sender<Done>) { let _ = tx.send(Err("PDF speichern geht auf diesem System noch nicht.".into())); }

#[cfg(all(test, target_os = "linux"))]
mod tests {
    use super::*;
    /// Braucht einen Bildschirm: LENZO_PDF_HTML=seite.html LENZO_PDF_OUT=/pfad/aus.pdf cargo test --lib pdf -- --ignored
    #[test]
    #[ignore]
    fn writes_a_page_to_a_pdf() {
        use gtk::prelude::*;
        use webkit2gtk::{LoadEvent, WebViewExt};
        gtk::init().unwrap();
        let out = std::env::var("LENZO_PDF_OUT").unwrap();
        let _ = std::fs::remove_file(&out);
        let (win, view) = (gtk::OffscreenWindow::new(), webkit2gtk::WebView::new());
        win.add(&view);
        win.show_all();
        let (tx, rx) = mpsc::channel();
        let to = out.clone();
        view.connect_load_changed(move |v, e| if e == LoadEvent::Finished { print_to(v, &to, tx.clone()) });
        view.load_html(&std::fs::read_to_string(std::env::var("LENZO_PDF_HTML").unwrap()).unwrap(), None);
        let until = std::time::Instant::now() + Duration::from_secs(20);
        let done = loop {
            while gtk::events_pending() { gtk::main_iteration(); }
            if let Ok(r) = rx.try_recv() { break r; }
            assert!(std::time::Instant::now() < until, "nicht fertig");
            std::thread::sleep(Duration::from_millis(10));
        };
        done.unwrap();
        assert!(std::fs::read(&out).unwrap().starts_with(b"%PDF"));
    }
}
