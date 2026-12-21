//! Actions on branches, commits, conflicts and stashes, and edits of working files.
use crate::git::{literal, git, git_paths, git_t, ok, operation, push_plan, status, valid_hash, Kind, PullMode, Res, HOOKS, LOCAL};
use serde::{Deserialize, Serialize};
use std::{
    fs,
    path::{Component, Path, PathBuf},
};

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "camelCase")]
pub enum Op {
    /// Merges a local or remote branch into the current one.
    Merge { branch: String },
    /// Moves the commits of the current branch on top of another.
    Rebase { branch: String },
    CherryPick { hash: String },
    Revert { hash: String },
    /// Moves the current branch. Uncommitted work is never thrown away.
    Reset { hash: String, keep_changes: bool },
    CreateBranch { name: String, hash: String },
    RenameBranch { old: String, name: String },
    DeleteBranch { name: String, force: bool },
    /// Fast-forwards a branch that is not checked out.
    UpdateBranch { name: String },
    Continue,
    ForcePush,
    Stash { message: String },
    StashPop { hash: String },
    StashDrop { hash: String },
}

fn name(repo: &Path, n: &str) -> Res<()> {
    let good = !n.starts_with('-') && ok(repo, &["check-ref-format", "--branch", n]);
    good.then_some(()).ok_or_else(|| "@branch_name".into())
}

/// Turns a stop caused by conflicts into a message that says what to do next.
fn stopped(repo: &Path, r: Res<String>) -> Res<()> {
    match r {
        Ok(_) => Ok(()),
        Err(_) if operation(repo).is_some() && has_conflicts(repo) => Err("@conflict".into()),
        Err(e) => Err(e),
    }
}

fn has_conflicts(repo: &Path) -> bool {
    git(repo, &["ls-files", "-u"]).is_ok_and(|s| !s.is_empty())
}

pub fn run(repo: &Path, op: &Op) -> Res<()> {
    let starts = matches!(op, Op::Merge { .. } | Op::Rebase { .. } | Op::CherryPick { .. } | Op::Revert { .. } | Op::Reset { .. });
    if starts && operation(repo).is_some() {
        return Err("@operation".into());
    }
    let long = |args: &[&str]| git_t(repo, args, HOOKS);
    let unit = |r: Res<String>| r.map(|_| ());
    match op {
        Op::Merge { branch } => {
            name(repo, branch)?;
            stopped(repo, long(&["merge", "--ff", "--no-edit", branch]))
        }
        Op::Rebase { branch } => {
            name(repo, branch)?;
            stopped(repo, long(&["rebase", branch]))
        }
        Op::CherryPick { hash } => {
            valid_hash(hash)?;
            stopped(repo, long(&["cherry-pick", hash]))
        }
        Op::Revert { hash } => {
            valid_hash(hash)?;
            // Reverting a merge undoes what it brought into the branch.
            let merge = ok(repo, &["rev-parse", "--verify", "-q", &format!("{hash}^2")]);
            let args: &[&str] = if merge { &["revert", "--no-edit", "-m", "1", hash] } else { &["revert", "--no-edit", hash] };
            stopped(repo, long(args))
        }
        Op::Reset { hash, keep_changes } => {
            valid_hash(hash)?;
            // --keep refuses to run when it would overwrite uncommitted work.
            unit(git(repo, &["reset", if *keep_changes { "--soft" } else { "--keep" }, hash]))
        }
        Op::CreateBranch { name: n, hash } => {
            name(repo, n)?;
            valid_hash(hash)?;
            unit(long(&["switch", "-c", n, hash]))
        }
        Op::RenameBranch { old, name: n } => {
            name(repo, n)?;
            unit(git(repo, &["branch", "-m", "--", old, n]))
        }
        Op::DeleteBranch { name: n, force } => {
            name(repo, n)?;
            let own = git(repo, &["rev-list", "-n1", &format!("refs/heads/{n}"), "--not", "--remotes", "HEAD"])?;
            if !force && !own.trim().is_empty() {
                return Err("@unmerged_branch".into());
            }
            unit(git(repo, &["branch", "-D", "--", n]))
        }
        Op::UpdateBranch { name: n } => {
            name(repo, n)?;
            let conf = |k: &str| git(repo, &["config", "--get", &format!("branch.{n}.{k}")]).map(|s| s.trim().to_owned());
            let (Ok(remote), Ok(from)) = (conf("remote"), conf("merge")) else { return Err("@no_upstream".into()) };
            // Without a plus sign git refuses anything but a fast-forward.
            unit(long(&["fetch", "--", &remote, &format!("{from}:refs/heads/{n}")]))
        }
        Op::Continue => match operation(repo) {
            Some(_) if has_conflicts(repo) => Err("@unresolved".into()),
            Some(o) => stopped(repo, long(&[&o, "--continue"])),
            None => Ok(()),
        },
        Op::ForcePush => {
            let branch = git(repo, &["symbolic-ref", "--short", "-q", "HEAD"]).map_err(|_| "@detached".to_owned())?;
            let branch = branch.trim();
            let (remote, _) = push_plan(repo, branch)?;
            let spec = format!("refs/heads/{branch}:refs/heads/{branch}");
            let lease = format!("--force-with-lease=refs/heads/{branch}");
            unit(long(&["push", &lease, "--force-if-includes", "-u", &remote, &spec]))
        }
        Op::Stash { message } => {
            let m = message.trim();
            let mut a = vec!["stash", "push", "--include-untracked"];
            if !m.is_empty() {
                a.extend(["-m", m]);
            }
            unit(git(repo, &a))
        }
        Op::StashPop { hash } => {
            let i = stash_ref(repo, hash)?;
            // With conflicts git keeps the stash, so nothing is lost.
            git(repo, &["stash", "pop", &i]).map(|_| ()).map_err(|e| if has_conflicts(repo) { "@stash_conflict".into() } else { e })
        }
        Op::StashDrop { hash } => unit(git(repo, &["stash", "drop", &stash_ref(repo, hash)?])),
    }
}

