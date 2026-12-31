// Auf einem anderen Computer weiterarbeiten (handover.ts): packt den Stand eines Projekts in eine Datei und packt ihn drüben aus.
//
// - Hier ändert sich nichts: weder Index noch Branch noch Dateien. Der Stand entsteht wie bei den Arbeitskopien über einen eigenen Index.
// - Drüben entsteht immer ein neuer Ordner neben dem Projekt, mit einem neuen Branch. Bestehendes wird nie überschrieben.
// - .env und Schlüssel ziehen nicht mit. Stecken sie in noch nicht geteilten Commits, zieht gar nichts um.
// - Git prüft beim Auspacken jede Datei an ihrer Kennung. Ein verändertes oder halbes Paket fällt darum auf.
use crate::{copies::{available, base_of, commit, git, merge_trees, project_commit, run, snapshot}, files::Root};
use serde::Serialize;
use std::{
    fs,
    io::{Read, Seek, SeekFrom, Write},
    path::{Path, PathBuf},
    sync::atomic::{AtomicU32, Ordering},
};
use tauri::{AppHandle, Manager, State};

const MAX: u64 = 40 * 1024 * 1024;
/// Ein Stück passt verschlüsselt in ein Fach des Vermittlers
const PIECE: u64 = 120 * 1024;
static TEMP: AtomicU32 = AtomicU32::new(0);

/// Dateien, die Zugangsdaten enthalten: gleiche Liste wie `secretName` in phoneViews.ts
fn secret(path: &str) -> bool {
    let n = path.rsplit('/').next().unwrap_or(path).to_ascii_lowercase();
    let (stem, ext) = n.rsplit_once('.').unwrap_or((&n, ""));
    n == ".env" || n.starts_with(".env.") || ["pem", "key", "p12", "pfx", "jks", "keystore", "kdbx"].contains(&ext)
        || ["id_rsa", "id_dsa", "id_ecdsa", "id_ed25519"].iter().any(|k| n.starts_with(k))
        || (["credentials", "secret", "secrets"].contains(&stem) && ["json", "yml", "yaml", "toml"].contains(&ext))
}
/// Vorlagen ohne Werte dürfen mit
fn hidden(path: &str) -> bool { secret(path) && ![".env.example", ".env.sample", ".env.template"].iter().any(|k| path.ends_with(k)) }

fn names(dir: &Path, args: &[&str]) -> Result<Vec<String>, String> {
    Ok(run(dir, args, None, None)?.split(|b| *b == 0).filter(|n| !n.is_empty()).map(|n| String::from_utf8_lossy(n).trim_start_matches('\n').to_string()).filter(|n| !n.is_empty()).collect())
}
fn hash(s: &str) -> Result<&str, String> { if (40..=64).contains(&s.len()) && s.chars().all(|c| c.is_ascii_hexdigit()) { Ok(s) } else { Err("Ungültiger Stand.".into()) } }

#[derive(Serialize)]
pub struct Points { name: String, branch: String, commits: Vec<String> }
/// Woran der andere Computer das Projekt erkennt: die letzten Commits, dazu die allerersten
fn points(project: &Path) -> Result<Points, String> {
    available(project)?;
    let mut commits: Vec<String> = git(project, &["rev-list", "--max-count=300", "HEAD"])?.lines().map(String::from).collect();
    for r in git(project, &["rev-list", "--max-parents=0", "HEAD"])?.lines().take(5) { if !commits.iter().any(|c| c == r) { commits.push(r.into()); } }
    Ok(Points { name: project.file_name().unwrap_or_default().to_string_lossy().into_owned(), branch: git(project, &["symbolic-ref", "-q", "--short", "HEAD"]).unwrap_or_default(), commits })
}

/// Der neuste Commit, den dieses Projekt auch hat
fn base_in(project: &Path, commits: &[String]) -> Option<String> {
    available(project).ok()?;
    commits.iter().take(400).find(|c| hash(c).is_ok() && git(project, &["cat-file", "-e", &format!("{c}^{{commit}}")]).is_ok()).cloned()
}

