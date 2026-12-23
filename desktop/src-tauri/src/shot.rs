// Bild von einem Fenster der App als PNG. Es kommt direkt aus der Browser-Engine, nicht vom Bildschirm: andere Fenster
// und der Schreibtisch sind nie darauf, und Lenzo braucht dafür kein zusätzliches Programm.
use std::{sync::mpsc, time::Duration};
use tauri::WebviewWindow;

type Png = Result<Vec<u8>, String>;

/// Nie im Haupt-Thread aufrufen: dort läuft die Aufnahme, auf die hier gewartet wird
pub fn take(w: &WebviewWindow) -> Png {
    let (tx, rx) = mpsc::channel::<Png>();
    w.with_webview(move |p| capture(p, tx)).map_err(|e| e.to_string())?;
    let png = rx.recv_timeout(Duration::from_secs(10)).map_err(|_| "Das Bild der App kam nicht an.".to_string())??;
    if png.starts_with(b"\x89PNG") { Ok(png) } else { Err("Das Bild der App ist leer.".into()) }
}

#[cfg(target_os = "linux")]
fn capture(p: tauri::webview::PlatformWebview, tx: mpsc::Sender<Png>) {
    use webkit2gtk::{gio, SnapshotOptions, SnapshotRegion, WebViewExt};
    p.inner().snapshot(SnapshotRegion::Visible, SnapshotOptions::NONE, None::<&gio::Cancellable>, move |r| {
        let png = r.map_err(|e| e.to_string()).and_then(|s| {
            let mut out = vec![];
            s.write_to_png(&mut out).map_err(|e| e.to_string())?;
            Ok(out)
        });
        let _ = tx.send(png);
    });
}

#[cfg(windows)]
fn capture(p: tauri::webview::PlatformWebview, tx: mpsc::Sender<Png>) {
    use webview2_com::{CapturePreviewCompletedHandler, Microsoft::Web::WebView2::Win32::COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG};
    use windows::Win32::{Foundation::HGLOBAL, System::Com::{StructuredStorage::CreateStreamOnHGlobal, IStream, STREAM_SEEK_SET}};
    fn read(s: &IStream) -> windows::core::Result<Vec<u8>> {
        let (mut out, mut buf) = (vec![], vec![0u8; 65_536]);
        unsafe { s.Seek(0, STREAM_SEEK_SET, None)?; }
        loop {
            let mut n = 0u32;
            unsafe { s.Read(buf.as_mut_ptr().cast(), buf.len() as u32, Some(&mut n)).ok()?; }
            if n == 0 { return Ok(out); }
            out.extend_from_slice(&buf[..n as usize]);
        }
    }
    let later = tx.clone();
    let started = (|| -> windows::core::Result<()> {
        unsafe {
            let stream = CreateStreamOnHGlobal(HGLOBAL::default(), true)?;
            let filled = stream.clone();
            let done = CapturePreviewCompletedHandler::create(Box::new(move |r| {
                let _ = later.send(r.and_then(|()| read(&filled)).map_err(|e| e.to_string()));
                Ok(())
            }));
            p.controller().CoreWebView2()?.CapturePreview(COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG, &stream, &done)
        }
    })();
    if let Err(e) = started { let _ = tx.send(Err(e.to_string())); }
}

#[cfg(not(any(target_os = "linux", windows)))]
fn capture(_: tauri::webview::PlatformWebview, tx: mpsc::Sender<Png>) { let _ = tx.send(Err("Bilder der App gibt es auf diesem System noch nicht.".into())); }
