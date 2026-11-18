// API-Schlüssel der Anbieter. Sie liegen im Schlüsselbund des Betriebssystems (Secret Service, macOS-Schlüsselbund,
// Windows-Anmeldeinformationen), nie in einer Datei der App. Die Oberfläche bekommt nur «vorhanden ja/nein» zurück.
use keyring::Entry;

const SERVICE: &str = "de.lenzo.desktop";

pub(crate) fn entry(provider: &str) -> Result<Entry, String> {
    if provider.is_empty() || provider.len() > 60 || !provider.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == '_') {
        return Err("Unbekannter Anbieter.".into());
    }
    Entry::new(SERVICE, provider).map_err(|e| e.to_string())
}

pub fn get(provider: &str) -> Result<Option<String>, String> {
    match entry(provider)?.get_password() {
        Ok(k) => Ok(Some(k)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(format!("Schlüsselbund nicht erreichbar: {e}")),
    }
}

#[tauri::command]
pub fn key_present(provider: String) -> Result<bool, String> {
    Ok(get(&provider)?.is_some())
}

#[tauri::command]
pub fn key_save(provider: String, key: String) -> Result<(), String> {
    let key = key.trim();
    if key.is_empty() || key.len() > 500 || key.contains(char::is_whitespace) {
        return Err("Das sieht nicht nach einem Schlüssel aus.".into());
    }
    entry(&provider)?.set_password(key).map_err(|e| format!("Schlüssel konnte nicht gespeichert werden: {e}"))
}

#[tauri::command]
pub fn key_delete(provider: String) -> Result<(), String> {
    match entry(&provider)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

/// Prüft einen gespeicherten Schlüssel mit einer harmlosen Anfrage (Modellliste). Gibt eine Meldung für die Oberfläche zurück.
#[tauri::command]
pub async fn key_test(provider: String) -> Result<String, String> {
    let key = get(&provider)?.ok_or("Noch kein Schlüssel gespeichert.")?;
    let client = reqwest::Client::new();
    let res = match provider.as_str() {
        "anthropic" => client
            .get("https://api.anthropic.com/v1/models")
            .header("x-api-key", key)
            .header("anthropic-version", "2023-06-01"),
        "openai" => client.get("https://api.openai.com/v1/models").bearer_auth(key),
        "openrouter" => client.get("https://openrouter.ai/api/v1/key").bearer_auth(key),
        "gemini" => client.get("https://generativelanguage.googleapis.com/v1beta/openai/models").bearer_auth(key),
        _ => return Err("Für diesen Anbieter gibt es noch keine Prüfung.".into()),
    };
    let res = res.send().await.map_err(|e| format!("Anbieter nicht erreichbar: {e}"))?;
    match res.status().as_u16() {
        200 => Ok("Schlüssel funktioniert.".into()),
        401 | 403 => Err("Der Anbieter lehnt diesen Schlüssel ab.".into()),
        code => Err(format!("Der Anbieter antwortet mit {code}.")),
    }
}
