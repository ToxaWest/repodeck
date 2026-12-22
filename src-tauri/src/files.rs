//! Looking around in a project: its files, one file, and a text search. Nothing is indexed.
//! Also creates, moves and removes files.
use crate::{
    git::{git, literal, pair, survives_editor, to_trash, worktree_file, FilePair, Res},
    run::{command, open_folder, show_in_folder},
};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashSet,
    fs,
    io::{BufRead, BufReader, Read},
    path::{Component, Path, PathBuf},
    process::Stdio,
    time::{Duration, Instant},
};

#[derive(Serialize)]
pub struct Listing {
    /// Everything Git knows and new files.
    files: Vec<String>,
    /// What .gitignore hides. A folder ends with a slash and is not looked into.
    ignored: Vec<String>,
}

pub fn list(repo: &Path) -> Res<Listing> {
    let hidden = git(repo, &["ls-files", "-z", "--others", "--ignored", "--exclude-standard", "--directory"])?;
    Ok(Listing { files: visible(repo)?, ignored: hidden.split('\0').filter(|p| !p.is_empty()).map(str::to_owned).collect() })
}

fn visible(repo: &Path) -> Res<Vec<String>> {
    let all = git(repo, &["ls-files", "-z", "--cached", "--others", "--exclude-standard"])?;
    let gone = git(repo, &["ls-files", "-z", "--deleted"])?;
    let gone: HashSet<&str> = gone.split('\0').collect();
    // A project inside this one, with its own Git, comes with a slash at the end.
    let mut v: Vec<String> = all.split('\0').filter(|p| !p.is_empty() && !p.ends_with('/') && !gone.contains(p)).map(str::to_owned).collect();
    v.sort_unstable();
    v.dedup();
    Ok(v)
}

/// A path in the project, as the interface names it. The project itself is not one.
fn within(repo: &Path, path: &str) -> Res<PathBuf> {
    let good = Path::new(path).components().all(|c| matches!(c, Component::Normal(n) if n != ".git"));
    if !good || path.is_empty() || path.ends_with('/') || path.contains('\0') {
        return Err("@file_name".into());
    }
    Ok(repo.join(path))
}

/// The contents of an ignored folder, which `list` does not look into.
pub fn list_dir(repo: &Path, path: &str) -> Res<Vec<String>> {
    let entries = fs::read_dir(within(repo, path)?).map_err(|e| e.to_string())?;
    Ok(entries.flatten().map(|e| {
        let slash = if e.file_type().is_ok_and(|t| t.is_dir()) { "/" } else { "" };
        format!("{path}/{}{slash}", e.file_name().to_string_lossy())
    }).collect())
}

fn make_room(full: &Path) -> Res<()> {
    fs::create_dir_all(full.parent().ok_or("@file_name")?).map_err(|e| e.to_string())
}

/// Creates an empty file and the folders it needs.
pub fn create(repo: &Path, path: &str) -> Res<()> {
    let full = within(repo, path)?;
    if fs::symlink_metadata(&full).is_ok() {
        return Err(format!("@exists:{path}"));
    }
    make_room(&full)?;
    fs::File::create_new(full).map(|_| ()).map_err(|e| e.to_string())
}

/// Renames a file or a folder. Git is told about it, so that it shows as a rename.
pub fn rename(repo: &Path, from: &str, to: &str) -> Res<()> {
    let (old, new) = (within(repo, from)?, within(repo, to)?);
    // Where case does not matter, Readme and README are the same file.
    let same = from.to_lowercase() == to.to_lowercase() && fs::canonicalize(&old).ok() == fs::canonicalize(&new).ok();
    if fs::symlink_metadata(&new).is_ok() && !same {
        return Err(format!("@exists:{to}"));
    }
    if new.starts_with(&old) {
        return Err("@file_name".into());
    }
    make_room(&new)?;
    if git(repo, &["ls-files", "-z", "--", &literal(from)])?.is_empty() {
        return fs::rename(old, new).map_err(|e| e.to_string());
    }
    git(repo, &["mv", "--", from, to]).map(|_| ())
}

pub fn trash(repo: &Path, path: &str) -> Res<()> {
    let full = within(repo, path)?;
    fs::symlink_metadata(&full).map_err(|_| "@gone")?;
    to_trash(&[full])
}

/// Shows a file in the file manager, or the closest folder that is still there.
pub fn reveal(repo: &Path, path: &str) -> Res<()> {
    let full = within(repo, path)?;
    if fs::symlink_metadata(&full).is_ok() && show_in_folder(&full) {
        return Ok(());
    }
    open_folder(full.ancestors().skip(1).find(|p| p.is_dir()).unwrap_or(repo))
}

