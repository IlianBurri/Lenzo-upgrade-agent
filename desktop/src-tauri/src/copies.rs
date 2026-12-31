// Arbeitskopien: jeder Agent im Team arbeitet in seinem eigenen Git-Worktree im Datenordner der App. So überschreiben sich
// Agenten nicht gegenseitig, und im Projekt ändert sich erst etwas, wenn der Nutzer die Änderungen übernimmt.
//
// Regeln, damit nie Arbeit verloren geht:
// - Index, Branch und Dateien des Projekts werden nur beim Übernehmen berührt, und dort ganz oder gar nicht (git apply).
// - Bevor eine Kopie zurückgesetzt wird, liegt ihr Stand als Commit unter refs/lenzo/<Agent>/gesichert/….
// - Der Pfad einer Kopie ist fest: Claude Code findet seine Sitzungen über den Ordner wieder.
use crate::{files::Root, proc::NoWindow};
use serde::Serialize;
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::{atomic::{AtomicU32, Ordering}, Mutex},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Manager, State};

/// Immer nur ein Vorgang gleichzeitig: Schnappschuss, Übernehmen und Zurücksetzen dürfen sich nicht überholen
static LOCK: Mutex<()> = Mutex::new(());
static TEMP: AtomicU32 = AtomicU32::new(0);
const KEEP_BACKUPS: usize = 30;
/// Dateien von Lenzo, die der Agent braucht und ändern darf (der Rest von .lenzo bleibt im Projekt)
const DOCS: [&str; 3] = ["projekt.md", "bauplan.md", "businessplan.md"];
/// Gehört nie zu den Änderungen eines Agenten
const SKIP: [&str; 3] = [":(exclude).lenzo", ":(exclude,glob)**/node_modules", ":(exclude,glob)**/node_modules/**"];

const CLUES: [&str; 13] = ["package.json", "package-lock.json", "npm-shrinkwrap.json", "pnpm-lock.yaml", "yarn.lock", "bun.lock", "bun.lockb", "tsconfig.json", "Cargo.toml", "go.mod", "pyproject.toml", "pytest.ini", "requirements.txt"];
/// Einfache Seiten, die ohne Startbefehl zu sehen sind (phone.rs)
pub(crate) const PAGES: [&str; 2] = ["index.html", "public/index.html"];
/// So lange darf eine Prüfung dauern
const CHECK_LIMIT: Duration = Duration::from_secs(600);

pub(crate) struct Failed { code: i32, out: String, err: String }
impl From<Failed> for String {
    fn from(f: Failed) -> Self {
        if f.err.is_empty() { format!("git ist mit einem Fehler beendet ({}).", f.code) } else { f.err }
    }
}

/// git ohne Hooks (ein Auschecken in der Kopie soll nichts im Projekt auslösen), mit eigenem Namen für die Sicherungen
pub(crate) fn run(dir: &Path, args: &[&str], index: Option<&Path>, stdin: Option<&[u8]>) -> Result<Vec<u8>, Failed> {
    let fail = |e: std::io::Error| Failed { code: -1, out: String::new(), err: format!("git konnte nicht gestartet werden: {e}. Ist Git installiert?") };
    let mut cmd = Command::new("git");
    cmd.args(["-c", "core.hooksPath=.lenzo-keine-hooks", "-c", "core.quotepath=false", "-c", "gc.auto=0", "-c", "core.fsmonitor=false", "-c", "advice.detachedHead=false"])
        .args(args).current_dir(dir).env("GIT_TERMINAL_PROMPT", "0").env("LC_ALL", "C").no_window();
    for who in ["AUTHOR", "COMMITTER"] { cmd.env(format!("GIT_{who}_NAME"), "Lenzo").env(format!("GIT_{who}_EMAIL"), "lenzo@localhost"); }
    for v in ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"] { cmd.env_remove(v); }
    if let Some(i) = index { cmd.env("GIT_INDEX_FILE", i); }
    cmd.stdin(if stdin.is_some() { Stdio::piped() } else { Stdio::null() }).stdout(Stdio::piped()).stderr(Stdio::piped());
    let mut child = cmd.spawn().map_err(fail)?;
    let input = child.stdin.take().zip(stdin.map(<[u8]>::to_vec));
    let writer = input.map(|(mut pipe, data)| std::thread::spawn(move || { let _ = pipe.write_all(&data); }));
    let out = child.wait_with_output().map_err(fail)?;
    if let Some(w) = writer { let _ = w.join(); }
    if out.status.success() { return Ok(out.stdout); }
    Err(Failed { code: out.status.code().unwrap_or(-1), out: String::from_utf8_lossy(&out.stdout).into_owned(), err: String::from_utf8_lossy(&out.stderr).trim().to_string() })
}
pub(crate) fn git(dir: &Path, args: &[&str]) -> Result<String, String> { Ok(String::from_utf8_lossy(&run(dir, args, None, None)?).trim().to_string()) }

fn valid(agent: &str) -> Result<(), String> {
    let ok = !agent.is_empty() && agent.len() <= 64 && !agent.starts_with('-') && agent.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
    if ok { Ok(()) } else { Err("Ungültiger Agent.".into()) }
}

/// Geht es in diesem Projekt mit Arbeitskopien? Sonst der Grund, in Worten für den Nutzer.
pub(crate) fn available(project: &Path) -> Result<(), String> {
    let top = git(project, &["rev-parse", "--show-toplevel"]).map_err(|_| "Das Projekt ist kein Git-Repository.".to_string())?;
    if PathBuf::from(&top).canonicalize().ok() != project.canonicalize().ok() { return Err("Das Projekt ist nur ein Teil eines Git-Repositorys.".into()); }
    if git(project, &["rev-parse", "--verify", "-q", "HEAD"]).is_err() { return Err("Das Projekt hat noch keinen Commit.".into()); }
    if project.join(".gitmodules").exists() { return Err("Das Projekt enthält Submodule.".into()); }
    Ok(())
}

/// Aktueller Stand eines Ordners als Git-Baum, mit nicht committeten und neuen Dateien. Der echte Index bleibt, wie er ist.
pub(crate) fn snapshot(dir: &Path) -> Result<String, String> {
    let n = TEMP.fetch_add(1, Ordering::Relaxed);
    let index = std::env::temp_dir().join(format!("lenzo-index-{}-{n}", std::process::id()));
    let real = dir.join(git(dir, &["rev-parse", "--git-path", "index"])?);
    if real.exists() {
        // Die Uhrzeit muss mit: Git vergleicht sie mit den Dateien und liest jede neu, die gleich alt oder jünger ist als der
        // Index. Mit einer neueren Kopie übersähe es Änderungen gleicher Länge, die direkt nach dem letzten «git add» kamen.
        let at = fs::metadata(&real).and_then(|m| m.modified()).map_err(|e| e.to_string())?;
        fs::copy(&real, &index).map_err(|e| e.to_string())?;
        fs::File::options().write(true).open(&index).and_then(|f| f.set_modified(at)).map_err(|e| e.to_string())?;
    }
    let tree = (|| {
        let mut args = vec!["add", "-A", "--", "."];
        args.extend(SKIP);
        run(dir, &args, Some(&index), None)?;
        let files = run(dir, &["ls-files", "-s"], Some(&index), None)?;
        if files.split(|b| *b == b'\n').any(|l| l.starts_with(b"160000 ")) { return Err("Das Projekt enthält weitere Git-Repositorys.".to_string()); }
        Ok(String::from_utf8_lossy(&run(dir, &["write-tree"], Some(&index), None)?).trim().to_string())
    })();
    let _ = fs::remove_file(&index);
    let _ = fs::remove_file(index.with_extension("lock"));
    tree
}
pub(crate) fn commit(dir: &Path, tree: &str, parent: &str, message: &str) -> Result<String, String> { git(dir, &["commit-tree", tree, "-p", parent, "-m", message]) }
fn merge_from(project: &Path, base: &str, ours: &str, theirs: &str) -> Result<Merged, String> {
    match run(project, &["merge-tree", "--write-tree", "--name-only", "--no-messages", "-z", &format!("--merge-base={base}"), ours, theirs], None, None) {
        Ok(out) => Ok(Merged { tree: String::from_utf8_lossy(&out).split('\0').next().unwrap_or("").trim().to_string(), conflicts: vec![] }),
        Err(f) if f.code == 1 => {
            let mut p = f.out.split('\0').map(String::from).filter(|s| !s.is_empty());
            let tree = p.next().unwrap_or_default();
            let mut conflicts: Vec<String> = p.collect();
            conflicts.dedup();
            Ok(Merged { tree, conflicts })
        }
        Err(f) if f.err.contains("merge-base") || f.err.contains("usage") => Err("Dafür braucht es Git 2.40 oder neuer.".into()),
        Err(f) => Err(f.into()),
    }
}
/// Der Stand, von dem aus ein Agent in seiner Kopie arbeitet
pub(crate) fn base_ref(agent: &str) -> String { format!("refs/lenzo/{}/stand", agent) }
pub(crate) fn base_of(project: &Path, agent: &str) -> Result<String, String> { git(project, &["rev-parse", "--verify", "-q", &base_ref(agent)]).map_err(|_| "Die Arbeitskopie hat keinen Ausgangsstand.".to_string()) }
/// Beide Stände zusammengeführt, oder die Dateien, die sich nicht vertragen. Ändert keinen Ordner.
pub(crate) fn merge_trees(project: &Path, base: &str, ours: &str, theirs: &str) -> Result<Result<String, Vec<String>>, String> {
    let m = merge_from(project, base, ours, theirs)?;
    Ok(if m.conflicts.is_empty() { Ok(m.tree) } else { Err(m.conflicts) })
}
/// Stand des Projekts als Commit (hängt an keinem Branch)
pub(crate) fn project_commit(project: &Path) -> Result<String, String> { commit(project, &snapshot(project)?, "HEAD", "Lenzo: Stand des Projekts") }
fn tree_of(dir: &Path, rev: &str) -> Result<String, String> { git(dir, &["rev-parse", &format!("{rev}^{{tree}}")]) }

