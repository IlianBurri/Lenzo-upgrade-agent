// Modellname aus der Oberfläche. Er wird als eigenes Argument an das CLI übergeben (kein Shell-Aufruf),
// trotzdem lassen wir nur harmlose Zeichen durch und keinen führenden Bindestrich, der als Schalter gelesen würde.
pub fn check(model: &str) -> Result<(), String> {
    if model.is_empty() {
        return Ok(());
    }
    let ok = model.len() <= 100
        && !model.starts_with('-')
        && model.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_' | '/' | ':'));
    if ok { Ok(()) } else { Err("Der Modellname enthält nicht erlaubte Zeichen.".into()) }
}

/// Denkstärke aus dem Regler der Modellauswahl: leer (Standard des CLI) oder eine der Stufen von Claude Code
pub fn effort(e: &str) -> Result<Option<&str>, String> {
    match e {
        "" => Ok(None),
        "low" | "medium" | "high" | "xhigh" | "max" => Ok(Some(e)),
        _ => Err("Unbekannte Denkstärke.".into()),
    }
}

/// Codex kennt weniger Stufen: alles über «medium» wird «high»
pub fn codex_effort(e: &str) -> Option<&'static str> {
    match e {
        "low" => Some("low"),
        "medium" => Some("medium"),
        "high" | "xhigh" | "max" => Some("high"),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::{check, codex_effort, effort};

    #[test]
    fn effort_levels() {
        assert_eq!(effort("").unwrap(), None);
        assert_eq!(effort("xhigh").unwrap(), Some("xhigh"));
        assert!(effort("--max").is_err());
        assert_eq!(codex_effort("max"), Some("high"));
        assert_eq!(codex_effort(""), None);
    }

    #[test]
    fn accepts_normal_names_and_rejects_flags_and_spaces() {
        assert!(check("").is_ok());
        assert!(check("claude-sonnet-5-5").is_ok());
        assert!(check("openrouter/deepseek/deepseek-v4-pro").is_ok());
        assert!(check("--dangerously").is_err());
        assert!(check("a b").is_err());
        assert!(check("x;rm").is_err());
    }
}