#[derive(Serialize, Debug)]
pub struct Stash {
    pub hash: String,
    pub time: i64,
    pub subject: String,
}

pub fn stashes(repo: &Path) -> Res<Vec<Stash>> {
    Ok(git(repo, &["stash", "list", "-z", "--format=%H%x1f%ct%x1f%gs"])?
        .split('\0')
        .filter_map(|l| {
            let mut f = l.splitn(3, '\x1f');
            Some(Stash { hash: f.next().filter(|h| !h.is_empty())?.into(), time: f.next()?.parse().ok()?, subject: f.next()?.into() })
        })
        .collect())
}

/// Numbers shift when a stash is added or removed, so the interface refers to stashes by hash.
fn stash_ref(repo: &Path, hash: &str) -> Res<String> {
    let i = stashes(repo)?.iter().position(|s| s.hash == hash).ok_or("@stale")?;
    Ok(format!("stash@{{{i}}}"))
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Conflict {
    /// None when both sides added the file.
    pub base: Option<String>,
    /// None when that side deleted the file.
    pub ours: Option<String>,
    pub theirs: Option<String>,
    pub merged: String,
    /// Binary or too large: only a whole side can be taken.
    pub text: bool,
}

pub fn conflict(repo: &Path, path: &str) -> Res<Conflict> {
    let stages = git(repo, &["ls-files", "-u", "-z", "--", &literal(path)])?;
    let has = |n: char| stages.split('\0').any(|l| l.split('\t').next().is_some_and(|m| m.ends_with(n)));
    let side = |n: char| -> Res<Option<Vec<u8>>> {
        has(n).then(|| crate::git::blob(repo, &format!(":{n}"), path)).transpose()
    };
    let merged = fs::read(inside(repo, path)?).unwrap_or_default();
    let all = (side('1'), side('2'), side('3'), String::from_utf8(merged));
    if let (Ok(b), Ok(o), Ok(t), Ok(merged)) = all {
        let s = |b: Option<Vec<u8>>| b.map(String::from_utf8).transpose();
        if let (Ok(base), Ok(ours), Ok(theirs)) = (s(b), s(o), s(t)) {
            if !merged.contains('\0') {
                return Ok(Conflict { base, ours, theirs, merged, text: true });
            }
        }
    }
    let mark = |n: char| has(n).then(String::new);
    Ok(Conflict { base: None, ours: mark('2'), theirs: mark('3'), merged: String::new(), text: false })
}

#[derive(Deserialize, Clone, Copy, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Side {
    Ours,
    Theirs,
    Text,
}

pub fn resolve(repo: &Path, path: &str, side: Side, text: Option<&str>) -> Res<()> {
    if !status(repo)?.changes.iter().any(|c| c.path == path && c.kind == Kind::Conflict) {
        return Err("@stale".into());
    }
    if side == Side::Text {
        fs::write(inside(repo, path)?, text.ok_or("@stale")?).map_err(|e| e.to_string())?;
        return git_paths(repo, &["add"], &[path], LOCAL);
    }
    let (stage, flag) = if side == Side::Ours { ("2", "--ours") } else { ("3", "--theirs") };
    let stages = git(repo, &["ls-files", "-u", "--", &literal(path)])?;
    if stages.lines().any(|l| l.split('\t').next().is_some_and(|m| m.ends_with(stage))) {
        git_paths(repo, &["checkout", flag], &[path], LOCAL)?;
        git_paths(repo, &["add"], &[path], LOCAL)
    } else {
        git_paths(repo, &["rm", "-q", "-f"], &[path], LOCAL)
    }
}

/// Resolves a path from the interface, refusing anything outside the project.
pub fn inside(repo: &Path, path: &str) -> Res<PathBuf> {
    let good = Path::new(path).components().all(|c| matches!(c, Component::Normal(n) if n != ".git"));
    let full = repo.join(path);
    if !good || fs::symlink_metadata(&full).is_ok_and(|m| !m.is_file()) {
        return Err("@not_editable".into());
    }
    Ok(full)
}

/// Saves an edit made in the diff. `before` is what the editor started from: if the file is
/// different now, someone else, an agent for example, has written to it.
pub fn save_file(repo: &Path, path: &str, before: &str, text: &str) -> Res<()> {
    let full = inside(repo, path)?;
    if fs::read(&full).map_err(|e| e.to_string())? != before.as_bytes() {
        return Err("@changed_on_disk".into());
    }
    fs::write(full, text).map_err(|e| e.to_string())
}

pub fn pull_flags(mode: PullMode) -> &'static [&'static str] {
    match mode {
        PullMode::Merge => &["--no-rebase", "--ff", "--no-edit"],
        PullMode::Rebase => &["--rebase"],
        PullMode::Ff => &["--ff-only"],
    }
}

pub fn finish_pull(repo: &Path, r: Res<String>) -> Res<()> {
    stopped(repo, r)
}

#[cfg(test)]
#[path = "ops_tests.rs"]
mod tests;