/// Geänderte Dateien zwischen zwei Ständen, mit der Zahl der Zeilen
fn compare(dir: &Path, base: &str, tree: &str) -> Result<Vec<Change>, String> {
    let status = run(dir, &["diff", "--no-renames", "--name-status", "-z", base, tree], None, None)?;
    let count = run(dir, &["diff", "--no-renames", "--numstat", "-z", base, tree], None, None)?;
    let text = |b: &[u8]| String::from_utf8_lossy(b).into_owned();
    let counts: Vec<String> = text(&count).split('\0').filter(|s| !s.is_empty()).map(String::from).collect();
    let parts: Vec<String> = text(&status).split('\0').filter(|s| !s.is_empty()).map(String::from).collect();
    Ok(parts.chunks(2).filter(|c| c.len() == 2).map(|c| {
        let mut n = counts.iter().find(|l| l.splitn(3, '\t').nth(2) == Some(&c[1])).map(|l| l.split('\t')).into_iter().flatten();
        let num = |s: Option<&str>| s.and_then(|x| x.parse().ok());
        Change { path: c[1].clone(), status: match c[0].as_str() { "A" => "neu", "D" => "gelöscht", _ => "geändert" }.into(), added: num(n.next()), removed: num(n.next()) }
    }).collect())
}

pub(crate) struct Copy { pub(crate) project: PathBuf, path: PathBuf, agent: String }

impl Copy {
    fn base_ref(&self) -> String { base_ref(&self.agent) }
    fn base(&self) -> Result<String, String> { base_of(&self.project, &self.agent) }
    fn set_base(&self, rev: &str) -> Result<(), String> { git(&self.project, &["update-ref", &self.base_ref(), rev]).map(|_| ()) }

    /// Legt ein Bild vom Test (tester.rs) nach .lenzo/testbilder und gibt den Pfad in der Kopie zurück
    pub(crate) fn give_picture(&self, name: &str, png: &[u8]) -> Result<String, String> {
        let dir = self.path.join(".lenzo").join("testbilder");
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        // Der Agent könnte hier eine Verknüpfung nach aussen angelegt haben
        let (real, home) = (dir.canonicalize().map_err(|e| e.to_string())?, self.path.canonicalize().map_err(|e| e.to_string())?);
        if real != home.join(".lenzo").join("testbilder") { return Err("Der Ordner für Bilder zeigt aus der Kopie hinaus.".into()); }
        // Bilder früherer Tests braucht er nicht mehr. Der Name beginnt mit der Zeit des Tests.
        let run = name.split('-').next().unwrap_or(name);
        for old in fs::read_dir(&real).into_iter().flatten().flatten() {
            if !old.file_name().to_string_lossy().starts_with(run) { let _ = fs::remove_file(old.path()); }
        }
        let file = real.join(name);
        let _ = fs::remove_file(&file);
        fs::write(file, png).map_err(|e| e.to_string())?;
        Ok(format!(".lenzo/testbilder/{name}"))
    }

    /// Gehört der Ordner wirklich als Worktree zu diesem Projekt?
    fn exists(&self) -> bool {
        let common = |d: &Path| git(d, &["rev-parse", "--path-format=absolute", "--git-common-dir"]).ok().and_then(|p| PathBuf::from(p).canonicalize().ok());
        let top = git(&self.path, &["rev-parse", "--show-toplevel"]).ok().and_then(|p| PathBuf::from(p).canonicalize().ok());
        self.path.is_dir() && top.is_some() && top == self.path.canonicalize().ok() && common(&self.path) == common(&self.project) && self.base().is_ok()
    }

    /// Kopie anlegen, falls es sie nicht gibt
    fn create(&self) -> Result<(), String> {
        if self.exists() { return Ok(()); }
        // Ein Ordner, den git nicht (mehr) kennt, kann noch Arbeit enthalten: zur Seite legen statt löschen
        if self.path.exists() { fs::rename(&self.path, self.path.with_extension(format!("alt-{}", now()))).map_err(|e| e.to_string())?; }
        if let Some(d) = self.path.parent() { fs::create_dir_all(d).map_err(|e| e.to_string())?; }
        let c = project_commit(&self.project)?;
        git(&self.project, &["worktree", "add", "-f", "--detach", &self.path.to_string_lossy(), &c])?;
        self.set_base(&c)
    }

    /// Hat der Agent etwas geändert, das noch nicht übernommen ist? Gibt den Baum seines Stands zurück.
    fn pending(&self) -> Result<Option<String>, String> {
        let t = snapshot(&self.path)?;
        Ok(if t == tree_of(&self.project, &self.base()?)? { None } else { Some(t) })
    }

    /// Stand des Agenten als Commit sichern (git show refs/lenzo/<Agent>/gesichert/<Zeit>), ältere Sicherungen aufräumen
    fn backup(&self, tree: &str) -> Result<String, String> {
        let c = commit(&self.project, tree, &self.base()?, "Lenzo: Stand des Agenten")?;
        let dir = format!("refs/lenzo/{}/gesichert/", self.agent);
        git(&self.project, &["update-ref", &format!("{dir}{}-{}", now(), &c[..8]), &c])?;
        let all = git(&self.project, &["for-each-ref", "--sort=-refname", "--format=%(refname)", &dir])?;
        for old in all.lines().skip(KEEP_BACKUPS) { let _ = git(&self.project, &["update-ref", "-d", old]); }
        Ok(c)
    }

    /// Kopie genau auf einen Commit setzen. Vorher muss der Stand gesichert sein. Ignorierte Dateien (Build, Cache) bleiben.
    fn reset(&self, rev: &str) -> Result<(), String> {
        git(&self.path, &["checkout", "-q", "-f", "--detach", rev])?;
        git(&self.path, &["clean", "-fdq", "-e", "node_modules", "-e", ".lenzo"])?;
        self.set_base(rev)
    }

    /// Ohne offene Änderungen: auf den jetzigen Stand des Projekts bringen. Danach liegen Abhängigkeiten und Plan bereit.
    fn refresh(&self) -> Result<(), String> {
        if self.pending()?.is_none() {
            let c = project_commit(&self.project)?;
            if tree_of(&self.project, &c)? != tree_of(&self.project, &self.base()?)? || git(&self.path, &["rev-parse", "HEAD"])? != self.base()? { self.reset(&c)?; }
        }
        self.link_modules(Path::new(""), 0);
        self.docs_in();
        Ok(())
    }

