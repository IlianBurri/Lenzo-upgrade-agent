// Sprache der Oberfläche, damit Rust-Texte, die direkt bei dir ankommen (z. B. die Begrüssung im Telegram-Chat), in deiner
// Sprache sind. Die Oberfläche meldet sie beim Start. Fehlermeldungen übersetzt die Oberfläche selbst (src/i18n/errors.ts).
use std::sync::RwLock;

static LANG: RwLock<String> = RwLock::new(String::new());

#[tauri::command]
pub fn set_lang(lang: String) {
    if let Ok(mut l) = LANG.write() { *l = lang; }
}

/// Text in der gewählten Sprache: Deutsch, English, 中文
pub fn pick(de: &'static str, en: &'static str, zh: &'static str) -> &'static str {
    match LANG.read().map(|l| l.clone()).unwrap_or_default().as_str() { "en" => en, "zh" => zh, _ => de }
}

/// Begrüssung, wenn Telegram, Discord oder Slack mit Lenzo gekoppelt wurde
pub fn welcome() -> &'static str {
    pick(
        "Verbunden mit Lenzo. Ich schicke dir hier Freigaben und Ergebnisse. Schreib mir einen Auftrag, und dein Buddy übernimmt. /status zeigt, wer gerade arbeitet.",
        "Connected to Lenzo. I'll send you approvals and results here. Write me a task and your buddy takes it on. /status shows who is working right now.",
        "已连接 Lenzo。我会在这里给你发送审批请求和结果。给我发一个任务，你的 Buddy 会接手。/status 显示谁正在工作。",
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn picks_language() {
        set_lang("en".into());
        assert!(welcome().starts_with("Connected"));
        set_lang("zh".into());
        assert!(welcome().starts_with("已连接"));
        set_lang("de".into());
        assert!(welcome().starts_with("Verbunden"));
    }
}
