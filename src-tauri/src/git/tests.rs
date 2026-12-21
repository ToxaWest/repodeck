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
    fs::write(&h, "#!/bin/sh\necho lint failed >&2\nexit 1\n").unwrap();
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
    assert_eq!((s.unpushed, s.push_target), (1, None));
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
    assert!(pull(&t.r, true).unwrap_err().contains("@rebase_conflict"));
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