    /// node_modules verknüpfen statt kopieren (klappt es nicht, muss der Agent selbst installieren)
    fn link_modules(&self, rel: &Path, depth: usize) {
        for e in fs::read_dir(self.project.join(rel)).into_iter().flatten().flatten() {
            let (name, kind) = (e.file_name(), e.file_type());
            if !kind.is_ok_and(|k| k.is_dir()) || name == ".git" || name == "target" { continue; }
            let here = rel.join(&name);
            let target = self.path.join(&here);
            if name == "node_modules" {
                if target.symlink_metadata().is_err() && target.parent().is_some_and(Path::is_dir) { let _ = link(&e.path(), &target); }
            } else if depth < 3 && target.is_dir() { self.link_modules(&here, depth + 1); }
        }
    }
    fn unlink_modules(dir: &Path, depth: usize) {
        for e in fs::read_dir(dir).into_iter().flatten().flatten() {
            let Ok(kind) = e.file_type() else { continue };
            if kind.is_symlink() { if e.file_name() == "node_modules" { let _ = fs::remove_file(e.path()).or_else(|_| fs::remove_dir(e.path())); } }
            else if kind.is_dir() && depth < 4 && e.file_name() != "node_modules" { Self::unlink_modules(&e.path(), depth + 1); }
        }
    }

    /// Ordner von git für diese Kopie: dort merken wir uns, welche Fassung von Plan und Übersicht der Agent bekommen hat
    fn private(&self) -> Option<PathBuf> { git(&self.path, &["rev-parse", "--absolute-git-dir"]).ok().map(PathBuf::from) }
    fn docs_in(&self) {
        let Some(private) = self.private() else { return };
        self.docs_out();
        for f in DOCS {
            let Ok(text) = fs::read(self.project.join(".lenzo").join(f)) else { continue };
            let _ = fs::create_dir_all(self.path.join(".lenzo"));
            if fs::write(self.path.join(".lenzo").join(f), &text).is_ok() { let _ = fs::write(private.join(format!("lenzo-{f}")), &text); }
        }
    }
    /// Plan und Übersicht, die der Agent geschrieben hat, gehen direkt ins Projekt (sie gehören Lenzo, nicht dem Code).
    /// Wurde die Datei inzwischen auch im Projekt geändert, gewinnt das Projekt.
    fn docs_out(&self) {
        let Some(private) = self.private() else { return };
        for f in DOCS {
            let (mine, given, theirs) = (fs::read(self.path.join(".lenzo").join(f)).ok(), fs::read(private.join(format!("lenzo-{f}"))).ok(), self.project.join(".lenzo").join(f));
            let Some(mine) = mine else { continue };
            if Some(&mine) == given.as_ref() || fs::read(&theirs).ok() != given { continue; }
            let _ = fs::create_dir_all(self.project.join(".lenzo"));
            if fs::write(&theirs, &mine).is_ok() { let _ = fs::write(private.join(format!("lenzo-{f}")), &mine); }
        }
    }

    fn changes(&self) -> Result<Option<Changes>, String> {
        self.docs_out();
        let Some(tree) = self.pending()? else { return Ok(None) };
        let base = self.base()?;
        let files = compare(&self.project, &base, &tree)?;
        Ok(Some(Changes { tree, files }))
    }

    /// Die Änderungen des Agenten mit dem jetzigen Stand des Projekts zusammenführen, nur in der Datenbank von git
    fn merge(&self, ours: &str, theirs: &str) -> Result<Merged, String> { self.merge_from(&self.base()?, ours, theirs) }
    fn merge_from(&self, base: &str, ours: &str, theirs: &str) -> Result<Merged, String> { merge_from(&self.project, base, ours, theirs) }

    /// Änderungen ins Projekt übernehmen. `seen` ist der Stand, den der Nutzer geprüft hat. Bei Konflikten passiert nichts.
    fn take(&self, seen: &str) -> Result<Vec<String>, String> {
        let Some(tree) = self.pending()? else { return Ok(vec![]) };
        if tree != seen { return Err("Der Agent hat inzwischen weitergearbeitet. Schau dir die Änderungen nochmals an.".into()); }
        let theirs = self.backup(&tree)?;
        let ours = project_commit(&self.project)?;
        let merged = self.merge(&ours, &theirs)?;
        if !merged.conflicts.is_empty() { return Ok(merged.conflicts); }
        if self.apply(&ours, &merged.tree).map_err(|e| format!("Nicht übernommen, im Projekt ist alles wie vorher: {e}"))? {
            // Für «Rückgängig»: der Stand danach, sein Vorgänger ist der Stand davor
            let after = commit(&self.project, &merged.tree, &ours, "Lenzo: übernommen")?;
            git(&self.project, &["update-ref", &self.taken_ref(), &after])?;
        } else {
            // Stand schon alles im Projekt, gibt es nichts zurückzunehmen, auch nicht das Übernehmen davor
            let _ = git(&self.project, &["update-ref", "-d", &self.taken_ref()]);
        }
        self.reset(&project_commit(&self.project)?)?;
        Ok(vec![])
    }

    /// Das Projekt vom Stand `from` auf `to` bringen. Gibt false zurück, wenn es keinen Unterschied gibt.
    fn apply(&self, from: &str, to: &str) -> Result<bool, String> {
        let patch = run(&self.project, &["diff", "--binary", "--full-index", "--no-renames", "--no-ext-diff", "--no-textconv", "--no-color", "--src-prefix=a/", "--dst-prefix=b/", from, to], None, None)?;
        // git apply schreibt erst, wenn alles passt. Den Index lässt es in Ruhe: die Änderungen liegen wie selbst gemacht im Ordner.
        if !patch.is_empty() { run(&self.project, &["apply", "--whitespace=nowarn", "-"], None, Some(&patch))?; }
        Ok(!patch.is_empty())
    }

    fn taken_ref(&self) -> String { format!("refs/lenzo/{}/uebernommen", self.agent) }
    /// Das letzte Übernehmen, das sich noch zurücknehmen lässt
    fn taken(&self) -> Option<String> { git(&self.project, &["rev-parse", "--verify", "-q", &self.taken_ref()]).ok() }

    /// Das letzte Übernehmen zurücknehmen. Was seither im Projekt dazukam, bleibt. Wurden dieselben Stellen weiterbearbeitet,
    /// passiert nichts. Danach liegen die Änderungen wieder offen in der Arbeitskopie, samt dem, was der Agent seither getan hat.
    fn undo(&self, id: &str) -> Result<Undone, String> {
        if self.taken().as_deref() != Some(id) { return Err("Das lässt sich nicht mehr zurücknehmen, inzwischen wurde etwas anderes übernommen.".into()); }
        let now = project_commit(&self.project)?;
        let back = self.merge_from(id, &now, &format!("{id}^"))?;
        if !back.conflicts.is_empty() { return Ok(Undone { conflicts: back.conflicts, open: false }); }
        // Zuerst die Kopie vorbereiten: geht dabei etwas schief, ist im Projekt noch nichts passiert
        self.create()?;
        let theirs = match self.pending()? { Some(t) => self.backup(&t)?, None => self.base()? };
        let copy = self.merge(&now, &theirs)?;
        if !self.apply(&now, &back.tree).map_err(|e| format!("Nicht zurückgenommen, im Projekt ist alles wie vorher: {e}"))? { return Err("Diese Änderungen sind nicht mehr im Projekt.".into()); }
        git(&self.project, &["update-ref", "-d", &self.taken_ref()])?;
        // Passt die neue Arbeit des Agenten nicht dazu, bleibt seine Kopie, wie sie ist
        let open = copy.conflicts.is_empty() && self.reopen(&copy.tree).is_ok();
        Ok(Undone { conflicts: vec![], open })
    }
    /// Kopie auf den Stand des Projekts setzen und `tree` als offene Änderung hineinlegen
    fn reopen(&self, tree: &str) -> Result<(), String> {
        self.reset(&project_commit(&self.project)?)?;
        git(&self.path, &["read-tree", "--reset", "-u", tree])?;
        git(&self.path, &["reset", "-q"])?;
        self.refresh()
    }

    fn discard(&self) -> Result<(), String> {
        if let Some(tree) = self.pending()? { self.backup(&tree)?; }
        self.reset(&project_commit(&self.project)?)
    }

    /// Konflikt: neuen Stand des Projekts in die Kopie holen. Wo es nicht passt, stehen Konfliktmarken, die der Agent auflöst.
    fn catch_up(&self) -> Result<Vec<String>, String> {
        let Some(tree) = self.pending()? else { self.refresh()?; return Ok(vec![]) };
        let theirs = self.backup(&tree)?;
        let ours = project_commit(&self.project)?;
        let merged = self.merge(&ours, &theirs)?;
        self.reset(&ours)?;
        git(&self.path, &["read-tree", "--reset", "-u", &merged.tree])?;
        git(&self.path, &["reset", "-q"])?;
        Ok(merged.conflicts)
    }

