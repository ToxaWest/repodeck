use super::*;
use std::path::PathBuf;
use tempfile::TempDir;

struct T {
    _dir: TempDir,
    r: PathBuf,
    base: PathBuf,
}

fn setup() -> T {
    let dir = tempfile::tempdir().unwrap();
    let base = dir.path().to_path_buf();
    let r = base.join("work");
    git(&base, &["init", "-q", "--bare", "-b", "main", "remote.git"]).unwrap();
    git(&base, &["clone", "-q", "remote.git", "work"]).unwrap();
    ident(&r);
    let t = T { _dir: dir, r, base };
    t.w("a.txt", "one\n");
    t.w("b.txt", "one\n");
    t.w("ren.txt", "some longer text\nto detect the rename\n");
    t.run(&["add", "."]);
    t.run(&["commit", "-qm", "init"]);
    t.run(&["push", "-q", "-u", "origin", "main"]);
    t
}
fn ident(r: &Path) {
    for (k, v) in [("user.name", "T"), ("user.email", "t@example.com"), ("commit.gpgsign", "false")] {
        git(r, &["config", k, v]).unwrap();
    }
}
impl T {
    fn w(&self, p: &str, s: &str) {
        let f = self.r.join(p);
        fs::create_dir_all(f.parent().unwrap()).unwrap();
        fs::write(f, s).unwrap();
    }
    fn run(&self, a: &[&str]) -> String {
        git(&self.r, a).unwrap()
    }
    fn st(&self) -> Status {
        status(&self.r).unwrap()
    }
    fn kinds(&self) -> Vec<(String, Kind)> {
        self.st().changes.into_iter().map(|c| (c.path, c.kind)).collect()
    }
    fn commit(&self, p: &[&str], m: &str) -> Res<()> {
        commit(&self.r, &p.iter().map(|s| s.to_string()).collect::<Vec<_>>(), m, false)
    }
    /// Pushes a commit to the remote from a second clone.
    fn remote_change(&self, file: &str, text: &str) {
        let o = self.base.join("other");
        git(&self.base, &["clone", "-q", "remote.git", "other"]).unwrap();
        ident(&o);
        fs::write(o.join(file), text).unwrap();
        git(&o, &["add", "."]).unwrap();
        git(&o, &["commit", "-qm", "remote"]).unwrap();
        git(&o, &["push", "-q"]).unwrap();
    }
}

#[test]
fn partial_commit_leaves_the_rest_alone() {
    let t = setup();
    t.w("a.txt", "two\n");
    t.w("b.txt", "staged\n");
    t.run(&["add", "b.txt"]);
    t.w("нова папка/файл [1]*.txt", "x\n");
    t.w("other.txt", "x\n");
    t.commit(&["a.txt", "нова папка/файл [1]*.txt"], "msg").unwrap();
    let s = t.st();
    assert_eq!((s.unpushed, s.ahead), (1, 1));
    assert_eq!(t.kinds(), vec![("b.txt".into(), Kind::Modified), ("other.txt".into(), Kind::Untracked)]);
    assert_eq!(t.run(&["diff", "--cached", "--name-only"]).trim(), "b.txt");
    let c = unpushed(&t.r).unwrap();
    assert_eq!(commit_files(&t.r, &c[0].hash).unwrap().len(), 2);
    let p = commit_pair(&t.r, &c[0].hash, "a.txt", None).unwrap();
    assert_eq!((p.original.as_str(), p.modified.as_str()), ("one\n", "two\n"));
}

#[test]
fn renames_and_deletes() {
    let t = setup();
    t.run(&["mv", "ren.txt", "new name.txt"]);
    fs::remove_file(t.r.join("a.txt")).unwrap();
    t.run(&["rm", "-q", "b.txt"]);
    assert_eq!(t.st().changes.iter().find(|c| c.kind == Kind::Renamed).unwrap().orig.as_deref(), Some("ren.txt"));
    t.commit(&["new name.txt", "a.txt", "b.txt"], "m").unwrap();
    assert!(t.st().changes.is_empty());
    assert_eq!(t.run(&["ls-files"]).trim(), "new name.txt");
}