/// Stand ohne Zugangsdaten: neue bleiben hier, bei schon geteilten gilt die geteilte Fassung
fn without_secrets(project: &Path, tree: &str) -> Result<(String, Vec<String>), String> {
    let changed: Vec<String> = names(project, &["diff-tree", "-r", "-z", "--no-renames", "--name-only", "HEAD", tree])?.into_iter().filter(|p| hidden(p)).collect();
    if changed.is_empty() { return Ok((tree.into(), changed)); }
    let index = std::env::temp_dir().join(format!("lenzo-umzug-index-{}-{}", std::process::id(), TEMP.fetch_add(1, Ordering::Relaxed)));
    let clean = (|| {
        run(project, &["read-tree", tree], Some(&index), None)?;
        for p in &changed {
            let old = git(project, &["--literal-pathspecs", "ls-tree", "HEAD", "--", p])?;
            match old.split_whitespace().collect::<Vec<_>>()[..] {
                [mode, _, id, ..] => run(project, &["update-index", "--add", "--cacheinfo", &format!("{mode},{id},{p}")], Some(&index), None)?,
                _ => run(project, &["update-index", "--force-remove", "--", p], Some(&index), None)?,
            };
        }
        Ok::<_, String>(String::from_utf8_lossy(&run(project, &["write-tree"], Some(&index), None)?).trim().to_string())
    })();
    let _ = fs::remove_file(&index);
    Ok((clean?, changed))
}

#[derive(Serialize)]
pub struct Pack { size: u64, pieces: u64, head: String, work: String, /** Bleibt hier */ left: Vec<String> }
/// Was drüben offen daliegen soll. Arbeitet der Agent in einer eigenen Kopie, kommt dazu, was seither im Projekt selbst entstand:
/// Sonst sähe drüben alles Neuere aus, als hätte er es gelöscht.
fn state_of(project: &Path, place: &Path) -> Result<String, String> {
    let there = snapshot(place)?;
    if project == place { return Ok(there); }
    let base = base_of(project, &place.file_name().unwrap_or_default().to_string_lossy())?;
    let theirs = commit(project, &there, &base, "Lenzo: Umzug")?;
    merge_trees(project, &base, &project_commit(project)?, &theirs)?
        .map_err(|p| format!("Im Projekt hat sich inzwischen etwas geändert, das nicht zu den Änderungen hier passt ({}). Übernimm oder verwirf sie zuerst, dann geht der Umzug.", p.join(", ")))
}

fn pack(project: &Path, place: &Path, base: &str, id: &str, file: &Path) -> Result<Pack, String> {
    let head = git(project, &["rev-parse", "HEAD"])?;
    let shared: Vec<String> = names(project, &["log", "-m", "--format=", "--name-only", "-z", "--no-renames", "--diff-filter=AM", &format!("{}..{head}", hash(base)?)])?.into_iter().filter(|p| hidden(p)).collect();
    if let Some(p) = shared.first() { return Err(format!("In deinen Commits steckt eine Datei mit Zugangsdaten ({p}). Darum zieht nichts um.")); }
    let (tree, left) = without_secrets(project, &state_of(project, place)?)?;
    let work = commit(project, &tree, &head, "Lenzo: Umzug")?;
    let name = format!("refs/lenzo/umzug/{id}");
    git(project, &["update-ref", &name, &work])?;
    let made = run(project, &["bundle", "create", "-q", &file.to_string_lossy(), &name, &format!("^{base}")], None, None);
    let _ = git(project, &["update-ref", "-d", &name]);
    made?;
    let size = fs::metadata(file).map_err(|e| e.to_string())?.len();
    if size > MAX { let _ = fs::remove_file(file); return Err("Das ist zu gross zum Umziehen (über 40 MB). Schieb die Commits zuerst zu GitHub und hol sie drüben.".into()); }
    Ok(Pack { size, pieces: size.div_ceil(PIECE), head, work, left })
}

