use crate::run::{command, exec, Output};
use serde::{Deserialize, Serialize};
use std::{collections::HashSet, fs, path::Path, time::Duration};

pub type Res<T> = Result<T, String>;

pub const LOCAL: Duration = Duration::from_secs(60);
/// Commit, push and checkout may run hooks with linters or tests.
pub const HOOKS: Duration = Duration::from_secs(600);
const NETWORK: Duration = Duration::from_secs(120);
pub const MAX_DIFF: u64 = 2 * 1024 * 1024;

pub fn raw(repo: &Path, args: &[&str], stdin: Option<Vec<u8>>, timeout: Duration) -> Res<Output> {
    let mut c = command("git");
    c.arg("-C")
        .arg(repo)
        .args(args)
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_OPTIONAL_LOCKS", "0")
        .env("GIT_EDITOR", "true");
    exec(c, stdin, timeout)
}

fn checked(o: Output) -> Res<Vec<u8>> {
    if o.ok {
        return Ok(o.stdout);
    }
    let out = String::from_utf8_lossy(&o.stdout).trim().to_owned();
    let text = [o.stderr, out].into_iter().filter(|s| !s.is_empty()).collect::<Vec<_>>().join("\n");
    if let Some(host) = no_login(&text) {
        return Err(format!("@login:{host}"));
    }
    Err(if text.is_empty() { "@git".into() } else { text })
}

/// The server that wants a sign-in, when Git has none saved for an HTTPS address and cannot ask.
fn no_login(text: &str) -> Option<&str> {
    let after = ["could not read Username for '", "could not read Password for '"].iter().find_map(|s| text.split_once(s))?.1;
    let url = after.split_once('\'')?.0;
    let host = url.split_once("://").map_or(url, |(_, h)| h);
    Some(host.rsplit_once('@').map_or(host, |(_, h)| h))
}

pub fn git(repo: &Path, args: &[&str]) -> Res<String> {
    git_t(repo, args, LOCAL)
}
pub fn git_t(repo: &Path, args: &[&str], t: Duration) -> Res<String> {
    checked(raw(repo, args, None, t)?).map(|b| String::from_utf8_lossy(&b).into_owned())
}
/// Runs git with the paths on stdin, so neither odd names nor long lists are a problem.
pub fn git_paths(repo: &Path, args: &[&str], paths: &[&str], t: Duration) -> Res<()> {
    let mut a = args.to_vec();
    a.extend(["--pathspec-from-file=-", "--pathspec-file-nul"]);
    // Not the global --literal-pathspecs: hooks would inherit it, and stash does not work with it.
    let list = paths.iter().map(|p| literal(p)).collect::<Vec<_>>().join("\0");
    checked(raw(repo, &a, Some(list.into_bytes()), t)?).map(|_| ())
}
/// A path with characters such as * or [ that must not be read as a pattern.
pub fn literal(path: &str) -> String {
    format!(":(top,literal){path}")
}
pub fn ok(repo: &Path, args: &[&str]) -> bool {
    raw(repo, args, None, LOCAL).is_ok_and(|o| o.ok)
}

#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Modified,
    Added,
    Deleted,
    Renamed,
    Untracked,
    Conflict,
}

#[derive(Serialize, Debug, Clone)]
pub struct Change {
    pub path: String,
    pub orig: Option<String>,
    pub kind: Kind,
}

#[derive(Serialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    /// None when HEAD is detached.
    pub branch: Option<String>,
    pub upstream: Option<String>,
    pub ahead: u32,
    pub behind: u32,
    /// Commits made on the current branch that a push would send. What came with a merged branch
    /// counts as one merge commit; `ahead` has the full number.
    pub unpushed: u32,
    /// Local branches other than the current one with commits that no remote has.
    pub other_unpushed: Vec<String>,
    /// No remotes: there is nowhere to push, so nothing counts as not pushed.
    pub local: bool,
    pub push_target: Option<String>,
    /// The last commit exists only here, so rewriting it harms nobody.
    pub can_amend: bool,
    pub has_commits: bool,
    pub operation: Option<String>,
    pub changes: Vec<Change>,
}