#[test]
fn failed_hook_unstages_new_files() {
    let t = setup();
    let h = t.r.join(".git/hooks/pre-commit");
    fs::create_dir_all(h.parent().unwrap()).unwrap();
    fs::write(&h, "#!/bin/sh\ntest -z \"$GIT_LITERAL_PATHSPECS\" || exit 0\necho lint failed >&2\nexit 1\n").unwrap();
    use std::os::unix::fs::PermissionsExt;
    fs::set_permissions(&h, fs::Permissions::from_mode(0o755)).unwrap();
    t.w("n.txt", "x");
    assert!(t.commit(&["n.txt"], "m").unwrap_err().contains("lint failed"));
    assert_eq!(t.kinds(), vec![("n.txt".into(), Kind::Untracked)]);
}

#[test]
fn first_commit_and_no_remote() {
    let d = tempfile::tempdir().unwrap();
    git(d.path(), &["init", "-q", "-b", "main"]).unwrap();
    ident(d.path());
    fs::write(d.path().join("x"), "x").unwrap();
    assert!(!status(d.path()).unwrap().has_commits);
    assert!(unpushed(d.path()).unwrap().is_empty());
    commit(d.path(), &["x".into()], "first", false).unwrap();
    let s = status(d.path()).unwrap();
    assert_eq!((s.unpushed, s.push_target, s.local, s.can_amend), (0, None, true, true));
    let c = unpushed(d.path()).unwrap();
    assert_eq!(commit_pair(d.path(), &c[0].hash, "x", None).unwrap().original, "");
    assert!(push(d.path()).is_err());
}

#[test]
fn amend_only_unpushed() {
    let t = setup();
    assert!(commit(&t.r, &[], "x", true).unwrap_err().contains("@amend_pushed"));
    t.w("a.txt", "2");
    t.commit(&["a.txt"], "m").unwrap();
    t.w("b.txt", "2");
    commit(&t.r, &["b.txt".into()], "better", true).unwrap();
    assert_eq!(t.st().unpushed, 1);
    assert_eq!(last_message(&t.r).unwrap(), "better");
    // With no files chosen, only the message changes and staged work stays staged.
    t.w("a.txt", "3");
    t.run(&["add", "a.txt"]);
    commit(&t.r, &[], "best", true).unwrap();
    assert_eq!(t.kinds(), vec![("a.txt".into(), Kind::Modified)]);
}

#[test]
fn push_never_targets_a_differently_named_upstream() {
    let t = setup();
    let main = t.run(&["rev-parse", "origin/main"]);
    t.run(&["switch", "-q", "-c", "feature", "--track", "origin/main"]);
    t.w("a.txt", "2");
    t.commit(&["a.txt"], "m").unwrap();
    assert_eq!(t.st().push_target.as_deref(), Some("origin/feature"));
    push(&t.r).unwrap();
    fetch(&t.r).unwrap();
    assert_eq!(t.run(&["rev-parse", "origin/main"]), main);
    let s = t.st();
    assert_eq!((s.upstream.as_deref(), s.unpushed), (Some("origin/feature"), 0));
}

#[test]
fn other_branches_with_unpushed_work_are_listed() {
    let t = setup();
    switch(&t.r, "forgotten", SwitchMode::Create).unwrap();
    t.w("a.txt", "2");
    t.commit(&["a.txt"], "m").unwrap();
    switch(&t.r, "main", SwitchMode::Local).unwrap();
    let s = t.st();
    assert_eq!((s.unpushed, s.other_unpushed), (0, vec!["forgotten".to_string()]));
    assert_eq!(branches(&t.r).unwrap().len(), 3);
    assert!(switch(&t.r, "--detach", SwitchMode::Local).is_err());
}

#[test]
fn pull_modes() {
    let t = setup();
    t.remote_change("a.txt", "remote\n");
    fetch(&t.r).unwrap();
    assert_eq!(t.st().behind, 1);
    pull(&t.r, false).unwrap();
    assert_eq!(fs::read_to_string(t.r.join("a.txt")).unwrap(), "remote\n");
}

