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

#[cfg(test)]
mod tests {
    use super::check;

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