pub fn status(repo: &Path) -> Res<Status> {
    let text = git(repo, &["status", "--porcelain=v2", "--branch", "--untracked-files=all", "-z"])?;
    let mut s = Status::default();
    let mut upstream_exists = false;
    let mut it = text.split('\0').filter(|l| !l.is_empty());
    while let Some(l) = it.next() {
        if let Some(h) = l.strip_prefix("# branch.") {
            let (k, v) = h.split_once(' ').unwrap_or((h, ""));
            match k {
                "oid" => s.has_commits = v != "(initial)",
                "head" if v != "(detached)" => s.branch = Some(v.into()),
                "upstream" => s.upstream = Some(v.into()),
                "ab" => {
                    upstream_exists = true;
                    let mut n = v.split(' ').map(|x| x[1..].parse().unwrap_or(0));
                    s.ahead = n.next().unwrap_or(0);
                    s.behind = n.next().unwrap_or(0);
                }
                _ => {}
            }
            continue;
        }
        let nth = |n: usize| l.splitn(n, ' ').last().unwrap_or("").to_owned();
        let xy = l.get(2..4).unwrap_or("..");
        match &l[..1] {
            "1" => s.changes.push(Change {
                path: nth(9),
                orig: None,
                kind: if xy.contains('D') {
                    Kind::Deleted
                } else if xy.contains('A') {
                    Kind::Added
                } else {
                    Kind::Modified
                },
            }),
            "2" => {
                let orig = it.next().map(str::to_owned);
                let copied = xy.contains('C');
                s.changes.push(Change {
                    path: nth(10),
                    orig: orig.filter(|_| !copied),
                    kind: if copied { Kind::Added } else { Kind::Renamed },
                })
            }
            "u" => s.changes.push(Change { path: nth(11), orig: None, kind: Kind::Conflict }),
            "?" => s.changes.push(Change { path: l[2..].into(), orig: None, kind: Kind::Untracked }),
            _ => {}
        }
    }
    if !upstream_exists {
        s.upstream = None;
    }
    s.local = git(repo, &["remote"])?.trim().is_empty();
    if s.has_commits && s.local {
        s.can_amend = true;
    } else if s.has_commits {
        let mut args = vec!["rev-list", "--count", "--first-parent"];
        args.extend(unpushed_range(upstream_exists));
        s.unpushed = git(repo, &args)?.trim().parse().unwrap_or(0);
        s.can_amend = git(repo, &["rev-list", "-n1", "HEAD", "--not", "--remotes"]).is_ok_and(|r| !r.trim().is_empty());
        if let Ok(refs) = git(repo, &["for-each-ref", "--format=%(refname:short)", "refs/heads"]) {
            for b in refs.lines().filter(|b| s.branch.as_deref() != Some(*b)) {
                let full = format!("refs/heads/{b}");
                let r = git(repo, &["rev-list", "-n1", &full, "--not", "--remotes"]);
                if r.is_ok_and(|r| !r.trim().is_empty()) {
                    s.other_unpushed.push(b.into());
                }
            }
        }
    }
    if let Some(b) = &s.branch {
        s.push_target = push_plan(repo, b).ok().map(|(r, _)| format!("{r}/{b}"));
    }
    s.operation = operation(repo);
    Ok(s)
}

fn unpushed_range(has_upstream: bool) -> Vec<&'static str> {
    if has_upstream {
        vec!["@{upstream}..HEAD"]
    } else {
        vec!["HEAD", "--not", "--remotes"]
    }
}

fn git_path_exists(repo: &Path, name: &str) -> bool {
    git(repo, &["rev-parse", "--git-path", name]).is_ok_and(|p| repo.join(p.trim_end()).exists())
}

pub fn operation(repo: &Path) -> Option<String> {
    [
        ("MERGE_HEAD", "merge"),
        ("rebase-merge", "rebase"),
        ("rebase-apply", "rebase"),
        ("CHERRY_PICK_HEAD", "cherry-pick"),
        ("REVERT_HEAD", "revert"),
    ]
    .iter()
    .find(|(f, _)| git_path_exists(repo, f))
    .map(|(_, n)| (*n).into())
}

#[derive(Serialize, Debug)]
pub struct Commit {
    pub hash: String,
    pub author: String,
    pub time: i64,
    pub subject: String,
    pub body: String,
}

