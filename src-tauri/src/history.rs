//! Where the code of one file came from: its commits, and the last commit of every line.
use crate::{
    git::{blob, git, literal, pair, raw, valid_hash, worktree_file, FilePair, Kind, Res, LOCAL, MAX_DIFF},
    ops::inside,
};
use serde::Serialize;
use std::{collections::HashMap, fs, path::Path};

#[derive(Serialize, Debug)]
pub struct Version {
    pub hash: String,
    pub author: String,
    pub email: String,
    pub time: i64,
    pub subject: String,
    /// The name the file had in this commit.
    pub path: String,
    pub orig: Option<String>,
    pub kind: Kind,
}

/// Commits that changed the file, newest first, following renames.
pub fn versions(repo: &Path, path: &str, rev: Option<&str>) -> Res<Vec<Version>> {
    let rev = checked_rev(rev)?.unwrap_or("HEAD");
    let format = "--format=%x1e%H%x1f%an%x1f%ae%x1f%at%x1f%s%x1f";
    let text = git(repo, &["log", "--follow", "-M", "-n1000", "--name-status", "-z", format, rev, "--", &literal(path)])?;
    Ok(text
        .split('\x1e')
        .filter_map(|r| {
            let f: Vec<&str> = r.splitn(6, '\x1f').collect();
            let [hash, author, email, time, subject, rest] = f[..] else { return None };
            let mut names = rest.split('\0').map(|s| s.trim_start_matches('\n')).filter(|s| !s.is_empty());
            let state = names.next()?;
            let first = names.next()?.to_owned();
            let (path, orig, kind) = match state.as_bytes()[0] {
                b'R' => (names.next()?.to_owned(), Some(first), Kind::Renamed),
                b'C' => (names.next()?.to_owned(), None, Kind::Added),
                b'A' => (first, None, Kind::Added),
                b'D' => (first, None, Kind::Deleted),
                _ => (first, None, Kind::Modified),
            };
            Some(Version {
                hash: hash.into(),
                author: author.into(),
                email: email.into(),
                time: time.parse().ok()?,
                subject: subject.into(),
                path,
                orig,
                kind,
            })
        })
        .collect())
}

fn checked_rev(rev: Option<&str>) -> Res<Option<&str>> {
    if let Some(r) = rev.filter(|r| *r != "HEAD") {
        valid_hash(r)?;
    }
    Ok(rev)
}

/// An old version against the file as it is now.
pub fn version_pair(repo: &Path, hash: &str, old: &str, path: &str) -> Res<FilePair> {
    valid_hash(hash)?;
    Ok(pair(blob(repo, hash, old), worktree_file(repo, path)))
}

/// Puts an old version into the working file. Nothing is staged or committed.
pub fn restore(repo: &Path, hash: &str, old: &str, path: &str) -> Res<()> {
    valid_hash(hash)?;
    let full = inside(repo, path)?;
    // With the filters a checkout applies: line ends, LFS.
    let o = raw(repo, &["cat-file", "--filters", &format!("{hash}:{old}")], None, LOCAL)?;
    if !o.ok {
        return Err(o.stderr);
    }
    if let Some(dir) = full.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    fs::write(full, o.stdout).map_err(|e| e.to_string())
}

#[derive(Serialize, Debug, Default, Clone)]
pub struct Origin {
    /// All zeros for lines that are not committed yet.
    pub hash: String,
    pub author: String,
    pub email: String,
    pub time: i64,
    pub subject: String,
    /// The file just before this commit, to look further back: commit and name.
    pub previous: Option<(String, String)>,
}

#[derive(Serialize, Debug, Default)]
pub struct Blame {
    pub commits: Vec<Origin>,
    /// For every line, an index into `commits`.
    pub lines: Vec<usize>,
    pub text: String,
}

/// `rev` is None for the working file. With `parent`, looks at the state before `rev`.
pub fn blame(repo: &Path, path: &str, rev: Option<&str>, parent: bool) -> Res<Blame> {
    let rev = checked_rev(rev)?.map(|r| if parent { format!("{r}^") } else { r.to_owned() });
    match &rev {
        Some(r) => {
            // Reports files that are too large.
            blob(repo, r, path)?;
        }
        None if fs::metadata(inside(repo, path)?).is_ok_and(|m| m.len() > MAX_DIFF) => return Err("@large".into()),
        None => {}
    }
    let mut args = vec!["blame", "--porcelain"];
    args.extend(rev.as_deref());
    args.extend(["--", path]);
    let text = git(repo, &args)?;
    if text.contains('\0') {
        return Err("@binary".into());
    }
    let mut b = Blame::default();
    let mut index: HashMap<&str, usize> = HashMap::new();
    let mut now = 0;
    for l in text.split_terminator('\n') {
        if let Some(code) = l.strip_prefix('\t') {
            b.lines.push(now);
            b.text.push_str(code);
            b.text.push('\n');
            continue;
        }
        let (key, value) = l.split_once(' ').unwrap_or((l, ""));
        if key.len() >= 40 && key.bytes().all(|c| c.is_ascii_hexdigit()) {
            now = *index.entry(key).or_insert_with(|| {
                b.commits.push(Origin { hash: key.into(), ..Default::default() });
                b.commits.len() - 1
            });
            continue;
        }
        let Some(c) = b.commits.get_mut(now) else { continue };
        match key {
            "author" => c.author = value.into(),
            "author-mail" => c.email = value.trim_matches(['<', '>']).into(),
            "author-time" => c.time = value.parse().unwrap_or(0),
            "summary" => c.subject = value.into(),
            "previous" => c.previous = value.split_once(' ').map(|(h, p)| (h.into(), unquote(p))),
            _ => {}
        }
    }
    b.text.pop();
    Ok(b)
}

