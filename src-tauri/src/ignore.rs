//! Adds rules to the .gitignore in the root of the project.
use crate::{git::Res, ops::inside};
use serde::Deserialize;
use std::{fs, path::Path};

#[derive(Deserialize, Clone, Copy)]
#[serde(rename_all = "lowercase")]
pub enum What {
    File,
    /// The folder the file is in.
    Folder,
    /// Every file with the same extension.
    Extension,
}

fn escape(s: &str) -> String {
    let mut out = String::new();
    for c in s.chars() {
        if matches!(c, '\\' | '*' | '?' | '[') {
            out.push('\\');
        }
        out.push(c);
    }
    // Spaces at the end are dropped unless escaped.
    let kept = out.trim_end_matches(' ').len();
    let spaces = out.len() - kept;
    out.truncate(kept);
    out + &"\\ ".repeat(spaces)
}

fn rule(path: &str, what: What) -> Option<String> {
    let (dir, name) = path.rsplit_once('/').unwrap_or(("", path));
    match what {
        _ if path.contains(['\n', '\r']) => None,
        What::File => Some(format!("/{}", escape(path))),
        What::Folder => (!dir.is_empty()).then(|| format!("/{}/", escape(dir))),
        What::Extension => name.rsplit_once('.').filter(|(a, b)| !a.is_empty() && !b.is_empty()).map(|(_, e)| format!("*.{}", escape(e))),
    }
}

pub fn add(repo: &Path, path: &str, what: What) -> Res<()> {
    inside(repo, path)?;
    let rule = rule(path, what).ok_or("@ignore")?;
    let file = inside(repo, ".gitignore")?;
    let mut text = match fs::read(&file) {
        Ok(b) => b,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => vec![],
        Err(e) => return Err(e.to_string()),
    };
    let eol: &[u8] = if text.windows(2).any(|w| w == b"\r\n") { b"\r\n" } else { b"\n" };
    if text.last().is_some_and(|b| *b != b'\n') {
        text.extend(eol);
    }
    text.extend(rule.as_bytes());
    text.extend(eol);
    fs::write(file, text).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::git::{git, status};

    #[test]
    fn hides_only_what_was_asked() {
        let d = tempfile::tempdir().unwrap();
        let r = d.path();
        git(r, &["init", "-q"]).unwrap();
        fs::create_dir_all(r.join("shots/deep")).unwrap();
        fs::create_dir_all(r.join("other/shots")).unwrap();
        let all = ["shots/Фото [1] at 19.jpg", "shots/Фото 1 at 19.jpg", "shots/deep/x", "other/shots/y", "#a*b.txt", "#aXb.txt", "!c ", "z.jpg"];
        for f in all {
            fs::write(r.join(f), "x").unwrap();
        }
        fs::write(r.join(".gitignore"), "node_modules").unwrap();
        let left = || status(r).unwrap().changes.into_iter().map(|c| c.path).filter(|p| p != ".gitignore").collect::<Vec<_>>();
        let hidden = |f: &str, what: What| {
            let before = left();
            add(r, f, what).unwrap();
            let after = left();
            before.into_iter().filter(|p| !after.contains(p)).collect::<Vec<_>>()
        };
        assert_eq!(left().len(), all.len());
        for f in ["shots/Фото [1] at 19.jpg", "#a*b.txt", "!c "] {
            assert_eq!(hidden(f, What::File), [f]);
        }
        assert_eq!(hidden("z.jpg", What::Extension), ["shots/Фото 1 at 19.jpg", "z.jpg"]);
        assert_eq!(hidden("shots/deep/x", What::Folder), ["shots/deep/x"]);
        assert_eq!(left(), ["#aXb.txt", "other/shots/y"]);
        assert!(fs::read_to_string(r.join(".gitignore")).unwrap().starts_with("node_modules\n/shots/"));
        assert!(add(r, "z", What::Folder).is_err() && add(r, "../z", What::File).is_err() && add(r, ".env", What::Extension).is_err());
    }
}