pub fn unpushed(repo: &Path) -> Res<Vec<Commit>> {
    if !ok(repo, &["rev-parse", "--verify", "-q", "HEAD"]) {
        return Ok(vec![]);
    }
    let mut args = vec!["log", "-z", "-n500", "--first-parent", "--format=%H%x1f%an%x1f%at%x1f%s%x1f%b"];
    args.extend(unpushed_range(ok(repo, &["rev-parse", "--verify", "-q", "@{upstream}"])));
    Ok(git(repo, &args)?
        .split('\0')
        .filter_map(|r| {
            let mut f = r.splitn(5, '\x1f');
            Some(Commit {
                hash: f.next().filter(|h| !h.is_empty())?.into(),
                author: f.next()?.into(),
                time: f.next()?.parse().ok()?,
                subject: f.next()?.into(),
                body: f.next()?.trim().into(),
            })
        })
        .collect())
}

#[derive(Serialize, Debug)]
pub struct CommitFile {
    pub path: String,
    pub orig: Option<String>,
    pub kind: Kind,
}

pub fn valid_hash(h: &str) -> Res<()> {
    let good = h.len() >= 40 && h.bytes().all(|b| b.is_ascii_hexdigit());
    good.then_some(()).ok_or_else(|| "@hash".into())
}

pub fn commit_files(repo: &Path, hash: &str) -> Res<Vec<CommitFile>> {
    valid_hash(hash)?;
    // For a merge, compare with the first parent, the same as commit_pair does.
    let text = git(
        repo,
        &["show", "--format=", "--name-status", "-z", "-M", "--diff-merges=first-parent", hash],
    )?;
    let mut it = text.split('\0').filter(|x| !x.is_empty());
    let mut out = vec![];
    while let Some(st) = it.next() {
        let Some(first) = it.next() else { break };
        let (path, orig, kind) = match st.trim().as_bytes().first() {
            Some(b'R') => (it.next().unwrap_or(first), Some(first.to_owned()), Kind::Renamed),
            Some(b'C') => (it.next().unwrap_or(first), None, Kind::Added),
            Some(b'A') => (first, None, Kind::Added),
            Some(b'D') => (first, None, Kind::Deleted),
            _ => (first, None, Kind::Modified),
        };
        out.push(CommitFile { path: path.into(), orig, kind });
    }
    Ok(out)
}

#[derive(Serialize, Debug, Default)]
pub struct FilePair {
    pub original: String,
    pub modified: String,
    /// Why there is no text to show, if there is none.
    pub note: Option<String>,
    /// The right side can be edited and saved without damaging the file.
    pub editable: bool,
    /// When a working file with no text to show was last written, to notice a new version of it.
    pub stamp: u64,
}

pub fn blob(repo: &Path, rev: &str, path: &str) -> Res<Vec<u8>> {
    let spec = format!("{rev}:{path}");
    let kind = raw(repo, &["cat-file", "-t", &spec], None, LOCAL)?;
    if !kind.ok {
        return Ok(vec![]); // The file does not exist on this side.
    }
    if kind.stdout.starts_with(b"commit") {
        return git(repo, &["rev-parse", &spec]).map(|h| format!("Submodule {h}").into_bytes());
    }
    let size: u64 = git(repo, &["cat-file", "-s", &spec])?.trim().parse().unwrap_or(0);
    if size > MAX_DIFF {
        return Err("@large".into());
    }
    checked(raw(repo, &["cat-file", "blob", &spec], None, LOCAL)?)
}

pub fn worktree_file(repo: &Path, path: &str) -> Res<Vec<u8>> {
    let full = repo.join(path);
    let Ok(meta) = fs::symlink_metadata(&full) else { return Ok(vec![]) };
    if meta.is_symlink() {
        let target = fs::read_link(&full).map_err(|e| e.to_string())?;
        return Ok(target.to_string_lossy().into_owned().into_bytes());
    }
    if meta.is_dir() {
        return git(&full, &["rev-parse", "HEAD"]).map(|h| format!("Submodule {h}").into_bytes());
    }
    if meta.len() > MAX_DIFF {
        return Err("@large".into());
    }
    fs::read(&full).map_err(|e| e.to_string())
}

pub fn pair(a: Res<Vec<u8>>, b: Res<Vec<u8>>) -> FilePair {
    let note = |n: String| FilePair { note: Some(n), ..Default::default() };
    match (a, b) {
        (Err(e), _) | (_, Err(e)) => note(e),
        (Ok(a), Ok(b)) if a.contains(&0) || b.contains(&0) => note("@binary".into()),
        (Ok(a), Ok(b)) => FilePair {
            original: String::from_utf8_lossy(&a).into_owned(),
            modified: String::from_utf8_lossy(&b).into_owned(),
            note: None,
            editable: false,
            stamp: 0,
        },
    }
}