#[test]
fn conflicting_rebase_is_rolled_back() {
    let t = setup();
    t.remote_change("a.txt", "remote\n");
    t.w("a.txt", "local\n");
    t.commit(&["a.txt"], "local").unwrap();
    assert!(pull(&t.r, false).is_err());
    assert_eq!(pull(&t.r, true).unwrap_err(), "@conflict");
    assert_eq!(t.st().operation.as_deref(), Some("rebase"));
    abort(&t.r).unwrap();
    let s = t.st();
    assert_eq!((s.operation, s.unpushed, s.behind), (None, 1, 1));
    assert_eq!(fs::read_to_string(t.r.join("a.txt")).unwrap(), "local\n");
}

#[test]
fn merge_conflict_needs_resolving_and_all_files() {
    let t = setup();
    t.remote_change("a.txt", "remote\n");
    t.w("a.txt", "local\n");
    t.commit(&["a.txt"], "local").unwrap();
    fetch(&t.r).unwrap();
    assert!(git(&t.r, &["merge", "origin/main"]).is_err());
    assert_eq!(t.kinds(), vec![("a.txt".into(), Kind::Conflict)]);
    assert!(discard(&t.r, &["a.txt".into()]).is_err());
    assert!(t.commit(&["a.txt"], "merge").unwrap_err().contains("@markers:a.txt"));
    t.w("a.txt", "both\n");
    t.w("b.txt", "x");
    assert!(t.commit(&["a.txt"], "merge").unwrap_err().contains("@all_files"));
    t.commit(&["a.txt", "b.txt"], "merge").unwrap();
    let s = t.st();
    assert_eq!((s.operation, s.changes.len(), s.behind), (None, 0, 0));
}

#[test]
fn discard_restores_tracked_files_only_where_asked() {
    let t = setup();
    t.w("a.txt", "2");
    t.w("b.txt", "2");
    t.run(&["add", "a.txt"]);
    discard(&t.r, &["a.txt".into()]).unwrap();
    assert_eq!(fs::read_to_string(t.r.join("a.txt")).unwrap(), "one\n");
    assert_eq!(t.kinds(), vec![("b.txt".into(), Kind::Modified)]);
}

#[test]
fn binary_and_large_files_have_a_note() {
    let t = setup();
    fs::write(t.r.join("bin"), [0u8, 1, 2]).unwrap();
    fs::write(t.r.join("big"), vec![b'a'; 3 * 1024 * 1024]).unwrap();
    assert!(worktree_pair(&t.r, "bin", None).unwrap().note.unwrap().contains("@binary"));
    assert!(worktree_pair(&t.r, "big", None).unwrap().note.unwrap().contains("@large"));
}

/// A feature branch that is pushed, while main got two commits from someone else.
fn feature_behind_main(t: &T, file: &str) {
    switch(&t.r, "IB-1", SwitchMode::Create).unwrap();
    t.w("a.txt", "feature\n");
    t.commit(&["a.txt"], "feature").unwrap();
    push(&t.r).unwrap();
    t.remote_change(file, "main\n");
    let o = t.base.join("other");
    fs::write(o.join("more.txt"), "x").unwrap();
    git(&o, &["add", "."]).unwrap();
    git(&o, &["commit", "-qm", "second"]).unwrap();
    git(&o, &["push", "-q"]).unwrap();
}

#[test]
fn pull_another_branch_into_the_current_one() {
    let t = setup();
    feature_behind_main(&t, "b.txt");
    t.run(&["config", "pull.ff", "only"]);
    pull_from(&t.r, "origin", "main", PullMode::Merge).unwrap();
    assert_eq!(fs::read_to_string(t.r.join("b.txt")).unwrap(), "main\n");
    let s = t.st();
    // Two commits from main and the merge would be sent, but only the merge is ours.
    assert_eq!((s.branch.as_deref(), s.ahead, s.unpushed, s.can_amend), (Some("IB-1"), 3, 1, true));
    assert_eq!(unpushed(&t.r).unwrap().len(), 1);
    assert_eq!(s.push_target.as_deref(), Some("origin/IB-1"));
    assert!(pull_from(&t.r, "origin", "--upload-pack=x", PullMode::Merge).is_err());
    assert!(pull_from(&t.r, "ext::x", "main", PullMode::Merge).is_err());
}

