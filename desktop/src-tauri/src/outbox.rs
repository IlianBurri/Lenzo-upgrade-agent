// Nachrichten ans Handy (telegram.rs), die noch hinausmüssen. Ohne Netz bleiben sie hier liegen und gehen in der gleichen
// Reihenfolge hinaus, sobald es wieder da ist, auch nach einem Neustart. Dazu merkt sich Lenzo, zu wem eine gesendete Nachricht
// gehört: antwortest du in Telegram darauf, landet die Antwort beim richtigen Agenten.
use serde::{Deserialize, Serialize};
use std::{collections::VecDeque, fs, path::Path};

const MAX_OUT: usize = 200;
const MAX_SENT: usize = 400;
/// Älteres interessiert unterwegs niemanden mehr
const MAX_AGE: u64 = 48 * 3600;

pub type Rows = Vec<Vec<(String, String)>>;

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Debug, Default)]
pub enum Kind { #[default] Text, Photo, /** Knöpfe einer gesendeten Nachricht wegnehmen */ Clear }

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(default)]
pub struct Out {
    pub n: u64,
    pub kind: Kind,
    pub text: String,
    pub rows: Rows,
    /// Wohin eine Antwort auf diese Nachricht geht (die Oberfläche bestimmt und liest das)
    pub to: String,
    /// Zum Zurückziehen, wenn sich die Sache erledigt hat
    pub key: String,
    /// Telegram öffnet gleich das Antwortfeld
    pub reply: bool,
    /// Gilt nur, solange Lenzo läuft (Freigaben): nach einem Neustart wartet niemand mehr darauf
    pub brief: bool,
    pub file: String,
    pub message: i64,
    pub at: u64,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(default)]
struct Sent { message: i64, to: String, key: String, buttons: bool, brief: bool }

#[derive(Serialize, Deserialize, Default, Debug)]
#[serde(default)]
pub struct Store {
    pub chat: i64,
    /// Bis hier hat Lenzo die Nachrichten vom Handy gelesen. Ohne das käme ein Auftrag nach einem Neustart vielleicht doppelt an.
    pub offset: i64,
    next: u64,
    out: VecDeque<Out>,
    sent: VecDeque<Sent>,
}

fn drop_file(o: &Out) { if !o.file.is_empty() { let _ = fs::remove_file(&o.file); } }

impl Store {
    /// Gemerktes lesen. Gehört es zu einem anderen Chat, beginnt alles leer.
    pub fn load(path: &Path, chat: i64, now: u64) -> Store {
        let mut s: Store = fs::read_to_string(path).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
        if s.chat != chat { s.out.iter().for_each(drop_file); s = Store { chat, ..Default::default() }; }
        let (keep, old): (VecDeque<Out>, VecDeque<Out>) = s.out.drain(..).partition(|o| !o.brief && now.saturating_sub(o.at) < MAX_AGE);
        old.iter().for_each(drop_file);
        s.out = keep;
        // Freigaben von vorher: niemand wartet mehr, also auch keine Knöpfe mehr
        let stale: Vec<i64> = s.sent.iter().filter(|x| x.brief && x.buttons).map(|x| x.message).collect();
        for x in s.sent.iter_mut().filter(|x| x.brief) { x.buttons = false; }
        for m in stale { s.clear(m, now); }
        s
    }
    pub fn save(&self, path: &Path) {
        let Ok(text) = serde_json::to_string(self) else { return };
        let tmp = path.with_extension("neu");
        if let Some(d) = path.parent() { let _ = fs::create_dir_all(d); }
        if fs::write(&tmp, text).is_ok() { let _ = fs::rename(&tmp, path); }
    }
    pub fn push(&mut self, mut o: Out, now: u64) {
        self.next += 1;
        o.n = self.next;
        o.at = now;
        self.out.push_back(o);
        // Das älteste fällt weg, aber nie das, was gerade unterwegs ist
        while self.out.len() > MAX_OUT { if let Some(o) = self.out.remove(1) { drop_file(&o); } }
    }
    fn clear(&mut self, message: i64, now: u64) { self.push(Out { kind: Kind::Clear, message, ..Default::default() }, now); }
    pub fn first(&self) -> Option<Out> { self.out.front().cloned() }
    /// Angekommen (mit der Nummer bei Telegram) oder von Telegram abgelehnt (None): beides ist erledigt
    pub fn done(&mut self, o: &Out, message: Option<i64>, now: u64) {
        drop_file(o);
        let at = self.out.iter().position(|x| x.n == o.n);
        if let Some(i) = at { self.out.remove(i); }
        let Some(message) = message.filter(|_| o.kind != Kind::Clear) else { return };
        // Während des Sendens zurückgezogen: die Knöpfe gleich wieder wegnehmen
        let buttons = !o.rows.is_empty();
        if at.is_none() && buttons { self.clear(message, now); }
        self.sent.push_back(Sent { message, to: o.to.clone(), key: if at.is_some() { o.key.clone() } else { String::new() }, buttons, brief: o.brief });
        while self.sent.len() > MAX_SENT { self.sent.pop_front(); }
    }
    /// Erledigt: was noch nicht hinaus ist, geht nicht mehr hinaus. Was schon draussen ist, verliert seine Knöpfe.
    pub fn withdraw(&mut self, key: &str, now: u64) {
        if key.is_empty() { return; }
        let (gone, keep): (VecDeque<Out>, VecDeque<Out>) = self.out.drain(..).partition(|o| o.key == key);
        gone.iter().for_each(drop_file);
        self.out = keep;
        let open: Vec<i64> = self.sent.iter_mut().filter(|x| x.key == key).filter_map(|x| { x.key.clear(); std::mem::take(&mut x.buttons).then_some(x.message) }).collect();
        for m in open { self.clear(m, now); }
    }
    pub fn to_of(&self, message: i64) -> Option<String> { self.sent.iter().rev().find(|x| x.message == message && !x.to.is_empty()).map(|x| x.to.clone()) }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn out(text: &str, key: &str) -> Out { Out { text: text.into(), key: key.into(), to: format!("an-{text}"), rows: vec![vec![("Ja".into(), "a:1".into())]], ..Default::default() } }

