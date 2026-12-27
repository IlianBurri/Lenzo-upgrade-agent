// Diktieren: Mikrofon aufnehmen und lokal mit Whisper (whisper.cpp) in Text umwandeln. Nichts verlässt den Rechner.
// Das Sprachmodell (ggml-base, 148 MB) lädt Lenzo erst auf Wunsch einmal von Hugging Face und prüft die Prüfsumme.
use std::io::{Read, Write};
use std::path::PathBuf;
use std::sync::mpsc::{channel, Sender};
use std::sync::{Arc, Mutex};

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use serde_json::json;
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter, Manager};
use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

const MODEL_FILE: &str = "ggml-base.bin";
const MODEL_URL: &str = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin";
const MODEL_SHA256: &str = "60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe";
const MODEL_BYTES: u64 = 147_951_465;
/// Whisper erwartet 16 kHz mono
const RATE: u32 = 16_000;
/// Längste Aufnahme: 5 Minuten, danach wird nicht mehr gesammelt
const MAX_SECONDS: usize = 300;
/// Darunter gilt eine Aufnahme als Stille (etwa -46 dBFS)
const SILENCE: f32 = 0.005;

struct Recording {
    stop: Sender<()>,
    samples: Arc<Mutex<Vec<f32>>>,
    rate: u32,
}

#[derive(Default)]
pub struct Dictate {
    recording: Mutex<Option<Recording>>,
    model: Mutex<Option<WhisperContext>>,
    downloading: Mutex<bool>,
}

fn model_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join("Whisper").join(MODEL_FILE))
}

#[tauri::command]
pub fn dictate_status(app: AppHandle, state: tauri::State<Dictate>) -> Result<serde_json::Value, String> {
    let ready = model_path(&app)?.metadata().map(|m| m.len() == MODEL_BYTES).unwrap_or(false);
    let recording = state.recording.lock().map_err(|e| e.to_string())?.is_some();
    let downloading = *state.downloading.lock().map_err(|e| e.to_string())?;
    Ok(json!({ "ready": ready, "recording": recording, "downloading": downloading, "sizeMb": MODEL_BYTES / 1_000_000 }))
}

/// Lädt das Modell, meldet den Fortschritt als Ereignis «dictate-progress» und prüft die Prüfsumme vor dem Umbenennen.
#[tauri::command]
pub async fn dictate_download(app: AppHandle) -> Result<(), String> {
    let state = app.state::<Dictate>();
    {
        let mut busy = state.downloading.lock().map_err(|e| e.to_string())?;
        if *busy { return Err("Das Sprachmodell wird schon geladen.".into()); }
        *busy = true;
    }
    let a = app.clone();
    let result = tauri::async_runtime::spawn_blocking(move || download(&a)).await.map_err(|e| e.to_string()).and_then(|r| r);
    *state.downloading.lock().map_err(|e| e.to_string())? = false;
    result
}

fn download(app: &AppHandle) -> Result<(), String> {
    let path = model_path(app)?;
    std::fs::create_dir_all(path.parent().unwrap()).map_err(|e| e.to_string())?;
    let part = path.with_extension("part");
    let mut res = reqwest::blocking::Client::builder()
        .timeout(None)
        .build()
        .map_err(|e| e.to_string())?
        .get(MODEL_URL)
        .send()
        .and_then(|r| r.error_for_status())
        .map_err(|e| format!("Download fehlgeschlagen: {e}"))?;
    let mut file = std::fs::File::create(&part).map_err(|e| e.to_string())?;
    let mut hash = Sha256::new();
    let (mut done, mut last, mut buf) = (0u64, 0u64, vec![0u8; 1 << 16]);
    loop {
        let n = res.read(&mut buf).map_err(|e| format!("Download abgebrochen: {e}"))?;
        if n == 0 { break; }
        file.write_all(&buf[..n]).map_err(|e| e.to_string())?;
        hash.update(&buf[..n]);
        done += n as u64;
        if done - last > 1_500_000 || done == MODEL_BYTES {
            last = done;
            let _ = app.emit("dictate-progress", json!({ "done": done, "total": MODEL_BYTES }));
        }
    }
    drop(file);
    let got = hash.finalize().iter().map(|b| format!("{b:02x}")).collect::<String>();
    if got != MODEL_SHA256 || done != MODEL_BYTES {
        let _ = std::fs::remove_file(&part);
        return Err("Das geladene Sprachmodell ist beschädigt. Bitte noch einmal versuchen.".into());
    }
    std::fs::rename(&part, &path).map_err(|e| e.to_string())
}