    /// Prüf-Kopie: ein eigener Worktree genau auf dem Stand `tree`. Was Tests schreiben, landet so nie in den Änderungen, und der
    /// Agent kann nebenher weiterarbeiten. Ignorierte Dateien (Build, Cache) bleiben für den nächsten Lauf.
    fn check_copy(&self) -> Copy {
        let path = self.path.parent().unwrap_or(&self.path).join(".pruefung").join(&self.agent);
        Copy { project: self.project.clone(), path, agent: self.agent.clone() }
    }
    fn prepare_check(&self, tree: &str) -> Result<PathBuf, String> {
        let c = self.check_copy();
        self.checkout(&c, tree)?;
        c.link_modules(Path::new(""), 0);
        Ok(c.path)
    }
    /// Eine Kopie ohne eigene Arbeit genau auf den Stand `tree` bringen
    fn checkout(&self, c: &Copy, tree: &str) -> Result<(), String> {
        let rev = commit(&self.project, tree, &self.base()?, "Lenzo: Stand der Prüfung")?;
        if c.exists() {
            git(&c.path, &["checkout", "-q", "-f", "--detach", &rev])?;
            git(&c.path, &["clean", "-fdq", "-e", "node_modules"])?;
        } else {
            c.remove_check()?;
            if let Some(d) = c.path.parent() { fs::create_dir_all(d).map_err(|e| e.to_string())?; }
            git(&c.project, &["worktree", "add", "-f", "--detach", &c.path.to_string_lossy(), &rev])?;
        }
        Ok(())
    }
    /// Kopie zum Ausprobieren (preview.rs), getrennt von der Prüf-Kopie: Tests setzen jene zurück, während die App noch läuft
    fn preview_copy(&self) -> Copy {
        let path = self.path.parent().unwrap_or(&self.path).join(".vorschau").join(&self.agent);
        Copy { project: self.project.clone(), path, agent: self.agent.clone() }
    }
    /// Gibt den Ordner zurück und welche .env-Dateien dort fehlen. Lenzo kopiert sie nicht: darin stehen oft Schlüssel.
    pub(crate) fn prepare_preview(&self, tree: &str) -> Result<(PathBuf, Vec<String>), String> {
        valid_tree(tree)?;
        let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let c = self.preview_copy();
        self.checkout(&c, tree)?;
        c.clone_modules(Path::new(""), 0);
        let mut missing: Vec<String> = fs::read_dir(&self.project).into_iter().flatten().flatten()
            .filter_map(|e| e.file_name().into_string().ok())
            .filter(|n| matches!(n.as_str(), ".env" | ".env.local" | ".env.development" | ".env.development.local") && !c.path.join(n).exists()).collect();
        missing.sort();
        Ok((c.path, missing))
    }
    /// node_modules als echte Dateien statt als Verknüpfung: Dev-Server wie Vite geben Dateien ausserhalb des Ordners nicht heraus,
    /// Schriften und Bilder aus Paketen fehlten sonst. Harte Links brauchen keinen Platz und kaum Zeit.
    fn clone_modules(&self, rel: &Path, depth: usize) {
        for e in fs::read_dir(self.project.join(rel)).into_iter().flatten().flatten() {
            let (name, kind) = (e.file_name(), e.file_type());
            if !kind.is_ok_and(|k| k.is_dir()) || name == ".git" || name == "target" { continue; }
            let here = rel.join(&name);
            let target = self.path.join(&here);
            if name != "node_modules" { if depth < 3 && target.is_dir() { self.clone_modules(&here, depth + 1); } continue; }
            if !target.parent().is_some_and(Path::is_dir) { continue; }
            // Nur neu anlegen, wenn im Projekt seither etwas installiert wurde
            let (stamp, mark) = (modules_stamp(&e.path()), target.join(".lenzo-stand"));
            if fs::read_to_string(&mark).is_ok_and(|s| s == stamp) { continue; }
            let _ = fs::remove_dir_all(&target);
            if clone_tree(&e.path(), &target).is_ok() { let _ = fs::write(&mark, stamp); }
        }
    }
    /// Nur für Kopien, in denen nie eigene Arbeit liegt
    fn remove_check(&self) -> Result<(), String> {
        if !self.path.exists() { return Ok(()); }
        Self::unlink_modules(&self.path, 0);
        if git(&self.project, &["worktree", "remove", "--force", &self.path.to_string_lossy()]).is_err() { fs::remove_dir_all(&self.path).map_err(|e| e.to_string())?; }
        Ok(())
    }
    /// Dateien, an denen Lenzo erkennt, womit geprüft wird. Text nur, wo er gebraucht wird, sonst reicht der Hash.
    fn clues(&self, tree: &str) -> Result<Vec<Clue>, String> {
        let mut args = vec!["ls-tree", "-z", tree, "--"];
        args.extend(CLUES);
        let list = run(&self.project, &args, None, None)?;
        Ok(String::from_utf8_lossy(&list).split('\0').filter_map(|l| {
            let (meta, name) = l.split_once('\t')?;
            let hash = meta.split(' ').nth(2)?.to_string();
            let text = if name == "package.json" || name == "pyproject.toml" { git(&self.project, &["cat-file", "blob", &hash]).ok() } else { None };
            Some(Clue { name: name.into(), hash, text })
        }).collect())
    }

    /// Kopie entfernen, wenn nichts offen ist (beim nächsten Auftrag entsteht sie am selben Ort neu)
    fn release(&self) -> Result<bool, String> {
        if !self.exists() || self.changes()?.is_some() { return Ok(false); }
        let _ = self.check_copy().remove_check();
        let _ = self.preview_copy().remove_check();
        // Verknüpfungen zuerst, damit beim Löschen nie die echten node_modules erwischt werden
        Self::unlink_modules(&self.path, 0);
        git(&self.project, &["worktree", "remove", "--force", &self.path.to_string_lossy()])?;
        Ok(true)
    }
}

struct Merged { tree: String, conflicts: Vec<String> }
#[derive(Serialize)]
pub struct Change { path: String, status: String, added: Option<u32>, removed: Option<u32> }
#[derive(Serialize)]
pub struct Changes { tree: String, files: Vec<Change> }
#[derive(Serialize)]
pub struct Clue { name: String, hash: String, text: Option<String> }
/// Vorher und nachher: daran sieht man auch, ob der Agent Skripte oder Pakete geändert hat
#[derive(Serialize)]
pub struct Clues { now: Vec<Clue>, before: Vec<Clue>, /** Seite, die sich ohne Startbefehl ansehen lässt */ page: Option<String> }
#[derive(Serialize)]
pub struct CheckRun { code: Option<i32>, timed_out: bool, stdout: String, stderr: String, seconds: u64 }
/// Nach «Rückgängig»: Dateien mit Konflikt (dann ist nichts passiert), und ob die Änderungen wieder offen in der Kopie liegen
#[derive(Serialize)]
pub struct Undone { conflicts: Vec<String>, open: bool }
/// Wo der Agent arbeitet. Ohne Kopie: `path` ist das Projekt, `reason` sagt, warum.
#[derive(Serialize)]
pub struct Place { path: String, copy: bool, reason: String }

#[cfg(unix)]
fn link(from: &Path, to: &Path) -> std::io::Result<()> { std::os::unix::fs::symlink(from, to) }
/// Symlinks verlangen unter Windows Adminrechte oder den Entwicklermodus. Eine Junction geht immer.
#[cfg(windows)]
fn link(from: &Path, to: &Path) -> std::io::Result<()> { std::os::windows::fs::symlink_dir(from, to).or_else(|_| junction(from, to)) }
#[cfg(windows)]
fn junction(from: &Path, to: &Path) -> std::io::Result<()> {
    use std::os::windows::process::CommandExt;
    // mklink versteht die Schreibweise \\?\C:\… von canonicalize nicht. Namen dürfen unter Windows keine Anführungszeichen enthalten.
    let text = |p: &Path| p.to_string_lossy().trim_start_matches(r"\\?\").replace('/', r"\");
    let ok = Command::new("cmd").raw_arg(format!("/D /C mklink /J \"{}\" \"{}\"", text(to), text(from))).stdout(Stdio::null()).stderr(Stdio::null()).no_window().status()?.success();
    if ok { Ok(()) } else { Err(std::io::Error::other("mklink")) }
}

/// Woran man merkt, dass npm, pnpm oder yarn etwas installiert haben
fn modules_stamp(dir: &Path) -> String {
    ["", ".package-lock.json", ".modules.yaml", ".yarn-integrity", ".yarn-state.yml"].iter()
        .map(|f| fs::metadata(dir.join(f)).and_then(|m| m.modified()).ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_nanos()).to_string())
        .collect::<Vec<_>>().join(" ")
}
/// Ordner mit harten Links nachbauen (auf einer anderen Platte: kopieren). Zwischenspeicher bleiben weg, die legt jede App selbst an.
fn clone_tree(from: &Path, to: &Path) -> std::io::Result<()> {
    fs::create_dir_all(to)?;
    for e in fs::read_dir(from)? {
        let e = e?;
        let (name, kind, src) = (e.file_name(), e.file_type()?, e.path());
        if name == ".vite" || name == ".cache" { continue; }
        let dst = to.join(&name);
        if kind.is_dir() { clone_tree(&src, &dst)?; }
        else if kind.is_symlink() {
            // Unter Unix gleich wieder als Verknüpfung (.bin, pnpm, Workspaces). Unter Windows sind es Ordner.
            #[cfg(unix)]
            let _ = fs::read_link(&src).and_then(|t| std::os::unix::fs::symlink(t, &dst));
            #[cfg(windows)]
            let _ = src.canonicalize().and_then(|t| link(&t, &dst));
        }
        else if fs::hard_link(&src, &dst).is_err() { fs::copy(&src, &dst)?; }
    }
    Ok(())
}