    #[test]
    fn keeps_order_and_remembers_whose_message_it_was() {
        let mut s = Store::default();
        s.push(out("a", "k1"), 1);
        s.push(out("b", "k2"), 1);
        let a = s.first().unwrap();
        assert_eq!(a.text, "a");
        s.done(&a, Some(11), 1);
        assert_eq!(s.first().unwrap().text, "b");
        assert_eq!(s.to_of(11).as_deref(), Some("an-a"));
        assert_eq!(s.to_of(99), None);
    }

    #[test]
    fn a_settled_matter_is_not_sent_anymore_or_loses_its_buttons() {
        let mut s = Store::default();
        s.push(out("offen", "k1"), 1);
        s.withdraw("k1", 1);
        assert!(s.first().is_none());
        // Schon gesendet: die Knöpfe kommen weg, die Antwort findet den Agenten weiterhin
        s.push(out("offen", "k2"), 1);
        let o = s.first().unwrap();
        s.done(&o, Some(5), 1);
        s.withdraw("k2", 1);
        let c = s.first().unwrap();
        assert!(c.kind == Kind::Clear && c.message == 5);
        s.done(&c, Some(5), 1);
        s.withdraw("k2", 1);
        assert!(s.first().is_none());
        assert_eq!(s.to_of(5).as_deref(), Some("an-offen"));
        // Genau während des Sendens zurückgezogen
        s.push(out("unterwegs", "k3"), 1);
        let o = s.first().unwrap();
        s.withdraw("k3", 1);
        s.done(&o, Some(6), 1);
        assert_eq!(s.first().map(|c| (c.kind, c.message)), Some((Kind::Clear, 6)));
    }

    #[test]
    fn survives_a_restart_without_old_approvals() {
        let dir = std::env::temp_dir().join(format!("lenzo-outbox-{}", std::process::id()));
        let path = dir.join("telegram.json");
        let mut s = Store { chat: 7, offset: 42, ..Default::default() };
        s.push(Out { brief: true, ..out("gesendete Freigabe", "f0") }, 100);
        let f = s.first().unwrap();
        s.done(&f, Some(3), 100);
        s.push(Out { brief: true, ..out("Freigabe", "f1") }, 100);
        s.push(out("Ergebnis", "e1"), 100);
        s.save(&path);
        let t = Store::load(&path, 7, 200);
        assert_eq!(t.offset, 42);
        assert_eq!(t.out.iter().map(|o| (o.kind, o.text.as_str())).collect::<Vec<_>>(), [(Kind::Text, "Ergebnis"), (Kind::Clear, "")]);
        // Viel später oder ein anderer Chat: nichts davon
        assert!(!Store::load(&path, 7, 100 + MAX_AGE).out.iter().any(|o| o.kind == Kind::Text));
        assert!(Store::load(&path, 8, 200).first().is_none());
        let _ = fs::remove_dir_all(dir);
    }
}