pub fn read(repo: &Path, path: &str) -> Res<FilePair> {
    let meta = fs::symlink_metadata(repo.join(path)).map_err(|_| "@gone")?;
    let file = worktree_file(repo, path);
    let clean = file.as_ref().is_ok_and(|b| survives_editor(b));
    let mut p = pair(Ok(vec![]), file);
    p.editable = p.note.is_none() && meta.is_file() && clean;
    if p.note.is_some() {
        let time = meta.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok());
        p.stamp = time.map_or(0, |d| d.as_millis() as u64);
    }
    Ok(p)
}

#[derive(Deserialize, Clone, Copy, Default)]
pub struct How {
    case: bool,
    word: bool,
    regex: bool,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Match {
    pub path: String,
    pub line: u32,
    /// Counted from 1 in UTF-16 units, as the editor does.
    pub column: u32,
    /// The part of the line around the match, and where in it the match begins.
    pub text: String,
    pub at: u32,
}

#[derive(Serialize, Default)]
pub struct Matches {
    pub list: Vec<Match>,
    /// There are more than are shown.
    pub more: bool,
}

const MAX_MATCHES: usize = 1000;
const MAX_TIME: Duration = Duration::from_secs(20);

pub fn search(repo: &Path, query: &str, how: How) -> Res<Matches> {
    search_up_to(repo, query, how, MAX_MATCHES)
}

fn search_up_to(repo: &Path, query: &str, how: How, max: usize) -> Res<Matches> {
    if query.is_empty() {
        return Ok(Matches::default());
    }
    let mut c = command("git");
    c.arg("-C").arg(repo).args(["grep", "-n", "-z", "--column", "-I", "--untracked", "--no-color", "--full-name"]);
    c.arg(if how.regex { "-E" } else { "-F" });
    if !how.case {
        c.arg("-i");
    }
    if how.word {
        c.arg("-w");
    }
    c.args(["-e", query]).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    let mut child = c.spawn().map_err(|e| e.to_string())?;
    let mut out = BufReader::new(child.stdout.take().ok_or("@git")?);
    let started = Instant::now();
    let mut m = Matches::default();
    // Read as it comes: a short word in a large project gives far more than anyone will look at.
    loop {
        let mut field = |end: u8| -> Option<Vec<u8>> {
            let mut b = vec![];
            out.read_until(end, &mut b).ok()?;
            (b.last() == Some(&end)).then(|| {
                b.pop();
                b
            })
        };
        let (Some(path), Some(line), Some(col), Some(text)) = (field(0), field(0), field(0), field(b'\n')) else { break };
        if m.list.len() == max || started.elapsed() > MAX_TIME {
            m.more = true;
            break;
        }
        let number = |b: &[u8]| std::str::from_utf8(b).ok().and_then(|s| s.parse::<usize>().ok()).unwrap_or(1);
        m.list.push(cut(String::from_utf8_lossy(&path).into_owned(), number(&line) as u32, number(&col) - 1, &text));
    }
    if m.more {
        let _ = child.kill();
        let _ = child.wait();
        return Ok(m);
    }
    let mut err = String::new();
    let _ = child.stderr.take().map(|mut e| e.read_to_string(&mut err));
    // 1 means that nothing was found.
    match child.wait().map_err(|e| e.to_string())?.code() {
        Some(0 | 1) => Ok(m),
        _ => Err(err.trim().to_owned()),
    }
}

/// Lines of minified files are huge, so only the surroundings of the match are kept.
fn cut(path: String, line: u32, col: usize, text: &[u8]) -> Match {
    let col = col.min(text.len());
    let before = String::from_utf8_lossy(&text[..col]);
    let after = String::from_utf8_lossy(&text[col..]);
    let skip = before.chars().count().saturating_sub(60);
    let head: String = before.chars().skip(skip).collect();
    let head = head.trim_start();
    let tail: String = after.chars().take(200).collect();
    Match {
        path,
        line,
        column: before.encode_utf16().count() as u32 + 1,
        at: head.encode_utf16().count() as u32,
        text: format!("{head}{}", tail.trim_end()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lists_reads_and_searches() {
        let d = tempfile::tempdir().unwrap();
        let r = d.path();
        let w = |p: &str, t: &str| {
            fs::create_dir_all(r.join(p).parent().unwrap()).unwrap();
            fs::write(r.join(p), t).unwrap();
        };
        git(r, &["init", "-q"]).unwrap();
        w("src/Кошик 1.ts", "a\n  // ї Total(x)\ntotal\n");
        w("gone.ts", "total");
        w(".gitignore", "node_modules\n");
        git(r, &["add", "-A"]).unwrap();
        fs::remove_file(r.join("gone.ts")).unwrap();
        w("node_modules/a.js", "total");
        w("new.ts", "subtotal");
        w("bin", "total\0");
        fs::create_dir(r.join("nested")).unwrap();
        git(&r.join("nested"), &["init", "-q"]).unwrap();

        assert_eq!(visible(r).unwrap(), [".gitignore", "bin", "new.ts", "src/Кошик 1.ts"]);
        assert_eq!(read(r, "new.ts").unwrap().modified, "subtotal");
        assert_eq!(read(r, "bin").unwrap().note.as_deref(), Some("@binary"));
        assert_eq!(read(r, "gone.ts").unwrap_err(), "@gone");

        let find = |q: &str, how: How| search(r, q, how).unwrap().list.into_iter().map(|m| (m.path, m.line, m.column)).collect::<Vec<_>>();
        let (cart, new) = ("src/Кошик 1.ts".to_string(), "new.ts".to_string());
        assert_eq!(find("total", How::default()), [(new, 1, 4), (cart.clone(), 2, 8), (cart.clone(), 3, 1)]);
        assert_eq!(find("total", How { case: true, word: true, regex: false }), [(cart.clone(), 3, 1)]);
        assert_eq!(find("total(", How::default()), [(cart.clone(), 2, 8)]);
        assert_eq!(find("^t.*l$", How { regex: true, ..Default::default() }), [(cart, 3, 1)]);
        assert!(find("--help", How::default()).is_empty());
        assert!(search(r, "(", How { regex: true, ..Default::default() }).is_err());
        let one = search_up_to(r, "total", How::default(), 1).unwrap();
        assert!(one.more && one.list.len() == 1);
        let m = cut("p".into(), 1, 100, format!("{}hit{}", "x".repeat(100), "y".repeat(900)).as_bytes());
        assert_eq!((m.at, m.text.len(), m.column), (60, 260, 101));
    }

    #[test]
    fn lists_ignored_files_without_entering_folders() {
        let d = tempfile::tempdir().unwrap();
        let r = d.path();
        git(r, &["init", "-q"]).unwrap();
        fs::create_dir_all(r.join("app/node_modules/deep")).unwrap();
        for (p, t) in [(".gitignore", "node_modules\n.env*\n"), (".env", "A=1\n"), ("app/.env.local", "B=2\r\n"), ("app/a.js", ""), ("app/node_modules/x.js", "")] {
            fs::write(r.join(p), t).unwrap();
        }
        let l = list(r).unwrap();
        assert_eq!(l.files, [".gitignore", "app/a.js"]);
        assert_eq!(l.ignored, [".env", "app/.env.local", "app/node_modules/"]);
        let mut inner = list_dir(r, "app/node_modules").unwrap();
        inner.sort();
        assert_eq!(inner, ["app/node_modules/deep/", "app/node_modules/x.js"]);
        assert!(read(r, ".env").unwrap().editable && read(r, "app/.env.local").unwrap().editable);
        fs::write(r.join(".env"), "a\r\nb\n").unwrap();
        assert!(!read(r, ".env").unwrap().editable);
    }

    #[test]
    fn creates_and_renames_without_overwriting() {
        let d = tempfile::tempdir().unwrap();
        let r = d.path();
        git(r, &["init", "-q"]).unwrap();
        create(r, "config/Мій [1].json").unwrap();
        assert_eq!(create(r, "config/Мій [1].json").unwrap_err(), "@exists:config/Мій [1].json");
        for bad in ["", "../x", "/tmp/x", ".git/x", "a/", "a/../../x"] {
            assert_eq!(create(r, bad).unwrap_err(), "@file_name", "{bad}");
            assert_eq!(trash(r, bad).unwrap_err(), "@file_name", "{bad}");
        }
        fs::write(r.join("config/Мій [1].json"), "{}\n").unwrap();
        fs::write(r.join("keep"), "keep").unwrap();

        // A new file is only moved, a known one is moved in Git too.
        rename(r, "config/Мій [1].json", "conf/a [1].json").unwrap();
        git(r, &["add", "-A"]).unwrap();
        git(r, &["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "x"]).unwrap();
        assert_eq!(rename(r, "conf/a [1].json", "keep").unwrap_err(), "@exists:keep");
        assert_eq!(fs::read_to_string(r.join("keep")).unwrap(), "keep");
        assert_eq!(rename(r, "conf", "conf/inner").unwrap_err(), "@file_name");
        fs::write(r.join("conf/new"), "").unwrap();
        rename(r, "conf", "settings/app").unwrap();
        assert!(r.join("settings/app/new").exists() && !r.join("conf").exists());
        let s = crate::git::status(r).unwrap();
        assert!(s.changes.iter().any(|c| c.path == "settings/app/a [1].json" && c.orig.as_deref() == Some("conf/a [1].json")));
        rename(r, "keep", "Keep").unwrap();
        assert!(r.join("Keep").exists());
    }
}