/// Git quotes names with special characters like a C string.
fn unquote(p: &str) -> String {
    let Some(inner) = p.strip_prefix('"').and_then(|p| p.strip_suffix('"')) else { return p.into() };
    let (mut out, mut it) = (vec![], inner.bytes().peekable());
    while let Some(c) = it.next() {
        if c != b'\\' {
            out.push(c);
            continue;
        }
        match it.next() {
            Some(d @ b'0'..=b'7') => {
                let mut n = u32::from(d - b'0');
                for _ in 0..2 {
                    n = n * 8 + it.next().map_or(0, |d| u32::from(d.wrapping_sub(b'0')));
                }
                out.push(n as u8);
            }
            Some(b'n') => out.push(b'\n'),
            Some(b't') => out.push(b'\t'),
            Some(c) => out.push(c),
            None => {}
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn setup() -> (tempfile::TempDir, PathBuf) {
        let d = tempfile::tempdir().unwrap();
        let r = d.path().to_path_buf();
        git(&r, &["init", "-q"]).unwrap();
        for (k, v) in [("user.name", "T"), ("user.email", "t@example.com"), ("commit.gpgsign", "false")] {
            git(&r, &["config", k, v]).unwrap();
        }
        (d, r)
    }
    fn save(r: &Path, p: &str, text: &str, m: &str) -> String {
        fs::write(r.join(p), text).unwrap();
        git(r, &["add", "-A"]).unwrap();
        git(r, &["commit", "-qm", m]).unwrap();
        git(r, &["rev-parse", "HEAD"]).unwrap().trim().into()
    }

    #[test]
    fn history_follows_renames_and_restores() {
        let (_d, r) = setup();
        let first = save(&r, "старий [1].txt", "one\ntwo\nthree\n", "first");
        save(&r, "other.txt", "x", "unrelated");
        git(&r, &["mv", "старий [1].txt", "new.txt"]).unwrap();
        git(&r, &["commit", "-qm", "rename"]).unwrap();
        save(&r, "new.txt", "one\n2\nthree\n", "edit");

        let v = versions(&r, "new.txt", None).unwrap();
        let got: Vec<_> = v.iter().map(|v| (v.subject.as_str(), v.path.as_str(), v.kind.clone())).collect();
        assert_eq!(
            got,
            [("edit", "new.txt", Kind::Modified), ("rename", "new.txt", Kind::Renamed), ("first", "старий [1].txt", Kind::Added)]
        );
        assert_eq!(v[1].orig.as_deref(), Some("старий [1].txt"));
        let p = version_pair(&r, &first, &v[2].path, "new.txt").unwrap();
        assert_eq!((p.original.as_str(), p.modified.as_str()), ("one\ntwo\nthree\n", "one\n2\nthree\n"));
        restore(&r, &first, &v[2].path, "new.txt").unwrap();
        assert_eq!(fs::read_to_string(r.join("new.txt")).unwrap(), "one\ntwo\nthree\n");
        assert!(restore(&r, &first, "nope", "new.txt").is_err());
        assert!(versions(&r, "new.txt", Some("--all")).is_err());
    }

    #[test]
    fn blame_every_line_and_look_further_back() {
        let (_d, r) = setup();
        let first = save(&r, "файл.txt", "a\nb\nc", "first");
        let second = save(&r, "файл.txt", "a\nB\nc", "format");
        fs::write(r.join("файл.txt"), "a\nB\nC").unwrap();

        let b = blame(&r, "файл.txt", None, false).unwrap();
        let hashes: Vec<_> = b.lines.iter().map(|i| b.commits[*i].hash.as_str()).collect();
        assert_eq!(hashes[..2], [first.as_str(), second.as_str()]);
        assert!(hashes[2].bytes().all(|c| c == b'0'));
        assert_eq!(b.text, "a\nB\nC");

        let c = b.commits.iter().find(|c| c.hash == second).unwrap();
        assert_eq!((c.author.as_str(), c.email.as_str(), c.subject.as_str()), ("T", "t@example.com", "format"));
        let (h, p) = c.previous.clone().unwrap();
        assert_eq!((h.as_str(), p.as_str()), (first.as_str(), "файл.txt"));
        let before = blame(&r, &p, Some(&h), false).unwrap();
        assert!(before.commits.len() == 1 && before.text == "a\nb\nc");
        assert_eq!(blame(&r, "файл.txt", Some(&second), true).unwrap().text, "a\nb\nc");
        assert_eq!(blame(&r, "файл.txt", Some("HEAD"), false).unwrap().text, "a\nB\nc");
        assert!(blame(&r, "../x", None, false).is_err());
    }
}