#[test]
fn conflicting_merge_can_be_aborted_or_finished() {
    let t = setup();
    feature_behind_main(&t, "a.txt");
    let pull = || pull_from(&t.r, "origin", "main", PullMode::Merge).unwrap_err();
    assert_eq!(pull(), "@conflict");
    assert_eq!(t.st().operation.as_deref(), Some("merge"));
    assert_eq!(pull(), "@operation");
    abort(&t.r).unwrap();
    assert_eq!((t.st().operation, t.st().changes.len()), (None, 0));

    pull();
    assert!(merge_message(&t.r).unwrap().starts_with("Merge branch 'main'"));
    t.w("a.txt", "both\n");
    t.w("notes.txt", "mine");
    let all: Vec<String> =
        t.st().changes.into_iter().filter(|c| c.kind != Kind::Untracked).map(|c| c.path).collect();
    commit(&t.r, &all, &merge_message(&t.r).unwrap(), false).unwrap();
    assert_eq!((t.st().operation, t.st().unpushed), (None, 1));
    assert_eq!(t.kinds(), vec![("notes.txt".into(), Kind::Untracked)]);
}

#[test]
fn fast_forwarded_commits_of_others_cannot_be_amended() {
    let t = setup();
    switch(&t.r, "IB-2", SwitchMode::Create).unwrap();
    push(&t.r).unwrap();
    t.remote_change("a.txt", "main\n");
    pull_from(&t.r, "origin", "main", PullMode::Ff).unwrap();
    let s = t.st();
    assert_eq!((s.unpushed, s.can_amend), (1, false));
    assert_eq!(commit(&t.r, &[], "x", true).unwrap_err(), "@amend_pushed");
}

#[test]
fn log_shows_all_branches_and_filters() {
    use crate::log::{containing, log, Query};
    let t = setup();
    feature_behind_main(&t, "b.txt");
    fetch(&t.r).unwrap();
    let q = |rev: Option<&str>, text: &str, author: &str| Query {
        rev: rev.map(Into::into), text: text.into(), author: author.into(), skip: 0, limit: 50,
    };
    let subjects = |q: &Query| log(&t.r, q).unwrap().into_iter().map(|e| e.subject).collect::<Vec<_>>();
    assert_eq!(subjects(&q(None, "", "")).len(), 4);
    assert_eq!(subjects(&q(Some("refs/heads/IB-1"), "", "")), ["feature", "init"]);
    assert_eq!(subjects(&q(None, "FEAT", "")), ["feature"]);
    assert!(subjects(&q(None, "", "nobody")).is_empty());
    assert!(log(&t.r, &q(Some("--output=x"), "", "")).is_err());

    pull_from(&t.r, "origin", "main", PullMode::Merge).unwrap();
    let all = log(&t.r, &q(None, "", "")).unwrap();
    assert_eq!(all[0].parents.len(), 2);
    assert!(all[0].refs.contains(&"HEAD".to_string()) && all[0].refs.contains(&"refs/heads/IB-1".to_string()));
    assert_eq!(log(&t.r, &q(None, &all[1].hash[..8], "")).unwrap()[0].hash, all[1].hash);
    assert_eq!(containing(&t.r, &all[0].hash).unwrap(), ["IB-1"]);

    let b = branches(&t.r).unwrap();
    let find = |n: &str| b.iter().find(|b| b.name == n).map(|b| (b.ahead, b.behind)).unwrap();
    assert_eq!((find("main"), find("IB-1")), ((0, 2), (3, 0)));

    let empty = tempfile::tempdir().unwrap();
    git(empty.path(), &["init", "-q"]).unwrap();
    assert!(log(empty.path(), &q(None, "", "")).unwrap().is_empty());
}

#[test]
fn https_without_a_saved_sign_in_is_explained() {
    use std::io::{Read, Write};
    let t = setup();
    let server = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let host = server.local_addr().unwrap().to_string();
    std::thread::spawn(move || {
        for s in server.incoming() {
            let mut s = s.unwrap();
            let _ = s.read(&mut [0; 4096]);
            let _ = s.write_all(b"HTTP/1.1 401 Unauthorized\r\nWWW-Authenticate: Basic realm=\"x\"\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
        }
    });
    t.run(&["config", "http.proxy", ""]);
    t.run(&["config", "credential.helper", ""]);
    for user in ["", "me@"] {
        t.run(&["remote", "set-url", "origin", &format!("http://{user}{host}/x.git")]);
        assert_eq!(fetch(&t.r).unwrap_err(), format!("@login:{host}"));
    }
}