#[derive(Serialize)]
pub struct Placed { path: String, branch: String }
fn unpack(project: &Path, file: &Path, id: &str, head: &str, work: &str, branch: &str, from: &str) -> Result<Placed, String> {
    available(project)?;
    let (head, work) = (hash(head)?, hash(work)?);
    let name = format!("refs/lenzo/umzug/{id}");
    // Auch der Inhalt wird geprüft: kein Name darf aus dem Ordner hinaus oder in .git hinein zeigen
    run(project, &["-c", "fetch.fsckObjects=true", "-c", "protocol.file.allow=always", "fetch", "-q", "--no-tags", "--no-write-fetch-head", &file.to_string_lossy(), &format!("{name}:{name}")], None, None)
        .map_err(|_| "Das Paket ist unvollständig oder beschädigt angekommen. Versuch es nochmals.".to_string())?;
    let done = (|| {
        if git(project, &["rev-parse", &name])? != work || git(project, &["rev-parse", &format!("{name}^")])? != head { return Err("Das Paket passt nicht zur Ankündigung. Versuch es nochmals.".to_string()); }
        let plain = |s: &str| s.chars().map(|c| if c.is_alphanumeric() { c } else { '-' }).collect::<String>().split('-').filter(|p| !p.is_empty()).collect::<Vec<_>>().join("-").chars().take(40).collect::<String>();
        let free = |b: &str| git(project, &["show-ref", "--verify", "-q", &format!("refs/heads/{b}")]).is_err();
        let known = !branch.is_empty() && branch.len() < 200 && !branch.starts_with('-') && git(project, &["check-ref-format", "--branch", branch]).is_ok();
        let stem = format!("lenzo/{}", Some(plain(branch)).filter(|p| !p.is_empty()).unwrap_or_else(|| "umzug".into()));
        let branch = if known && free(branch) { branch.to_string() } else { (1..1000).map(|n| if n == 1 { stem.clone() } else { format!("{stem}-{n}") }).find(|b| free(b)).ok_or("Kein freier Name.")? };
        let parent = project.parent().ok_or("Neben dem Projekt ist kein Platz.")?;
        let folder = format!("{}-{}", project.file_name().unwrap_or_default().to_string_lossy(), Some(plain(from)).filter(|p| !p.is_empty()).unwrap_or_else(|| "umzug".into()));
        let path = (1..1000).map(|n| parent.join(if n == 1 { folder.clone() } else { format!("{folder}-{n}") })).find(|p| !p.exists()).ok_or("Kein freier Name.")?;
        // Git unter Windows versteht die Schreibweise \\?\C:\… von canonicalize nicht überall
        let at = path.to_string_lossy().trim_start_matches(r"\\?\").to_string();
        git(project, &["worktree", "add", "-q", "-b", &branch, &at, head])?;
        // Die offenen Änderungen liegen danach wieder offen da, wie auf dem ersten Computer
        if let Err(e) = git(&path, &["read-tree", "-m", "-u", "HEAD", work]).and_then(|_| git(&path, &["reset", "-q", "--mixed", "HEAD"])) {
            let _ = git(project, &["worktree", "remove", "--force", &at]);
            let _ = git(project, &["branch", "-D", &branch]);
            return Err(e);
        }
        Ok(Placed { path: path.canonicalize().map_err(|e| e.to_string())?.to_string_lossy().into_owned(), branch })
    })();
    let _ = git(project, &["update-ref", "-d", &name]);
    done
}

fn file(app: &AppHandle, id: &str, kind: &str) -> Result<PathBuf, String> {
    if id.len() < 8 || id.len() > 64 || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') || id.starts_with('-') { return Err("Ungültiger Umzug.".into()); }
    let dir = app.path().app_cache_dir().map_err(|e| e.to_string())?.join("umzug");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    { use std::os::unix::fs::PermissionsExt; let _ = fs::set_permissions(&dir, fs::Permissions::from_mode(0o700)); }
    Ok(dir.join(format!("{id}.{kind}")))
}
fn piece(file: &Path, n: u64) -> Result<Vec<u8>, String> {
    let mut f = fs::File::open(file).map_err(|e| e.to_string())?;
    f.seek(SeekFrom::Start(n * PIECE)).map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    f.take(PIECE).read_to_end(&mut out).map_err(|e| e.to_string())?;
    Ok(out)
}
/// Stück an seinen Platz. Kommt es doppelt, ändert das nichts.
fn put(file: &Path, n: u64, data: &[u8]) -> Result<(), String> {
    if data.len() as u64 > PIECE || n * PIECE > MAX { return Err("Ungültiges Stück.".into()); }
    let mut f = fs::OpenOptions::new().create(true).write(true).truncate(false).open(file).map_err(|e| e.to_string())?;
    if f.metadata().map_err(|e| e.to_string())?.len() < n * PIECE { return Err("Ungültiges Stück.".into()); }
    f.seek(SeekFrom::Start(n * PIECE)).and_then(|_| f.write_all(data)).map_err(|e| e.to_string())
}

/// Name dieses Computers, damit man ihn auf dem anderen erkennt
#[tauri::command]
pub fn computer_name() -> String {
    std::env::var("COMPUTERNAME").ok().or_else(|| fs::read_to_string("/proc/sys/kernel/hostname").ok()).map(|n| n.trim().to_string()).unwrap_or_default()
}
#[tauri::command(async)]
pub fn handover_points(root: State<Root>, project: String) -> Result<Points, String> { points(&root.project(&project)?) }
#[tauri::command(async)]
pub fn handover_pack(app: AppHandle, root: State<Root>, project: String, place: String, base: String, id: String) -> Result<Pack, String> {
    pack(&root.project(&project)?, &root.project(&place)?, &base, &id, &file(&app, &id, "hin")?)
}
#[tauri::command(async)]
pub fn handover_piece(app: AppHandle, id: String, n: u64) -> Result<String, String> {
    Ok(crate::git::b64(&piece(&file(&app, &id, "hin")?, n)?))
}
#[derive(Serialize)]
pub struct Found { path: String, base: String }
/// In welchem der Projekte, die Lenzo hier kennt, ist einer dieser Commits? Der neuste gewinnt.
#[tauri::command(async)]
pub fn handover_find(paths: Vec<String>, commits: Vec<String>) -> Option<Found> {
    paths.iter().take(50).filter_map(|p| Some(Found { base: base_in(Path::new(p), &commits)?, path: p.clone() })).min_by_key(|f| commits.iter().position(|c| *c == f.base))
}
#[tauri::command(async)]
pub fn handover_put(app: AppHandle, id: String, n: u64, data: String) -> Result<(), String> {
    put(&file(&app, &id, "her")?, n, &crate::wiki::b64_decode(&data)?)
}
#[tauri::command(async)]
pub fn handover_unpack(app: AppHandle, project: String, id: String, head: String, work: String, branch: String, from: String) -> Result<Placed, String> {
    let f = file(&app, &id, "her")?;
    let project = Path::new(&project).canonicalize().map_err(|e| e.to_string())?;
    let r = unpack(&project, &f, &id, &head, &work, &branch, &from);
    let _ = fs::remove_file(f);
    r
}
#[tauri::command]
pub fn handover_drop(app: AppHandle, id: String) { for k in ["hin", "her"] { if let Ok(f) = file(&app, &id, k) { let _ = fs::remove_file(f); } } }

#[cfg(test)]
mod tests {
    use super::*;
    use crate::copies::base_ref;
    struct Dir(PathBuf);
    impl Drop for Dir { fn drop(&mut self) { let _ = fs::remove_dir_all(&self.0); } }
    fn w(d: &Path, f: &str, t: &str) { let p = d.join(f); fs::create_dir_all(p.parent().unwrap()).unwrap(); fs::write(p, t).unwrap(); }
    fn r(d: &Path, f: &str) -> String { fs::read_to_string(d.join(f)).unwrap() }
    fn save(d: &Path, m: &str) { git(d, &["add", "-A"]).unwrap(); git(d, &["commit", "-qm", m]).unwrap(); }
    fn state(p: &Path) -> Vec<String> { [&["status", "--porcelain=v1", "-uall"][..], &["rev-parse", "HEAD"], &["diff"], &["diff", "--cached"], &["for-each-ref"]].iter().map(|a| git(p, a).unwrap()).collect() }
    /// Laptop und PC mit demselben Projekt. Der Laptop ist einen Commit weiter.
    fn setup(name: &str) -> (Dir, PathBuf, PathBuf) {
        let d = std::env::temp_dir().join(format!("lenzo-umzug-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        let (a, b) = (d.join("laptop/Kurs"), d.join("pc/Kurs"));
        for x in [&a, &b] { fs::create_dir_all(x.parent().unwrap()).unwrap(); }
        git(&d, &["init", "-q", "-b", "main", &a.to_string_lossy()]).unwrap();
        w(&a, "a.txt", "eins\n"); w(&a, "weg.txt", "x\n"); w(&a, ".gitignore", "node_modules\n");
        save(&a, "start");
        git(&d, &["clone", "-q", &a.to_string_lossy(), &b.to_string_lossy()]).unwrap();
        w(&a, "b.txt", "zwei\n"); save(&a, "weiter");
        (Dir(d), a, b)
    }
    fn trip(a: &Path, place: &Path, b: &Path, id: &str) -> Result<(Placed, Pack), String> {
        let p = points(a)?;
        let base = base_in(b, &p.commits).ok_or("kein Projekt")?;
        let (f, g) = (a.parent().unwrap().join("hin"), b.parent().unwrap().join("her"));
        let k = pack(a, place, &base, id, &f)?;
        for n in 0..k.pieces { let d = piece(&f, n)?; put(&g, n, &d)?; put(&g, n, &d)?; }
        let out = unpack(b, &g, id, &k.head, &k.work, &p.branch, "Laptop von Mia")?;
        Ok((out, k))
    }

    #[test]
    fn moves_everything_and_touches_nothing() {
        let (_d, a, b) = setup("alles");
        w(&a, "a.txt", "geändert\n"); w(&a, "neu/ü.txt", "neu\n"); fs::remove_file(a.join("weg.txt")).unwrap(); fs::write(a.join("bild.bin"), [0u8, 255, 1]).unwrap();
        w(&a, "gestaged.txt", "s\n"); git(&a, &["add", "gestaged.txt"]).unwrap();
        w(&b, "eigenes.txt", "nur hier\n");
        let (before_a, before_b) = (state(&a), git(&b, &["status", "--porcelain", "-uall"]).unwrap());
        let (out, k) = trip(&a, &a, &b, "umzug-0001").unwrap();
        assert_eq!(state(&a), before_a);
        assert_eq!(git(&b, &["status", "--porcelain", "-uall"]).unwrap(), before_b);
        let c = PathBuf::from(&out.path);
        assert!(c.ends_with("Kurs-Laptop-von-Mia") && c != b && k.left.is_empty());
        // «main» gibt es dort schon: ein eigener Branch, auf demselben Commit
        assert_eq!(out.branch, "lenzo/main");
        assert_eq!(git(&c, &["rev-parse", "HEAD"]).unwrap(), git(&a, &["rev-parse", "HEAD"]).unwrap());
        assert_eq!((r(&c, "a.txt"), r(&c, "b.txt"), r(&c, "neu/ü.txt"), fs::read(c.join("bild.bin")).unwrap()), ("geändert\n".into(), "zwei\n".into(), "neu\n".into(), vec![0, 255, 1]));
        assert!(!c.join("weg.txt").exists());
        // Offen, nicht vorgemerkt
        assert!(git(&c, &["diff", "--cached", "--name-only"]).unwrap().is_empty());
        assert!(git(&b, &["for-each-ref", "refs/lenzo"]).unwrap().is_empty());
        // Nochmals: ein weiterer Ordner, nichts überschrieben
        fs::remove_file(b.parent().unwrap().join("her")).ok();
        let (again, _) = trip(&a, &a, &b, "umzug-0002").unwrap();
        assert!(again.path.ends_with("-2") && again.branch == "lenzo/main-2");
    }

    /// Mia arbeitet in ihrer Kopie, inzwischen kam im Projekt Neues dazu: beides muss ankommen
    #[test]
    fn work_in_the_project_is_not_undone() {
        let (_d, a, b) = setup("kopie");
        let mia = a.parent().unwrap().join("kopien/mia");
        let start = project_commit(&a).unwrap();
        git(&a, &["update-ref", &base_ref("mia"), &start]).unwrap();
        git(&a, &["worktree", "add", "-q", "--detach", &mia.to_string_lossy(), &start]).unwrap();
        w(&mia, "a.txt", "von Mia\n"); w(&mia, "mia.txt", "neu\n");
        w(&a, "c.txt", "von Ben\n"); save(&a, "ben"); w(&a, "offen.txt", "noch offen\n");
        let before = (state(&a), state(&mia));
        let c = PathBuf::from(trip(&a, &mia, &b, "umzug-0001").unwrap().0.path);
        assert_eq!((r(&c, "a.txt"), r(&c, "mia.txt"), r(&c, "c.txt"), r(&c, "offen.txt")), ("von Mia\n".into(), "neu\n".into(), "von Ben\n".into(), "noch offen\n".into()));
        assert_eq!(git(&c, &["status", "--porcelain", "-uall"]).unwrap().lines().map(|l| l.trim().rsplit(' ').next().unwrap().to_string()).collect::<Vec<_>>(), ["a.txt", "mia.txt", "offen.txt"]);
        assert_eq!((state(&a), state(&mia)), before);
        // Dieselbe Zeile an beiden Orten: gar nicht umziehen, mit Grund
        w(&a, "a.txt", "von Hand\n");
        assert!(trip(&a, &mia, &b, "umzug-0002").err().unwrap().contains("a.txt"));
        assert_eq!(fs::read_dir(b.parent().unwrap()).unwrap().filter(|x| x.as_ref().unwrap().path().is_dir()).count(), 2);
    }

    #[test]
    fn keeps_a_free_branch_name() {
        let (_d, a, b) = setup("branch");
        git(&a, &["checkout", "-qb", "feature/anmeldung"]).unwrap();
        assert_eq!(trip(&a, &a, &b, "umzug-0001").unwrap().0.branch, "feature/anmeldung");
    }

    #[test]
    fn secrets_stay() {
        let (_d, a, b) = setup("geheim");
        w(&a, ".env", "TOKEN=geheim1\n"); w(&a, "web/.env.local", "x\n"); w(&a, ".env.example", "TOKEN=\n"); w(&a, "k/server.pem", "x\n");
        let (out, k) = trip(&a, &a, &b, "umzug-0001").unwrap();
        let c = PathBuf::from(out.path);
        assert_eq!(k.left, [".env", "k/server.pem", "web/.env.local"]);
        assert!(c.join(".env.example").exists() && k.left.iter().all(|p| !c.join(p).exists()));
        // Auch im Paket selbst steht es nicht
        let packed = git(&b, &["cat-file", "--batch-all-objects", "--batch"]).unwrap();
        assert!(!packed.contains("geheim1"));
        // In einem Commit, den der andere nicht hat: gar nicht umziehen, auch wenn die Datei danach gelöscht wurde
        save(&a, "ups"); fs::remove_file(a.join(".env")).unwrap(); save(&a, "weg");
        assert!(trip(&a, &a, &b, "umzug-0002").err().unwrap().contains("Zugangsdaten"));
        for (p, want) in [("a/.ENV", true), ("id_rsa.pub", true), ("secrets.yaml", true), ("environment.ts", false), ("key.ts", false), ("x/.env.example", false)] { assert_eq!(hidden(p), want, "{p}"); }
    }

    #[test]
    fn a_shared_secret_keeps_its_shared_version() {
        let (_d, a, b) = setup("geteilt");
        w(&a, ".env", "ALT=1\n"); save(&a, "env"); git(&b, &["pull", "-q"]).unwrap();
        w(&a, ".env", "NEU=2\n");
        let (out, k) = trip(&a, &a, &b, "umzug-0001").unwrap();
        assert_eq!(r(Path::new(&out.path), ".env"), "ALT=1\n");
        assert_eq!(k.left, [".env"]);
    }

    #[test]
    fn a_broken_or_wrong_package_changes_nothing() {
        let (_d, a, b) = setup("kaputt");
        w(&a, "a.txt", "anders\n");
        let p = points(&a).unwrap();
        let f = a.parent().unwrap().join("hin");
        let k = pack(&a, &a, &base_in(&b, &p.commits).unwrap(), "umzug-0001", &f).unwrap();
        let before = (state(&b), fs::read_dir(b.parent().unwrap()).unwrap().count());
        let mut bytes = fs::read(&f).unwrap();
        let half = f.with_extension("halb"); fs::write(&half, &bytes[..bytes.len() / 2]).unwrap();
        assert!(unpack(&b, &half, "umzug-0001", &k.head, &k.work, "main", "x").is_err());
        let end = bytes.len() - 30; bytes[end] ^= 1; fs::write(&half, &bytes).unwrap();
        assert!(unpack(&b, &half, "umzug-0001", &k.head, &k.work, "main", "x").is_err());
        // Ganz, aber anders als angekündigt
        assert!(unpack(&b, &f, "umzug-0001", &k.head, &k.head, "main", "x").is_err());
        assert_eq!((state(&b), fs::read_dir(b.parent().unwrap()).unwrap().count()), before);
        assert!(put(&half, 999_999, b"x").is_err());
    }

    #[test]
    fn another_project_is_not_a_match() {
        let (_d, a, b) = setup("fremd");
        let other = b.parent().unwrap().join("Anderes");
        git(b.parent().unwrap(), &["init", "-q", &other.to_string_lossy()]).unwrap();
        w(&other, "a.txt", "anderes\n"); save(&other, "start anders");
        let c = points(&a).unwrap().commits;
        assert!(base_in(&other, &c).is_none() && base_in(Path::new("/gibt/es/nicht"), &c).is_none());
        let paths = vec![other.to_string_lossy().into_owned(), b.to_string_lossy().into_owned()];
        assert_eq!(handover_find(paths, c).unwrap().path, b.to_string_lossy());
    }
}