fn now() -> u128 { SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis()) }

pub(crate) fn copy_of(app: &AppHandle, root: &Root, dir: &str, agent: &str) -> Result<Copy, String> {
    valid(agent)?;
    let project = root.project(dir)?;
    let path = app.path().app_data_dir().map_err(|e| e.to_string())?.join("Arbeitskopien").join(crate::chats::key(&project)).join(agent);
    Ok(Copy { project, path, agent: agent.into() })
}

// Alle Befehle laufen neben der Oberfläche (async): in grossen Projekten dauert ein Schnappschuss länger als einen Augenblick

/// Vor jedem Auftrag: Kopie anlegen oder auffrischen. Geht es nicht, arbeitet der Agent wie bisher im Projekt.
/// Liegt schon eine Kopie mit offener Arbeit da, ist ein Fehler ein Fehler: dann nicht still ins Projekt ausweichen.
#[tauri::command(async)]
pub fn copy_prepare(app: AppHandle, root: State<Root>, dir: String, agent: String) -> Result<Place, String> {
    let c = copy_of(&app, &root, &dir, &agent)?;
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let had = c.path.exists();
    match available(&c.project).and_then(|()| c.create()).and_then(|()| c.refresh()) {
        Ok(()) => {
            let path = c.path.canonicalize().map_err(|e| e.to_string())?;
            root.add_copy(&c.project, &path);
            Ok(Place { path: path.to_string_lossy().into_owned(), copy: true, reason: String::new() })
        }
        Err(e) if had => Err(format!("Die Arbeitskopie lässt sich nicht vorbereiten: {e}")),
        Err(reason) => Ok(Place { path: c.project.to_string_lossy().into_owned(), copy: false, reason }),
    }
}

/// Offene Änderungen eines Agenten, null ohne Kopie oder ohne Änderungen
#[tauri::command(async)]
pub fn copy_changes(app: AppHandle, root: State<Root>, dir: String, agent: String) -> Result<Option<Changes>, String> {
    let c = copy_of(&app, &root, &dir, &agent)?;
    let changes = {
        let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
        if c.path.is_dir() && c.exists() { c.changes()? } else { None }
    };
    // Ohne Änderungen gibt es keine Karte und damit keinen Knopf mehr, um die App zu stoppen
    if changes.is_none() { crate::preview::stop_for(&app, &c.project, Some(&c.agent)); }
    Ok(changes)
}

fn valid_tree(tree: &str) -> Result<(), String> {
    if tree.is_empty() || !tree.chars().all(|x| x.is_ascii_hexdigit()) { Err("Ungültiger Stand.".into()) } else { Ok(()) }
}

/// Womit lässt sich dieser Stand prüfen?
#[tauri::command(async)]
pub fn copy_clues(app: AppHandle, root: State<Root>, dir: String, agent: String, tree: String) -> Result<Clues, String> {
    valid_tree(&tree)?;
    let c = copy_of(&app, &root, &dir, &agent)?;
    Ok(Clues { page: PAGES.iter().find(|p| git(&c.project, &["cat-file", "-e", &format!("{tree}:{p}")]).is_ok()).map(|p| p.to_string()), now: c.clues(&tree)?, before: c.clues(&tree_of(&c.project, &c.base()?)?)? })
}

/// Der Ordner des Projekts selbst, als wäre er die Kopie eines Agenten: so lässt er sich fürs Handy genauso ansehen (phonePicture.ts)
pub(crate) const PROJECT: &str = "projekt";
/// Leerer Stand in git: für Projekte, in denen noch nie gespeichert wurde
const EMPTY: &str = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";
#[derive(Serialize)]
pub struct Unsaved { /** Kennung des genauen Stands: gespeichert wird nur, was das Handy zeigte */ tree: String, files: Vec<Change>, diff: String, cut: bool }

fn unsaved(dir: &Path) -> Result<Unsaved, String> {
    let tree = snapshot(dir)?;
    // Den leeren Stand kennt git nur, wenn er einmal angelegt wurde
    let base = match tree_of(dir, "HEAD") { Ok(t) => t, Err(_) => { run(dir, &["mktree"], None, Some(b""))?; EMPTY.into() } };
    let files = compare(dir, &base, &tree)?;
    let mut diff = git(dir, &["diff", "--no-renames", "--no-ext-diff", "--no-color", &base, &tree])?;
    let cut = diff.len() > 400_000;
    diff.truncate(diff.floor_char_boundary(400_000));
    Ok(Unsaved { tree, files, diff, cut })
}

/// Was im Projekt noch nicht gespeichert (committet) ist, fürs Handy. Ohne .lenzo.
#[tauri::command(async)]
pub fn project_changes(root: State<Root>, dir: String) -> Result<Unsaved, String> { unsaved(&root.project(&dir)?) }

#[derive(Serialize)]
pub struct Shown { tree: String, clues: Clues }
/// Der jetzige Stand des Projekts und womit er sich ansehen lässt
#[tauri::command(async)]
pub fn project_clues(app: AppHandle, root: State<Root>, dir: String) -> Result<Shown, String> {
    let c = copy_of(&app, &root, &dir, PROJECT)?;
    available(&c.project)?;
    let tree = snapshot(&c.project)?;
    c.set_base(&git(&c.project, &["rev-parse", "HEAD"])?)?;
    let page = PAGES.iter().find(|p| git(&c.project, &["cat-file", "-e", &format!("{tree}:{p}")]).is_ok()).map(|p| p.to_string());
    Ok(Shown { clues: Clues { page, now: c.clues(&tree)?, before: c.clues(&tree)? }, tree })
}

/// Einen Befehl in der Prüf-Kopie ausführen, genau auf dem Stand `tree` (`before`: auf dem Ausgangsstand ohne die Änderungen).
/// Die Oberfläche fragt vorher um Erlaubnis. Die Sperre gilt nur fürs Vorbereiten, nicht während der Befehl läuft.
#[tauri::command]
pub async fn copy_check(app: AppHandle, root: State<'_, Root>, dir: String, agent: String, tree: String, before: bool, command: String) -> Result<CheckRun, String> {
    valid_tree(&tree)?;
    if command.trim().is_empty() || command.len() > 2000 { return Err("Leerer oder zu langer Befehl.".into()); }
    let c = copy_of(&app, &root, &dir, &agent)?;
    tauri::async_runtime::spawn_blocking(move || {
        let path = {
            let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
            let t = if before { tree_of(&c.project, &c.base()?)? } else { tree };
            c.prepare_check(&t)?
        };
        let start = Instant::now();
        // CI=1: kein Beobachten von Dateien, keine Rückfragen
        let r = crate::llm::run(&path, &command, CHECK_LIMIT, &[("CI", "1"), ("NO_COLOR", "1"), ("FORCE_COLOR", "0")])?;
        Ok(CheckRun { code: r.code, timed_out: r.timed_out, stdout: r.stdout, stderr: r.stderr, seconds: start.elapsed().as_secs() })
    }).await.map_err(|e| e.to_string())?
}

/// Unterschied einer Datei (oder mit «.» aller Dateien), höchstens 200 kB
#[tauri::command(async)]
pub fn copy_diff(app: AppHandle, root: State<Root>, dir: String, agent: String, tree: String, path: String) -> Result<String, String> {
    let c = copy_of(&app, &root, &dir, &agent)?;
    valid_tree(&tree)?;
    let mut out = git(&c.project, &["--literal-pathspecs", "diff", "--no-renames", "--no-ext-diff", "--no-color", &c.base()?, &tree, "--", &path])?;
    out.truncate(out.floor_char_boundary(200_000));
    Ok(out)
}