/// The editor would unify mixed line ends and drop a byte order mark.
pub fn survives_editor(b: &[u8]) -> bool {
    let (lf, crlf) = (b.iter().filter(|c| **c == b'\n').count(), b.windows(2).filter(|w| w == b"\r\n").count());
    let lone_cr = b.iter().filter(|c| **c == b'\r').count() != crlf;
    std::str::from_utf8(b).is_ok_and(|s| !s.starts_with('\u{feff}')) && !lone_cr && (crlf == 0 || crlf == lf)
}

pub fn worktree_pair(repo: &Path, path: &str, orig: Option<&str>) -> Res<FilePair> {
    let file = worktree_file(repo, path);
    let regular = fs::symlink_metadata(repo.join(path)).is_ok_and(|m| m.is_file());
    let clean = file.as_ref().is_ok_and(|b| survives_editor(b));
    let mut p = pair(blob(repo, "HEAD", orig.unwrap_or(path)), file);
    p.editable = p.note.is_none() && regular && clean;
    if p.note.is_some() {
        let time = fs::metadata(repo.join(path)).and_then(|m| m.modified()).ok();
        p.stamp = time.and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as u64);
    }
    Ok(p)
}

pub fn commit_pair(repo: &Path, hash: &str, path: &str, orig: Option<&str>) -> Res<FilePair> {
    valid_hash(hash)?;
    Ok(pair(blob(repo, &format!("{hash}^"), orig.unwrap_or(path)), blob(repo, hash, path)))
}

pub fn last_message(repo: &Path) -> Res<String> {
    Ok(git(repo, &["log", "-1", "--format=%B"])?.trim_end().into())
}

fn has_markers(repo: &Path, path: &str) -> bool {
    fs::read(repo.join(path)).is_ok_and(|b| {
        b.split(|c| *c == b'\n').any(|l| l.starts_with(b"<<<<<<< ") || l.starts_with(b">>>>>>> "))
    })
}

/// Commits exactly the working-tree state of `paths`. Anything else that is staged stays staged.
pub fn commit(repo: &Path, paths: &[String], message: &str, amend: bool) -> Res<()> {
    if message.trim().is_empty() {
        return Err("@no_message".into());
    }
    let st = status(repo)?;
    // A merge resolved entirely to our side has no changes and still has to be committed.
    if paths.is_empty() && !amend && st.operation.as_deref() != Some("merge") {
        return Err("@no_files".into());
    }
    let wanted: HashSet<&str> = paths.iter().map(String::as_str).collect();
    let picked: Vec<&Change> = st.changes.iter().filter(|c| wanted.contains(c.path.as_str())).collect();
    if picked.len() != wanted.len() {
        return Err("@stale".into());
    }
    if amend && !st.can_amend {
        return Err("@amend_pushed".into());
    }
    if let Some(c) = picked.iter().find(|c| c.kind == Kind::Conflict && has_markers(repo, &c.path)) {
        return Err(format!("@markers:{}", c.path));
    }
    // A rename is two paths: without the old one its deletion would be left out.
    let all: Vec<&str> =
        picked.iter().flat_map(|c| [Some(c.path.as_str()), c.orig.as_deref()]).flatten().collect();

    let mut args = vec!["commit", "-m", message];
    if amend {
        args.push("--amend");
    }
    // Git refuses partial commits while a merge is being concluded.
    if matches!(st.operation.as_deref(), Some("cherry-pick" | "revert" | "rebase")) {
        // `--continue` keeps the original author and message.
        return Err("@use_continue".into());
    }
    if st.operation.is_some() {
        if amend {
            return Err("@amend_operation".into());
        }
        // New files that have nothing to do with the merge may stay out of it.
        if st.changes.iter().any(|c| c.kind != Kind::Untracked && !wanted.contains(c.path.as_str())) {
            return Err("@all_files".into());
        }
        let present: Vec<&str> = picked.iter().map(|c| c.path.as_str()).filter(|p| in_index_or_disk(repo, p)).collect();
        if !present.is_empty() {
            git_paths(repo, &["add", "-A"], &present, LOCAL)?;
        }
        return git_t(repo, &args, HOOKS).map(|_| ());
    }

    // `commit --only` does not see untracked files, so they are added first and unstaged again
    // if the commit fails, for example because of a hook.
    let new: Vec<&str> =
        picked.iter().filter(|c| c.kind == Kind::Untracked).map(|c| c.path.as_str()).collect();
    if !new.is_empty() {
        git_paths(repo, &["add"], &new, LOCAL)?;
    }
    args.push("--only");
    let result = if all.is_empty() {
        git_t(repo, &args, HOOKS).map(|_| ())
    } else {
        git_paths(repo, &args, &all, HOOKS)
    };
    if result.is_err() && !new.is_empty() {
        let _ = unstage(repo, &new, st.has_commits);
    }
    result
}

