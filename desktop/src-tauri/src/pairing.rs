// Einmal-Code zum Koppeln von Telegram, Discord und Slack: 6 Buchstaben, 10 Minuten gültig, nur im Arbeitsspeicher.
use std::{sync::Mutex, time::{Duration, Instant}};

const VALID: Duration = Duration::from_secs(600);

#[derive(Default)]
pub struct Pairing(Mutex<Option<(String, Instant)>>);

impl Pairing {
    /// Neuer Code, ein früherer gilt nicht mehr
    pub fn start(&self) -> Result<String, String> {
        let mut buf = [0u8; 6];
        getrandom::getrandom(&mut buf).map_err(|e| e.to_string())?;
        let code: String = buf.iter().map(|b| (b'A' + b % 26) as char).collect();
        *self.0.lock().unwrap() = Some((code.clone(), Instant::now()));
        Ok(code)
    }

    /// Der gültige Code, None nach Ablauf oder nach dem Koppeln
    pub fn code(&self) -> Option<String> {
        self.0.lock().unwrap().as_ref().filter(|(_, t)| t.elapsed() < VALID).map(|(c, _)| c.clone())
    }

    /// Gekoppelt: der Code ist verbraucht
    pub fn clear(&self) { *self.0.lock().unwrap() = None; }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn code_is_used_once_and_expires() {
        let p = Pairing::default();
        assert!(p.code().is_none());
        let first = p.start().unwrap();
        assert!(first.len() == 6 && first.chars().all(|c| c.is_ascii_uppercase()));
        assert_eq!(p.code(), Some(first));
        let second = p.start().unwrap();
        assert_eq!(p.code(), Some(second));
        p.clear();
        assert!(p.code().is_none());
        if let Some(old) = Instant::now().checked_sub(VALID) {
            *p.0.lock().unwrap() = Some(("ABCDEF".into(), old));
            assert!(p.code().is_none());
        }
    }
}