/// Übernehmen. Gibt die Dateien mit Konflikt zurück; ist die Liste leer, liegen die Änderungen im Projekt.
#[tauri::command(async)]
pub fn copy_take(app: AppHandle, root: State<Root>, dir: String, agent: String, tree: String) -> Result<Vec<String>, String> {
    let c = copy_of(&app, &root, &dir, &agent)?;
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let conflicts = c.take(&tree)?;
    if conflicts.is_empty() { crate::preview::stop_for(&app, &c.project, Some(&c.agent)); crate::tester::forget(&app, &c.project, &c.agent); }
    Ok(conflicts)
}

/// Kennung des letzten Übernehmens, solange es sich zurücknehmen lässt
#[tauri::command(async)]
pub fn copy_taken(app: AppHandle, root: State<Root>, dir: String, agent: String) -> Result<Option<String>, String> { Ok(copy_of(&app, &root, &dir, &agent)?.taken()) }

#[tauri::command(async)]
pub fn copy_undo(app: AppHandle, root: State<Root>, dir: String, agent: String, id: String) -> Result<Undone, String> {
    valid_tree(&id)?;
    let c = copy_of(&app, &root, &dir, &agent)?;
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    c.undo(&id)
}

#[tauri::command(async)]
pub fn copy_discard(app: AppHandle, root: State<Root>, dir: String, agent: String) -> Result<(), String> {
    let c = copy_of(&app, &root, &dir, &agent)?;
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    crate::preview::stop_for(&app, &c.project, Some(&c.agent));
    crate::tester::forget(&app, &c.project, &c.agent);
    c.discard()
}

#[tauri::command(async)]
pub fn copy_catch_up(app: AppHandle, root: State<Root>, dir: String, agent: String) -> Result<Vec<String>, String> {
    let c = copy_of(&app, &root, &dir, &agent)?;
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    c.catch_up()
}