fn in_index_or_disk(repo: &Path, path: &str) -> bool {
    fs::symlink_metadata(repo.join(path)).is_ok()
        || git(repo, &["ls-files", "--", &literal(path)]).is_ok_and(|o| !o.is_empty())
}

fn unstage(repo: &Path, paths: &[&str], has_commits: bool) -> Res<()> {
    let args: &[&str] = if has_commits { &["reset", "-q"] } else { &["rm", "--cached", "-q", "--force"] };
    git_paths(repo, args, paths, LOCAL)
}

/// Returns files to their HEAD state. New files go to the system trash, not away for good.
pub fn discard(repo: &Path, paths: &[String]) -> Res<()> {
    let st = status(repo)?;
    let wanted: HashSet<&str> = paths.iter().map(String::as_str).collect();
    let picked: Vec<&Change> = st.changes.iter().filter(|c| wanted.contains(c.path.as_str())).collect();
    if picked.iter().any(|c| c.kind == Kind::Conflict) {
        return Err("@revert_conflict".into());
    }
    let (mut restore, mut unstage_list, mut bin) = (vec![], vec![], vec![]);
    for c in &picked {
        let in_head = ok(repo, &["cat-file", "-e", &format!("HEAD:{}", c.path)]);
        if in_head {
            restore.push(c.path.as_str());
        } else {
            if c.kind != Kind::Untracked {
                unstage_list.push(c.path.as_str());
            }
            bin.push(repo.join(&c.path));
        }
        restore.extend(c.orig.as_deref());
    }
    // Trash first: if it fails, nothing has been changed yet.
    bin.retain(|p| fs::symlink_metadata(p).is_ok());
    if !bin.is_empty() {
        to_trash(&bin)?;
    }
    if !unstage_list.is_empty() {
        unstage(repo, &unstage_list, st.has_commits)?;
    }
    if !restore.is_empty() {
        git_paths(repo, &["restore", "--source=HEAD", "--staged", "--worktree"], &restore, LOCAL)?;
    }
    Ok(())
}

pub fn to_trash(paths: &[std::path::PathBuf]) -> Res<()> {
    #[allow(unused_mut)]
    let mut ctx = trash::TrashContext::default();
    #[cfg(target_os = "macos")]
    {
        // The default goes through Finder, which needs a separate automation permission.
        use trash::macos::{DeleteMethod, TrashContextExtMacos};
        ctx.set_delete_method(DeleteMethod::NsFileManager);
    }
    ctx.delete_all(paths).map_err(|e| format!("@trash:{e}"))
}

/// Picks the remote to push to and says whether the upstream has to be set. The remote branch
/// always has the local name: a branch made from origin/main must not land in main.
pub fn push_plan(repo: &Path, branch: &str) -> Res<(String, bool)> {
    let conf = |k: &str| git(repo, &["config", "--get", &format!("branch.{branch}.{k}")]).ok().map(|s| s.trim().to_owned());
    let remotes = git(repo, &["remote"])?;
    let remotes: Vec<&str> = remotes.lines().collect();
    if let (Some(r), Some(m)) = (conf("remote"), conf("merge")) {
        if remotes.contains(&r.as_str()) {
            return Ok((r, m != format!("refs/heads/{branch}")));
        }
    }
    let remote = remotes.iter().find(|r| **r == "origin").or(remotes.first());
    remote.map(|r| ((*r).into(), true)).ok_or_else(|| "@no_remote".into())
}

pub fn push(repo: &Path) -> Res<()> {
    let branch = git(repo, &["symbolic-ref", "--short", "-q", "HEAD"])
        .map_err(|_| "@detached".to_owned())?;
    let branch = branch.trim();
    let (remote, set_upstream) = push_plan(repo, branch)?;
    let spec = format!("refs/heads/{branch}:refs/heads/{branch}");
    let mut args = vec!["push"];
    if set_upstream {
        args.push("-u");
    }
    args.extend([remote.as_str(), spec.as_str()]);
    git_t(repo, &args, HOOKS).map(|_| ())
}

