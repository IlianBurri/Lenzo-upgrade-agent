// Leseansicht für das Agenten-Fenster: lädt eine Webseite und macht daraus Titel und Text,
// ungefähr so, wie der Agent sie liest. Keine Skripte, keine Bilder, nichts wird ausgeführt.
use serde::Serialize;
use std::{io::Read, time::Duration};

const MAX_BYTES: u64 = 3_000_000;
const MAX_TEXT: usize = 60_000;

#[derive(Serialize)]
pub struct Page { url: String, title: String, text: String }

fn decode(s: &str) -> String {
    let mut out = s.replace("&nbsp;", " ").replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&#39;", "'").replace("&apos;", "'");
    // Zahlen-Entitäten wie &#8211; oder &#x2014;
    while let Some(i) = out.find("&#") {
        let Some(len) = out[i..].find(';').filter(|l| *l <= 9) else { break };
        let code = &out[i + 2..i + len];
        let n = if let Some(h) = code.strip_prefix(['x', 'X']) { u32::from_str_radix(h, 16).ok() } else { code.parse().ok() };
        let ch = n.and_then(char::from_u32).map(String::from).unwrap_or_default();
        out.replace_range(i..i + len + 1, &ch);
    }
    out
}

/// Entfernt Blöcke wie <script>…</script> ohne Rücksicht auf Gross-/Kleinschreibung
fn drop_blocks(html: &str, tag: &str) -> String {
    let lower = html.to_lowercase();
    let (open, close) = (format!("<{tag}"), format!("</{tag}>"));
    let mut out = String::with_capacity(html.len());
    let mut pos = 0;
    while let Some(s) = lower[pos..].find(&open).map(|i| i + pos) {
        out.push_str(&html[pos..s]);
        match lower[s..].find(&close) { Some(e) => pos = s + e + close.len(), None => { pos = html.len(); break } }
    }
    out.push_str(&html[pos.min(html.len())..]);
    out
}

pub fn html_to_text(html: &str) -> (String, String) {
    let lower = html.to_lowercase();
    let title = lower.find("<title").and_then(|s| {
        let start = s + lower[s..].find('>')? + 1;
        let end = start + lower[start..].find("</title>")?;
        Some(decode(html[start..end].trim()))
    }).unwrap_or_default();
    let mut h = html.to_string();
    for t in ["script", "style", "noscript", "svg", "head", "nav", "footer", "template"] { h = drop_blocks(&h, t); }
    // Blöcke werden zu Zeilen, Tags fallen weg
    let mut text = String::with_capacity(h.len() / 2);
    let mut in_tag = false;
    let mut tag = String::new();
    for c in h.chars() {
        match (in_tag, c) {
            (false, '<') => { in_tag = true; tag.clear(); }
            (true, '>') => {
                in_tag = false;
                let name: String = tag.trim_start_matches('/').chars().take_while(|c| c.is_ascii_alphanumeric()).collect::<String>().to_lowercase();
                if matches!(name.as_str(), "p" | "div" | "br" | "li" | "tr" | "h1" | "h2" | "h3" | "h4" | "h5" | "h6" | "section" | "article" | "pre" | "blockquote") { text.push('\n'); }
                if name == "li" && !tag.starts_with('/') { text.push_str("• "); }
            }
            (true, c) => tag.push(c),
            (false, c) => text.push(c),
        }
    }
    let text = decode(&text);
    let lines: Vec<String> = text.lines().map(|l| l.split_whitespace().collect::<Vec<_>>().join(" ")).filter(|l| !l.is_empty() && l != "•").collect();
    let mut joined = lines.join("\n");
    if joined.len() > MAX_TEXT { let mut cut = MAX_TEXT; while !joined.is_char_boundary(cut) { cut -= 1; } joined.truncate(cut); joined.push_str("\n…"); }
    (title, joined)
}

#[tauri::command]
pub async fn web_read(url: String) -> Result<Page, String> {
    let u = tauri::Url::parse(&url).map_err(|_| "Ungültige Adresse.".to_string())?;
    if !matches!(u.scheme(), "http" | "https") { return Err("Nur http- und https-Adressen.".into()); }
    tauri::async_runtime::spawn_blocking(move || {
        let client = reqwest::blocking::Client::builder()
            .timeout(Duration::from_secs(15))
            .user_agent("Mozilla/5.0 (Lenzo Desktop; Leseansicht)")
            .build().map_err(|e| e.to_string())?;
        let resp = client.get(u.clone()).send().map_err(|e| format!("Seite nicht erreichbar: {e}"))?;
        let final_url = resp.url().to_string();
        let ctype = resp.headers().get("content-type").and_then(|v| v.to_str().ok()).unwrap_or("").to_lowercase();
        if !resp.status().is_success() { return Err(format!("Die Seite antwortet mit {}.", resp.status())); }
        let mut body = Vec::new();
        resp.take(MAX_BYTES).read_to_end(&mut body).map_err(|e| e.to_string())?;
        let raw = String::from_utf8_lossy(&body);
        let (title, text) = if ctype.contains("html") || raw.trim_start().starts_with('<') { html_to_text(&raw) } else { (String::new(), raw.chars().take(MAX_TEXT).collect()) };
        Ok(Page { url: final_url, title, text })
    }).await.map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::html_to_text;

    #[test]
    fn makes_readable_text() {
        let (t, x) = html_to_text("<html><head><title>Hallo &amp; Welt</title><style>p{}</style></head><body><script>alert(1)</script><h1>Titel</h1><p>Ein&nbsp;Satz &#8211; mit Strich.</p><ul><li>A</li><li>B</li></ul></body></html>");
        assert_eq!(t, "Hallo & Welt");
        assert!(x.contains("Titel\nEin Satz – mit Strich."), "{x}");
        assert!(x.contains("• A") && x.contains("• B"));
        assert!(!x.contains("alert") && !x.contains("p{}"));
    }
}