/// Startet die Aufnahme vom Standard-Mikrofon. Der Stream lebt in einem eigenen Thread (er darf den Thread nicht wechseln).
#[tauri::command]
pub fn dictate_start(state: tauri::State<Dictate>) -> Result<(), String> {
    let mut rec = state.recording.lock().map_err(|e| e.to_string())?;
    if rec.is_some() { return Err("Es läuft schon eine Aufnahme.".into()); }
    let device = cpal::default_host().default_input_device().ok_or("Kein Mikrofon gefunden.")?;
    let config = device.default_input_config().map_err(|e| format!("Mikrofon nicht bereit: {e}"))?;
    let rate = config.sample_rate();
    let channels = config.channels() as usize;
    let samples = Arc::new(Mutex::new(Vec::<f32>::new()));
    let (stop, wait) = channel::<()>();
    let (ready_tx, ready_rx) = channel::<Result<(), String>>();
    let sink = samples.clone();
    let max = MAX_SECONDS * rate as usize;
    std::thread::spawn(move || {
        let push = move |data: &[f32]| {
            if let Ok(mut s) = sink.lock() {
                if s.len() < max { s.extend(data.chunks(channels).map(|c| c.iter().sum::<f32>() / channels as f32)); }
            }
        };
        let err = |e| eprintln!("Mikrofon: {e}");
        let cfg = config.config();
        let stream = match config.sample_format() {
            cpal::SampleFormat::F32 => device.build_input_stream(cfg, move |d: &[f32], _: &_| push(d), err, None),
            cpal::SampleFormat::I16 => device.build_input_stream(cfg, move |d: &[i16], _: &_| push(&d.iter().map(|&x| x as f32 / 32768.0).collect::<Vec<_>>()), err, None),
            cpal::SampleFormat::U16 => device.build_input_stream(cfg, move |d: &[u16], _: &_| push(&d.iter().map(|&x| (x as f32 - 32768.0) / 32768.0).collect::<Vec<_>>()), err, None),
            f => { let _ = ready_tx.send(Err(format!("Mikrofon-Format {f} wird nicht unterstützt."))); return; }
        };
        match stream.map_err(|e| e.to_string()).and_then(|s| s.play().map(|_| s).map_err(|e| e.to_string())) {
            Ok(s) => { let _ = ready_tx.send(Ok(())); let _ = wait.recv(); drop(s); }
            Err(e) => { let _ = ready_tx.send(Err(format!("Mikrofon lässt sich nicht öffnen: {e}"))); }
        }
    });
    ready_rx.recv().map_err(|e| e.to_string())??;
    *rec = Some(Recording { stop, samples, rate });
    Ok(())
}

#[tauri::command]
pub fn dictate_cancel(state: tauri::State<Dictate>) -> Result<(), String> {
    if let Some(r) = state.recording.lock().map_err(|e| e.to_string())?.take() { let _ = r.stop.send(()); }
    Ok(())
}

/// Beendet die Aufnahme und gibt den erkannten Text zurück. `lang`: de, en, zh oder sonst automatisch.
/// Lenzo nutzt automatisch: Mit fester Sprache verstümmelt oder übersetzt Whisper eine andere gesprochene Sprache.
#[tauri::command]
pub async fn dictate_stop(app: AppHandle, lang: String) -> Result<String, String> {
    let rec = app.state::<Dictate>().recording.lock().map_err(|e| e.to_string())?.take().ok_or("Es läuft keine Aufnahme.")?;
    let _ = rec.stop.send(());
    let audio = resample(&rec.samples.lock().map_err(|e| e.to_string())?, rec.rate);
    // Zu kurz oder fast still: Whisper würde sonst gern Füllsätze erfinden («Vielen Dank fürs Zuschauen»)
    if audio.len() < RATE as usize / 2 || rms(&audio) < SILENCE { return Ok(String::new()); }
    let a = app.clone();
    tauri::async_runtime::spawn_blocking(move || transcribe(&a, &audio, &lang)).await.map_err(|e| e.to_string())?
}

/// Diktat vom Handy: 16 kHz mono, ein Byte pro Wert (µ-law, wie beim Telefon), als Base64
#[tauri::command]
pub async fn dictate_phone(app: AppHandle, audio: String) -> Result<String, String> {
    if audio.len() > RATE as usize * 65 * 4 / 3 { return Err("Die Aufnahme ist zu lang.".into()); }
    if !model_path(&app)?.exists() { return Err("Das Sprachmodell fehlt noch. Klick am Laptop einmal auf das Mikrofon, dann lädt Lenzo es.".into()); }
    let audio: Vec<f32> = crate::wiki::b64_decode(&audio)?.into_iter().map(loud).collect();
    if audio.len() < RATE as usize / 2 || rms(&audio) < SILENCE { return Ok(String::new()); }
    tauri::async_runtime::spawn_blocking(move || transcribe(&app, &audio, "auto")).await.map_err(|e| e.to_string())?
}

/// Ein µ-law-Byte als Lautstärke zwischen -1 und 1 (ITU-T G.711)
fn loud(b: u8) -> f32 {
    let u = !b;
    let v = ((((u & 0x0f) as i32) << 3) + 0x84) << ((u & 0x70) >> 4);
    (if u & 0x80 != 0 { 0x84 - v } else { v - 0x84 }) as f32 / 32768.0
}

