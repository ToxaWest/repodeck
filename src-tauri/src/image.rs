//! Raw bytes of a picture, for showing it. The interface decides by the file name what a picture is.
use crate::{
    git::{git, raw, valid_hash, Res, LOCAL},
    ops::inside,
};
use std::{fs, path::Path};

const MAX: u64 = 50 * 1024 * 1024;

/// `rev` is None for the working file, `HEAD`, a hash, or a hash with `^`. Empty when the file is not there.
pub fn read(repo: &Path, rev: Option<&str>, path: &str) -> Res<Vec<u8>> {
    let Some(rev) = rev else {
        let full = inside(repo, path)?;
        return match fs::metadata(&full) {
            Err(_) => Ok(vec![]),
            Ok(m) if m.len() > MAX => Err("@large".into()),
            Ok(_) => fs::read(full).map_err(|e| e.to_string()),
        };
    };
    if rev != "HEAD" {
        valid_hash(rev.strip_suffix('^').unwrap_or(rev))?;
    }
    let spec = format!("{rev}:{path}");
    let kind = raw(repo, &["cat-file", "-t", &spec], None, LOCAL)?;
    if !kind.ok || !kind.stdout.starts_with(b"blob") {
        return Ok(vec![]);
    }
    if git(repo, &["cat-file", "-s", &spec])?.trim().parse().unwrap_or(0) > MAX {
        return Err("@large".into());
    }
    // With filters, so that LFS gives the picture and not its pointer.
    let o = raw(repo, &["cat-file", "--filters", &spec], None, LOCAL)?;
    if o.ok { Ok(o.stdout) } else { Err(o.stderr) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_both_sides() {
        let d = tempfile::tempdir().unwrap();
        let r = d.path();
        git(r, &["init", "-q"]).unwrap();
        fs::write(r.join("a b.png"), [0u8, 1, 255]).unwrap();
        git(r, &["add", "-A"]).unwrap();
        git(r, &["-c", "user.name=T", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", "commit", "-qm", "x"]).unwrap();
        fs::write(r.join("a b.png"), [9u8, 0]).unwrap();
        let hash = git(r, &["rev-parse", "HEAD"]).unwrap();
        assert_eq!(read(r, Some("HEAD"), "a b.png").unwrap(), [0, 1, 255]);
        assert_eq!(read(r, Some(hash.trim()), "a b.png").unwrap(), [0, 1, 255]);
        assert_eq!(read(r, None, "a b.png").unwrap(), [9, 0]);
        assert!(read(r, Some(&format!("{}^", hash.trim())), "a b.png").unwrap().is_empty());
        assert!(read(r, None, "gone.png").unwrap().is_empty());
        assert!(read(r, None, "../a.png").is_err() && read(r, Some("--all"), "a b.png").is_err());
    }
}
