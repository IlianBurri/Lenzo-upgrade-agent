// Eingebauter Browser: ein eigenes Fenster der App, mittig über Lenzo. Gesteuert wird es aus dem Browser-Reiter.
// Fremde Seiten bekommen keinen Zugriff auf die App-Befehle: die Berechtigungen (capabilities) gelten nur für das Fenster «main».
use serde_json::json;
use tauri::{webview::PageLoadEvent, AppHandle, Emitter, Manager, Url, WebviewUrl, WebviewWindowBuilder, WindowEvent};

const LABEL: &str = "browser";

/// Nur http und https, sonst könnte eine Adresse lokale Dateien oder App-Schemata öffnen
fn web_url(url: &str) -> Result<Url, String> {
    let u = Url::parse(url).map_err(|_| "Ungültige Adresse.".to_string())?;
    if matches!(u.scheme(), "http" | "https") { Ok(u) } else { Err("Nur http- und https-Adressen.".into()) }
}

/// Öffnet das Browserfenster mit `url`, oder lädt die Adresse im offenen Fenster und holt es nach vorne
#[tauri::command]
pub fn browser_open(app: AppHandle, url: String) -> Result<(), String> {
    let target = web_url(&url)?;
    if let Some(w) = app.get_webview_window(LABEL) {
        w.navigate(target).map_err(|e| e.to_string())?;
        let _ = w.show();
        return w.set_focus().map_err(|e| e.to_string());
    }
    let a = app.clone();
    let mut builder = WebviewWindowBuilder::new(&app, LABEL, WebviewUrl::External(target))
        .title("Lenzo Browser")
        .inner_size(1100.0, 760.0)
        .min_inner_size(480.0, 360.0)
        .center()
        .on_navigation(|u| matches!(u.scheme(), "http" | "https" | "about"))
        .on_page_load(move |_, p| {
            let _ = a.emit("browser", json!({ "url": p.url().as_str(), "loading": p.event() == PageLoadEvent::Started }));
            if p.event() == PageLoadEvent::Finished { crate::routine::page_loaded(&a, p.url().as_str()); }
        });
    if let Some(main) = app.get_webview_window("main") {
        builder = builder.parent(&main).map_err(|e| e.to_string())?;
    }
    let w = builder.build().map_err(|e| e.to_string())?;
    let a = app.clone();
    w.on_window_event(move |e| {
        if matches!(e, WindowEvent::Destroyed) {
            let _ = a.emit("browser", json!({ "closed": true }));
        }
    });
    Ok(())
}

/// back, forward, reload oder close
#[tauri::command]
pub fn browser_go(app: AppHandle, action: String) -> Result<(), String> {
    let w = app.get_webview_window(LABEL).ok_or("Der Browser ist nicht offen.")?;
    let r = match action.as_str() {
        "back" => w.eval("history.back()"),
        "forward" => w.eval("history.forward()"),
        "reload" => w.reload(),
        "close" => w.close(),
        "show" => w.show().and_then(|_| w.set_focus()),
        _ => return Err("Unbekannte Aktion.".into()),
    };
    r.map_err(|e| e.to_string())
}

#[tauri::command]
pub fn browser_is_open(app: AppHandle) -> bool {
    app.get_webview_window(LABEL).is_some()
}

#[cfg(test)]
mod tests {
    use super::web_url;

    #[test]
    fn only_web_urls() {
        assert!(web_url("https://lenzo.fun").is_ok());
        assert!(web_url("http://localhost:1420").is_ok());
        assert!(web_url("file:///etc/passwd").is_err());
        assert!(web_url("javascript:alert(1)").is_err());
        assert!(web_url("tauri://localhost").is_err());
    }
}