fn transcribe(app: &AppHandle, audio: &[f32], lang: &str) -> Result<String, String> {
    let state = app.state::<Dictate>();
    let mut model = state.model.lock().map_err(|e| e.to_string())?;
    if model.is_none() {
        let path = model_path(app)?;
        if !path.exists() { return Err("Das Sprachmodell fehlt noch.".into()); }
        let ctx = WhisperContext::new_with_params(&path, WhisperContextParameters::default())
            .map_err(|e| format!("Sprachmodell lässt sich nicht laden: {e}"))?;
        *model = Some(ctx);
    }
    run_whisper(model.as_ref().unwrap(), audio, lang)
}

fn run_whisper(ctx: &WhisperContext, audio: &[f32], lang: &str) -> Result<String, String> {
    let mut run = ctx.create_state().map_err(|e| e.to_string())?;
    let mut params = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
    let lang = match lang { "de" | "en" | "zh" => Some(lang), _ => None };
    params.set_language(lang.or(Some("auto")));
    params.set_n_threads(std::thread::available_parallelism().map(|n| n.get().min(8) as i32).unwrap_or(4));
    params.set_print_progress(false);
    params.set_print_realtime(false);
    params.set_print_special(false);
    params.set_print_timestamps(false);
    params.set_suppress_blank(true);
    params.set_no_speech_thold(0.6);
    run.full(params, audio).map_err(|e| format!("Erkennung fehlgeschlagen: {e}"))?;
    let mut text = String::new();
    for seg in run.as_iter() {
        text.push_str(&seg.to_string());
    }
    Ok(clean(&text))
}

/// Whisper schreibt bei Stille gern Platzhalter wie «[Musik]» oder «(Stille)». Die fallen weg.
fn clean(text: &str) -> String {
    let mut out = String::new();
    let mut depth = 0;
    for c in text.chars() {
        match c {
            '[' | '(' => depth += 1,
            ']' | ')' if depth > 0 => depth -= 1,
            _ if depth == 0 => out.push(c),
            _ => {}
        }
    }
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Lautstärke als quadratisches Mittel, 0 bis 1
fn rms(audio: &[f32]) -> f32 {
    if audio.is_empty() { return 0.0; }
    (audio.iter().map(|x| x * x).sum::<f32>() / audio.len() as f32).sqrt()
}

/// Einfaches lineares Umrechnen auf 16 kHz. Für Sprache reicht das.
fn resample(input: &[f32], rate: u32) -> Vec<f32> {
    if rate == RATE || input.is_empty() { return input.to_vec(); }
    let ratio = rate as f64 / RATE as f64;
    let len = (input.len() as f64 / ratio) as usize;
    (0..len)
        .map(|i| {
            let pos = i as f64 * ratio;
            let j = pos as usize;
            let t = (pos - j as f64) as f32;
            let a = input[j];
            let b = *input.get(j + 1).unwrap_or(&a);
            a + (b - a) * t
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rechnet_auf_16_khz_um() {
        let one_second = vec![0.5f32; 48_000];
        let out = resample(&one_second, 48_000);
        assert_eq!(out.len(), 16_000);
        assert!(out.iter().all(|&x| (x - 0.5).abs() < 1e-6));
        assert_eq!(resample(&[0.1, 0.2], 16_000), vec![0.1, 0.2]);
    }

    #[test]
    fn platzhalter_fallen_weg() {
        assert_eq!(clean(" [Musik] Bau ein  Rate Limit ein. (Stille)"), "Bau ein Rate Limit ein.");
        assert_eq!(clean("  "), "");
    }

    /// Echte Erkennung, braucht das Modell und eine WAV-Datei (16 kHz, mono, 16 Bit):
    /// LENZO_WHISPER_MODEL=… LENZO_TEST_WAV=… LENZO_TEST_LANG=de cargo test --lib echte_erkennung -- --ignored --nocapture
    #[test]
    #[ignore]
    fn echte_erkennung() {
        let model = std::env::var("LENZO_WHISPER_MODEL").expect("LENZO_WHISPER_MODEL");
        let wav = std::fs::read(std::env::var("LENZO_TEST_WAV").expect("LENZO_TEST_WAV")).unwrap();
        let at = wav.windows(4).position(|w| w == b"data").expect("data-Block") + 8;
        let audio: Vec<f32> = wav[at..].as_chunks::<2>().0.iter().map(|b| i16::from_le_bytes(*b) as f32 / 32768.0).collect();
        let lang = std::env::var("LENZO_TEST_LANG").unwrap_or_default();
        let ctx = WhisperContext::new_with_params(&model, WhisperContextParameters::default()).unwrap();
        let t = std::time::Instant::now();
        let text = run_whisper(&ctx, &audio, &lang).unwrap();
        println!("[{lang}] {:.1} s Audio in {:.1} s: {text}", audio.len() as f32 / RATE as f32, t.elapsed().as_secs_f32());
        assert!(!text.is_empty());
    }

    #[test]
    fn stille_erkennen() {
        assert!(rms(&vec![0.0; 16_000]) < SILENCE);
        assert!(rms(&vec![0.1; 16_000]) > SILENCE);
        assert_eq!(rms(&[]), 0.0);
    }

    #[test]
    fn telefon_ton() {
        assert_eq!((loud(0xff), loud(0x7f)), (0.0, 0.0));
        assert!(loud(0x80) > 0.97 && loud(0x00) < -0.97);
    }
}