#[tauri::command(async)]
pub fn copy_release(app: AppHandle, root: State<Root>, dir: String, agent: String) -> Result<bool, String> {
    let c = copy_of(&app, &root, &dir, &agent)?;
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    crate::preview::stop_for(&app, &c.project, Some(&c.agent));
    c.release()
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Dir(PathBuf);
    impl Drop for Dir { fn drop(&mut self) { let _ = fs::remove_dir_all(&self.0); } }
    /// Projekt mit einem Commit, dazu nicht committete und neue Dateien
    fn setup(name: &str) -> (Dir, Copy) {
        let base = std::env::temp_dir().join(format!("lenzo-kopie-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let p = base.join("projekt");
        fs::create_dir_all(p.join(".lenzo")).unwrap();
        let project = p.canonicalize().unwrap();
        git(&project, &["init", "-q", "-b", "main"]).unwrap();
        // Unter Windows wandelt git Zeilenenden oft um. Die Tests vergleichen genau, darum hier fest; CRLF hat einen eigenen Test.
        git(&project, &["config", "core.autocrlf", "false"]).unwrap();
        w(&project, "a.txt", "eins\nzwei\ndrei\nvier\nfünf\nsechs\nsieben\nacht\n");
        w(&project, "weg.txt", "alt\n");
        w(&project, ".gitignore", "node_modules/\n.env\n");
        git(&project, &["add", "."]).unwrap();
        git(&project, &["commit", "-q", "-m", "Start"]).unwrap();
        w(&project, "a.txt", "eins\nzwei\ndrei\nvier\nfünf\nsechs\nsieben\nACHT\n");
        w(&project, "neu bei mir.txt", "unversioniert\n");
        w(&project, ".env", "GEHEIM=1\n");
        w(&project, ".lenzo/projekt.md", "# Alt\n");
        w(&project, ".lenzo/businessplan.md", "# Plan\n");
        w(&project, ".lenzo/protokoll.jsonl", "{}\n");
        fs::create_dir_all(project.join("node_modules/x")).unwrap();
        w(&project, "node_modules/x/i.js", "1\n");
        let path = base.join("kopien").join("noah");
        (Dir(base), Copy { project, path, agent: "noah".into() })
    }
    fn w(d: &Path, f: &str, t: &str) { fs::write(d.join(f), t).unwrap(); }
    fn r(d: &Path, f: &str) -> String { fs::read_to_string(d.join(f)).unwrap() }
    fn ready(c: &Copy) { available(&c.project).unwrap(); c.create().unwrap(); c.refresh().unwrap(); }
    fn state(p: &Path) -> (String, String, String) { (git(p, &["status", "--porcelain=v1", "-uall"]).unwrap(), git(p, &["rev-parse", "HEAD"]).unwrap(), git(p, &["diff"]).unwrap()) }

    #[test]
    fn starts_from_current_state_without_touching_the_project() {
        let (_d, c) = setup("start");
        let before = state(&c.project);
        ready(&c);
        assert_eq!(r(&c.path, "a.txt"), r(&c.project, "a.txt"));
        assert_eq!(r(&c.path, "neu bei mir.txt"), "unversioniert\n");
        assert_eq!(r(&c.path, "node_modules/x/i.js"), "1\n");
        assert_eq!(r(&c.path, ".lenzo/projekt.md"), "# Alt\n");
        assert_eq!(r(&c.path, ".lenzo/businessplan.md"), "# Plan\n");
        assert!(!c.path.join(".env").exists() && !c.path.join(".lenzo/protokoll.jsonl").exists());
        assert_eq!(state(&c.project), before);
        assert!(c.changes().unwrap().is_none());
    }

    #[test]
    fn takes_new_changed_deleted_and_binary_files() {
        let (_d, c) = setup("take");
        ready(&c);
        w(&c.path, "a.txt", &r(&c.path, "a.txt").replace("eins", "EINS"));
        w(&c.path, "ö neu.txt", "von noah\n");
        fs::write(c.path.join("bild.bin"), [0u8, 1, 2, 255, 0]).unwrap();
        fs::remove_file(c.path.join("weg.txt")).unwrap();
        // Auch Commits des Agenten zählen
        git(&c.path, &["add", "a.txt"]).unwrap();
        git(&c.path, &["commit", "-q", "-m", "x"]).unwrap();
        // Im Projekt ändert sich inzwischen eine andere Stelle derselben Datei
        w(&c.project, "a.txt", &r(&c.project, "a.txt").replace("sieben", "SIEBEN"));
        let ch = c.changes().unwrap().unwrap();
        let mut names: Vec<_> = ch.files.iter().map(|f| (f.path.as_str(), f.status.as_str())).collect();
        names.sort_unstable();
        assert_eq!(names, [("a.txt", "geändert"), ("bild.bin", "neu"), ("weg.txt", "gelöscht"), ("ö neu.txt", "neu")]);
        assert_eq!(ch.files.iter().find(|f| f.path == "a.txt").map(|f| (f.added, f.removed)), Some((Some(1), Some(1))));
        let head = git(&c.project, &["rev-parse", "HEAD"]).unwrap();
        assert!(c.take("anderer").is_err());
        assert!(c.take(&ch.tree).unwrap().is_empty());
        assert_eq!(r(&c.project, "a.txt"), "EINS\nzwei\ndrei\nvier\nfünf\nsechs\nSIEBEN\nACHT\n");
        assert_eq!(r(&c.project, "ö neu.txt"), "von noah\n");
        assert_eq!(fs::read(c.project.join("bild.bin")).unwrap(), [0u8, 1, 2, 255, 0]);
        assert!(!c.project.join("weg.txt").exists());
        // Nichts committet oder vorgemerkt, der Rest des Projekts ist unberührt
        assert_eq!(git(&c.project, &["rev-parse", "HEAD"]).unwrap(), head);
        assert!(git(&c.project, &["diff", "--cached", "--name-only"]).unwrap().is_empty());
        assert_eq!((r(&c.project, ".env"), r(&c.project, "neu bei mir.txt")), ("GEHEIM=1\n".into(), "unversioniert\n".into()));
        // Der zweite Auftrag enthält nur seine eigenen Änderungen
        assert!(c.changes().unwrap().is_none());
        c.refresh().unwrap();
        w(&c.path, "zweites.txt", "2\n");
        assert_eq!(c.changes().unwrap().unwrap().files.len(), 1);
    }

    /// Wie auf vielen Windows-Rechnern: im Ordner CRLF, in git LF. Übernehmen darf die Zeilenenden nicht durcheinanderbringen.
    #[test]
    fn keeps_windows_line_endings() {
        let (_d, c) = setup("crlf");
        git(&c.project, &["config", "core.autocrlf", "true"]).unwrap();
        w(&c.project, "a.txt", "eins\r\nzwei\r\ndrei\r\nvier\r\n");
        ready(&c);
        assert_eq!(r(&c.path, "a.txt"), "eins\r\nzwei\r\ndrei\r\nvier\r\n");
        assert!(c.changes().unwrap().is_none());
        w(&c.path, "a.txt", "EINS\r\nzwei\r\ndrei\r\nvier\r\n");
        w(&c.project, "a.txt", "eins\r\nzwei\r\ndrei\r\nVIER\r\n");
        let ch = c.changes().unwrap().unwrap();
        assert_eq!(ch.files.iter().map(|f| (f.path.as_str(), f.added)).collect::<Vec<_>>(), [("a.txt", Some(1))]);
        assert!(c.take(&ch.tree).unwrap().is_empty());
        assert_eq!(r(&c.project, "a.txt"), "EINS\r\nzwei\r\ndrei\r\nVIER\r\n");
    }

    #[test]
    fn conflict_leaves_project_alone_and_agent_can_catch_up() {
        let (_d, c) = setup("conflict");
        ready(&c);
        w(&c.path, "a.txt", &r(&c.path, "a.txt").replace("drei", "von noah"));
        w(&c.path, "extra.txt", "bleibt\n");
        w(&c.project, "a.txt", &r(&c.project, "a.txt").replace("drei", "von mir"));
        let before = state(&c.project);
        let tree = c.changes().unwrap().unwrap().tree;
        assert_eq!(c.take(&tree).unwrap(), ["a.txt"]);
        assert_eq!(state(&c.project), before);
        assert_eq!(c.catch_up().unwrap(), ["a.txt"]);
        assert_eq!(state(&c.project), before);
        let text = r(&c.path, "a.txt");
        assert!(text.contains("<<<<<<<") && text.contains("von mir") && text.contains("von noah"));
        assert_eq!(r(&c.path, "extra.txt"), "bleibt\n");
        w(&c.path, "a.txt", &r(&c.project, "a.txt").replace("von mir", "von beiden"));
        let tree = c.changes().unwrap().unwrap().tree;
        assert!(c.take(&tree).unwrap().is_empty());
        assert!(r(&c.project, "a.txt").contains("von beiden") && r(&c.project, "extra.txt") == "bleibt\n");
    }

    #[test]
    fn refresh_keeps_open_work_and_discard_keeps_a_backup() {
        let (_d, c) = setup("discard");
        ready(&c);
        w(&c.path, "idee.txt", "wertvoll\n");
        w(&c.project, "später.txt", "x\n");
        c.refresh().unwrap();
        assert_eq!(r(&c.path, "idee.txt"), "wertvoll\n");
        assert!(!c.path.join("später.txt").exists());
        assert!(!c.release().unwrap());
        c.discard().unwrap();
        assert!(!c.path.join("idee.txt").exists() && c.path.join("später.txt").exists());
        let saved = git(&c.project, &["for-each-ref", "--format=%(refname)", "refs/lenzo/noah/gesichert/"]).unwrap();
        assert_eq!(git(&c.project, &["show", &format!("{saved}:idee.txt")]).unwrap(), "wertvoll");
        // Ohne offene Arbeit verschwindet die Kopie, die echten node_modules bleiben
        assert!(c.release().unwrap() && !c.path.exists());
        assert_eq!(r(&c.project, "node_modules/x/i.js"), "1\n");
        ready(&c);
        assert!(c.path.join("später.txt").exists());
    }

    #[test]
    fn business_plan_changed_by_lenzo_during_the_turn_stays() {
        let (_d, c) = setup("plan");
        ready(&c);
        w(&c.project, ".lenzo/businessplan.md", "# Neu\n");
        c.changes().unwrap();
        assert_eq!(r(&c.project, ".lenzo/businessplan.md"), "# Neu\n");
        c.refresh().unwrap();
        assert_eq!(r(&c.path, ".lenzo/businessplan.md"), "# Neu\n");
    }

    #[test]
    fn overview_goes_back_to_the_project_but_never_over_newer_text() {
        let (_d, c) = setup("docs");
        ready(&c);
        w(&c.path, ".lenzo/projekt.md", "# Neu\n");
        assert!(c.changes().unwrap().is_none());
        assert_eq!(r(&c.project, ".lenzo/projekt.md"), "# Neu\n");
        w(&c.path, ".lenzo/projekt.md", "# Agent\n");
        w(&c.project, ".lenzo/projekt.md", "# Ich\n");
        c.changes().unwrap();
        assert_eq!(r(&c.project, ".lenzo/projekt.md"), "# Ich\n");
    }

    #[test]
    fn says_why_there_is_no_copy_and_never_deletes_unknown_folders() {
        let (d, c) = setup("why");
        let plain = d.0.join("ohne");
        fs::create_dir_all(&plain).unwrap();
        assert!(available(&plain).unwrap_err().contains("kein Git"));
        git(&plain, &["init", "-q"]).unwrap();
        assert!(available(&plain).unwrap_err().contains("Commit"));
        fs::create_dir_all(c.project.join("unter")).unwrap();
        assert!(available(&c.project.join("unter")).unwrap_err().contains("Teil"));
        fs::create_dir_all(&c.path).unwrap();
        w(&c.path, "fremd.txt", "behalten\n");
        ready(&c);
        let aside = fs::read_dir(c.path.parent().unwrap()).unwrap().flatten().find(|e| e.file_name().to_string_lossy().contains("alt-")).unwrap();
        assert_eq!(r(&aside.path(), "fremd.txt"), "behalten\n");
        for bad in ["", "-x", "../a", "a/b"] { assert!(valid(bad).is_err()); }
    }

    #[test]
    fn undo_takes_back_only_the_agents_part_and_reopens_it() {
        let (_d, c) = setup("zurueck");
        ready(&c);
        assert!(c.taken().is_none());
        let a = r(&c.project, "a.txt");
        let (index, head) = (git(&c.project, &["diff", "--cached"]).unwrap(), git(&c.project, &["rev-parse", "HEAD"]).unwrap());
        w(&c.path, "a.txt", &a.replace("eins", "EINS"));
        w(&c.path, "vom agenten.txt", "neu\n");
        fs::remove_file(c.path.join("weg.txt")).unwrap();
        fs::write(c.path.join("bild.bin"), [0u8, 159, 146, 150]).unwrap();
        let first = c.changes().unwrap().unwrap().tree;
        assert!(c.take(&first).unwrap().is_empty());
        let id = c.taken().unwrap();
        // Seither: ich ändere eine andere Stelle derselben Datei und lege eine Datei an, der Agent arbeitet weiter
        w(&c.project, "a.txt", &r(&c.project, "a.txt").replace("ACHT", "acht von mir"));
        w(&c.project, "meins.txt", "bleibt\n");
        w(&c.path, "spaeter.txt", "weiter\n");
        let u = c.undo(&id).unwrap();
        assert!(u.conflicts.is_empty() && u.open);
        assert_eq!(r(&c.project, "a.txt"), a.replace("ACHT", "acht von mir"));
        assert_eq!((r(&c.project, "weg.txt"), r(&c.project, "meins.txt")), ("alt\n".into(), "bleibt\n".into()));
        assert!(!c.project.join("vom agenten.txt").exists() && !c.project.join("bild.bin").exists() && !c.project.join("spaeter.txt").exists());
        assert_eq!((git(&c.project, &["diff", "--cached"]).unwrap(), git(&c.project, &["rev-parse", "HEAD"]).unwrap()), (index, head));
        // Alles vom Agenten liegt wieder offen da, meine Änderungen gehören nicht dazu
        let again = c.changes().unwrap().unwrap();
        let mut names: Vec<_> = again.files.iter().map(|f| f.path.as_str()).collect();
        names.sort();
        assert_eq!(names, ["a.txt", "bild.bin", "spaeter.txt", "vom agenten.txt", "weg.txt"]);
        assert!(c.undo(&id).is_err());
        assert!(c.take(&again.tree).unwrap().is_empty());
        assert_eq!(r(&c.project, "a.txt"), a.replace("ACHT", "acht von mir").replace("eins", "EINS"));
    }

    #[test]
    fn undo_leaves_everything_alone_when_the_same_place_changed() {
        let (_d, c) = setup("zurueck-konflikt");
        ready(&c);
        w(&c.path, "a.txt", &r(&c.path, "a.txt").replace("eins", "EINS"));
        w(&c.path, "n.txt", "neu\n");
        let t = c.changes().unwrap().unwrap().tree;
        c.take(&t).unwrap();
        let id = c.taken().unwrap();
        w(&c.project, "a.txt", &r(&c.project, "a.txt").replace("EINS", "ganz anders"));
        let before = (state(&c.project), r(&c.project, "a.txt"));
        let u = c.undo(&id).unwrap();
        assert_eq!((u.conflicts, u.open), (vec!["a.txt".to_string()], false));
        assert_eq!((state(&c.project), r(&c.project, "a.txt")), before);
        assert!(c.project.join("n.txt").exists() && c.changes().unwrap().is_none());
        // Stelle wieder hergestellt, committet und Kopie aufgeräumt: dann geht es
        w(&c.project, "a.txt", &r(&c.project, "a.txt").replace("ganz anders", "EINS"));
        git(&c.project, &["add", "-A"]).unwrap();
        git(&c.project, &["commit", "-q", "-m", "Übernommen"]).unwrap();
        assert!(c.release().unwrap());
        assert!(c.undo(&id).unwrap().open);
        assert!(!c.project.join("n.txt").exists() && r(&c.project, "a.txt").starts_with("eins"));
        assert_eq!(c.changes().unwrap().unwrap().files.len(), 2);
    }

    #[test]
    fn sees_a_change_of_same_length_made_right_after_git_add() {
        let (_d, c) = setup("gleichzeitig");
        // Nur Zeit und Grösse zählen, wie bei Dateisystemen mit grober Uhr
        git(&c.project, &["config", "core.trustctime", "false"]).unwrap();
        git(&c.project, &["config", "core.checkStat", "minimal"]).unwrap();
        let at = SystemTime::now() - std::time::Duration::from_secs(60);
        let stamp = |f: &Path| fs::File::options().write(true).open(f).unwrap().set_modified(at).unwrap();
        w(&c.project, "a.txt", "vorher\n");
        stamp(&c.project.join("a.txt"));
        git(&c.project, &["add", "a.txt"]).unwrap();
        w(&c.project, "a.txt", "danach\n");
        stamp(&c.project.join("a.txt"));
        stamp(&c.project.join(".git/index"));
        let tree = snapshot(&c.project).unwrap();
        assert_eq!(git(&c.project, &["show", &format!("{tree}:a.txt")]).unwrap(), "danach");
    }

    #[test]
    fn checks_exactly_the_seen_state_and_leaves_no_trace() {
        let (_d, c) = setup("pruefung");
        ready(&c);
        w(&c.path, "a.txt", "vom agenten\n");
        w(&c.path, "package.json", "{\"scripts\":{\"test\":\"x\"}}");
        let seen = c.changes().unwrap().unwrap().tree;
        let before = state(&c.project);
        // Der Agent arbeitet schon weiter: geprüft wird trotzdem der gesehene Stand
        w(&c.path, "a.txt", "schon weiter\n");
        let p = c.prepare_check(&seen).unwrap();
        assert_eq!(r(&p, "a.txt"), "vom agenten\n");
        assert_eq!(r(&p, "node_modules/x/i.js"), "1\n");
        // Was Tests schreiben oder kaputt machen, ist beim nächsten Mal weg und nie eine Änderung des Agenten
        w(&p, "coverage.txt", "muell\n");
        w(&p, "a.txt", "von tests\n");
        w(&c.path, "a.txt", "vom agenten\n");
        assert_eq!(c.changes().unwrap().unwrap().tree, seen);
        let p = c.prepare_check(&tree_of(&c.project, &c.base().unwrap()).unwrap()).unwrap();
        assert!(!p.join("coverage.txt").exists() && !p.join("package.json").exists());
        assert_eq!(r(&p, "a.txt"), r(&c.project, "a.txt"));
        assert_eq!(state(&c.project), before);
        let clues = c.clues(&seen).unwrap();
        assert_eq!((clues.len(), clues[0].name.as_str(), clues[0].text.as_deref()), (1, "package.json", Some("{\"scripts\":{\"test\":\"x\"}}")));
        // Übernehmen geht danach wie gewohnt, beim Aufräumen bleiben die echten Pakete liegen
        assert!(c.take(&seen).unwrap().is_empty());
        assert!(c.release().unwrap() && !p.exists());
        assert_eq!(r(&c.project, "node_modules/x/i.js"), "1\n");
    }

    #[test]
    fn preview_has_real_packages_and_names_missing_env_files() {
        let (_d, c) = setup("vorschau");
        fs::create_dir_all(c.project.join("node_modules/.vite")).unwrap();
        w(&c.project, "node_modules/.vite/alt", "1\n");
        ready(&c);
        w(&c.path, "a.txt", "vom agenten\n");
        let seen = c.changes().unwrap().unwrap().tree;
        let before = state(&c.project);
        let (p, missing) = c.prepare_preview(&seen).unwrap();
        assert_eq!(r(&p, "a.txt"), "vom agenten\n");
        assert_eq!(missing, [".env"]);
        assert!(!p.join(".env").exists() && !p.join("node_modules/.vite").exists());
        assert!(!p.join("node_modules").symlink_metadata().unwrap().is_symlink());
        assert_eq!(r(&p, "node_modules/x/i.js"), "1\n");
        // Eine Prüfung nebenher lässt die Vorschau in Ruhe
        c.prepare_check(&tree_of(&c.project, &c.base().unwrap()).unwrap()).unwrap();
        assert_eq!(r(&p, "a.txt"), "vom agenten\n");
        // Eigener Zwischenspeicher bleibt, bis im Projekt etwas installiert wird
        w(&p, "node_modules/eigen", "1\n");
        c.prepare_preview(&seen).unwrap();
        assert!(p.join("node_modules/eigen").exists());
        std::thread::sleep(Duration::from_millis(20));
        fs::create_dir_all(c.project.join("node_modules/y")).unwrap();
        w(&c.project, "node_modules/y/i.js", "2\n");
        c.prepare_preview(&seen).unwrap();
        assert!(!p.join("node_modules/eigen").exists());
        assert_eq!(r(&p, "node_modules/y/i.js"), "2\n");
        assert_eq!((state(&c.project), c.changes().unwrap().unwrap().tree), (before, seen));
        c.discard().unwrap();
        assert!(c.release().unwrap() && !p.exists());
        assert_eq!(r(&c.project, "node_modules/x/i.js"), "1\n");
    }

    /// Ohne Adminrechte bleibt unter Windows nur die Junction: lesen geht, und beim Aufräumen bleibt das Ziel liegen
    #[cfg(windows)]
    #[test]
    fn junction_works_and_is_removed_without_its_target() {
        let (_d, c) = setup("junction");
        ready(&c);
        Copy::unlink_modules(&c.path, 0);
        assert!(!c.path.join("node_modules").exists());
        junction(&c.project.join("node_modules"), &c.path.join("node_modules")).unwrap();
        assert_eq!(r(&c.path, "node_modules/x/i.js"), "1\n");
        Copy::unlink_modules(&c.path, 0);
        assert!(!c.path.join("node_modules").exists());
        assert_eq!(r(&c.project, "node_modules/x/i.js"), "1\n");
    }

    #[test]
    fn unsaved_work_of_the_project() {
        let (_d, c) = setup("ungespeichert");
        let u = unsaved(&c.project).unwrap();
        let names: Vec<_> = u.files.iter().map(|f| (f.path.as_str(), f.status.as_str(), f.added)).collect();
        assert!(names.contains(&("a.txt", "geändert", Some(1))) && names.contains(&("neu bei mir.txt", "neu", Some(1))), "{names:?}");
        assert!(u.diff.contains("+ACHT") && u.diff.contains("+unversioniert") && !u.diff.contains("GEHEIM"));
        // Gleicher Stand, gleiche Kennung; eine Änderung, eine andere
        assert_eq!(unsaved(&c.project).unwrap().tree, u.tree);
        w(&c.project, "a.txt", "anders\n");
        assert_ne!(unsaved(&c.project).unwrap().tree, u.tree);
        // Noch nie gespeichert: alles ist neu
        let fresh = c.project.parent().unwrap().join("frisch");
        fs::create_dir_all(&fresh).unwrap();
        git(&fresh, &["init", "-q", "-b", "main"]).unwrap();
        w(&fresh, "x.txt", "eins\n");
        assert_eq!(unsaved(&fresh).unwrap().files.len(), 1);
    }
}