pub fn fetch(repo: &Path) -> Res<()> {
    git_t(repo, &["fetch", "--all", "--prune"], NETWORK).map(|_| ())
}

pub fn pull(repo: &Path, rebase: bool) -> Res<()> {
    if operation(repo).is_some() {
        return Err("@operation".into());
    }
    let mode = if rebase { "--rebase" } else { "--ff-only" };
    crate::ops::finish_pull(repo, git_t(repo, &["pull", mode], HOOKS))
}

#[derive(Deserialize, Clone, Copy)]
#[serde(rename_all = "lowercase")]
pub enum PullMode {
    Merge,
    Rebase,
    Ff,
}

/// Brings any remote branch into the current one, like `git pull origin master`. A merge with
/// conflicts is left in progress so that they can be resolved.
pub fn pull_from(repo: &Path, remote: &str, branch: &str, mode: PullMode) -> Res<()> {
    if operation(repo).is_some() {
        return Err("@operation".into());
    }
    if branch.starts_with('-') || !ok(repo, &["check-ref-format", "--branch", branch]) {
        return Err("@branch_name".into());
    }
    if !git(repo, &["remote"])?.lines().any(|r| r == remote) {
        return Err("@no_remote".into());
    }
    let args = [&["pull"], crate::ops::pull_flags(mode), &[remote, branch]].concat();
    crate::ops::finish_pull(repo, git_t(repo, &args, HOOKS))
}

/// Cancels a merge, rebase, cherry-pick or revert and returns to the state before it.
pub fn abort(repo: &Path) -> Res<()> {
    match operation(repo) {
        Some(op) => git(repo, &[op.as_str(), "--abort"]).map(|_| ()),
        None => Ok(()),
    }
}

/// The message Git prepared for the merge commit, without its comments.
pub fn merge_message(repo: &Path) -> Res<String> {
    let p = git(repo, &["rev-parse", "--git-path", "MERGE_MSG"])?;
    let text = fs::read_to_string(repo.join(p.trim_end())).unwrap_or_default();
    Ok(text.lines().filter(|l| !l.starts_with('#')).collect::<Vec<_>>().join("\n").trim().into())
}

#[derive(Serialize, Debug)]
pub struct Branch {
    pub name: String,
    pub remote: bool,
    pub current: bool,
    pub ahead: u32,
    pub behind: u32,
}

pub fn branches(repo: &Path) -> Res<Vec<Branch>> {
    let f = "--format=%(refname)%1f%(HEAD)%1f%(symref)%1f%(upstream:track,nobracket)";
    Ok(git(repo, &["for-each-ref", "--sort=-committerdate", f, "refs/heads", "refs/remotes"])?
        .lines()
        .filter_map(|l| {
            let p: Vec<&str> = l.split('\x1f').collect();
            if p.len() < 4 || !p[2].is_empty() {
                return None; // origin/HEAD
            }
            let remote = p[0].starts_with("refs/remotes/");
            let name = p[0].trim_start_matches("refs/heads/").trim_start_matches("refs/remotes/");
            let count = |word: &str| {
                p[3].split(", ").find_map(|x| x.strip_prefix(word)?.trim().parse().ok()).unwrap_or(0)
            };
            Some(Branch {
                name: name.into(),
                remote,
                current: p[1] == "*",
                ahead: count("ahead"),
                behind: count("behind"),
            })
        })
        .collect())
}

#[derive(Deserialize, Clone, Copy)]
#[serde(rename_all = "lowercase")]
pub enum SwitchMode {
    Local,
    Track,
    Create,
}

pub fn switch(repo: &Path, name: &str, mode: SwitchMode) -> Res<()> {
    if name.starts_with('-') || !ok(repo, &["check-ref-format", "--branch", name]) {
        return Err("@branch_name".into());
    }
    let args: &[&str] = match mode {
        SwitchMode::Local => &["switch", "--no-guess", name],
        SwitchMode::Track => &["switch", "--track", name],
        SwitchMode::Create => &["switch", "-c", name],
    };
    git_t(repo, args, HOOKS).map(|_| ())
}

#[cfg(test)]
mod tests;
