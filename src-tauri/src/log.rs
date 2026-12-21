//! The commit log of the whole repository or of one branch.
use crate::git::{git, ok, valid_hash, Res};
use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Serialize, Debug)]
pub struct Entry {
    pub hash: String,
    pub parents: Vec<String>,
    pub author: String,
    pub email: String,
    pub time: i64,
    /// Full names: "HEAD", "refs/heads/x", "refs/remotes/origin/x", "refs/tags/x".
    pub refs: Vec<String>,
    pub subject: String,
    pub body: String,
}

#[derive(Deserialize, Default)]
pub struct Query {
    /// A full ref name, or None for everything.
    pub rev: Option<String>,
    pub text: String,
    pub author: String,
    pub skip: u32,
    pub limit: u32,
}

const FORMAT: &str = "--format=%H%x1f%P%x1f%an%x1f%ae%x1f%at%x1f%D%x1f%s%x1f%b";

pub fn log(repo: &Path, q: &Query) -> Res<Vec<Entry>> {
    let has_head = ok(repo, &["rev-parse", "--verify", "-q", "HEAD"]);
    let (n, skip) = (format!("-n{}", q.limit), format!("--skip={}", q.skip));
    let (grep, author) = (format!("--grep={}", q.text.trim()), format!("--author={}", q.author.trim()));
    let mut args = vec!["log", "-z", "--date-order", "--decorate=full", FORMAT, &n, &skip];
    let filtered = grep != "--grep=" || author != "--author=";
    if filtered {
        args.extend(["--regexp-ignore-case", "--fixed-strings"]);
    }
    if grep != "--grep=" {
        args.push(&grep);
    }
    if author != "--author=" {
        args.push(&author);
    }
    match q.rev.as_deref() {
        Some(r) if r == "HEAD" || r.starts_with("refs/") => args.push(r),
        Some(_) => return Err("@branch_name".into()),
        None => {
            args.extend(["--branches", "--remotes", "--tags"]);
            if has_head {
                args.push("HEAD");
            }
        }
    }
    args.push("--");
    let mut out = if has_head || q.rev.is_none() { parse(&git(repo, &args)?) } else { vec![] };

    // The text may also be the beginning of a hash.
    let t = q.text.trim();
    if q.skip == 0 && (4..=64).contains(&t.len()) && t.bytes().all(|b| b.is_ascii_hexdigit()) {
        let spec = format!("{t}^{{commit}}");
        if ok(repo, &["rev-parse", "--verify", "-q", &spec]) {
            let mut one = parse(&git(repo, &["log", "-z", "-n1", "--decorate=full", FORMAT, &spec, "--"])?);
            out.retain(|e| one.iter().all(|o| o.hash != e.hash));
            one.append(&mut out);
            out = one;
        }
    }
    Ok(out)
}

fn parse(text: &str) -> Vec<Entry> {
    text.split('\0')
        .filter_map(|r| {
            let f: Vec<&str> = r.splitn(8, '\x1f').collect();
            let [hash, parents, author, email, time, refs, subject, body] = f[..] else { return None };
            Some(Entry {
                hash: hash.trim().into(),
                parents: parents.split(' ').filter(|p| !p.is_empty()).map(Into::into).collect(),
                author: author.into(),
                email: email.into(),
                time: time.parse().ok()?,
                refs: refs
                    .split(", ")
                    .flat_map(|r| r.split(" -> "))
                    .map(|r| r.trim_start_matches("tag: "))
                    .filter(|r| !r.is_empty() && !r.ends_with("/HEAD"))
                    .map(Into::into)
                    .collect(),
                subject: subject.into(),
                body: body.trim().into(),
            })
        })
        .collect()
}

/// Short names of the branches that contain the commit.
pub fn containing(repo: &Path, hash: &str) -> Res<Vec<String>> {
    valid_hash(hash)?;
    let f = "--format=%(if)%(symref)%(then)%(else)%(refname:short)%(end)";
    let text = git(repo, &["for-each-ref", "--contains", hash, f, "refs/heads", "refs/remotes"])?;
    Ok(text.lines().filter(|l| !l.is_empty()).map(Into::into).collect())
}
