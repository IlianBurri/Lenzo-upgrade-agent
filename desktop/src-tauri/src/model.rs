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

/// Nummer einer früheren Sitzung zum Fortsetzen. Nur Buchstaben, Ziffern und Bindestriche, nie am Anfang ein «-»: landet in den Argumenten.
pub fn session(id: Option<&str>) -> Result<Option<&str>, String> {
    match id {
        None | Some("") => Ok(None),
        Some(s) if s.len() <= 64 && !s.starts_with('-') && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') => Ok(Some(s)),
        _ => Err("Ungültige Sitzung.".into()),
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

    #[test]
    fn session_ids_cannot_be_options() {
        assert_eq!(super::session(Some("0199-ab")).unwrap(), Some("0199-ab"));
        assert_eq!(super::session(Some("ses_12ab")).unwrap(), Some("ses_12ab"));
        assert_eq!(super::session(Some("")).unwrap(), None);
        for bad in ["--dangerously-skip-permissions", "a b", "a;b"] { assert!(super::session(Some(bad)).is_err()); }
    }
}
