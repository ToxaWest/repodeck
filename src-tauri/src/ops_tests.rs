use super::*;
use crate::git::{abort, commit, push, status};

struct T(tempfile::TempDir, PathBuf);
impl T {
    /// main has "one"; branch "feature" has "feature" in the same line; main then gets "main".
    fn new() -> T {
        let d = tempfile::tempdir().unwrap();
        let r = d.path().join("w");
        git(d.path(), &["init", "-q", "--bare", "-b", "main", "r.git"]).unwrap();
        git(d.path(), &["clone", "-q", "r.git", "w"]).unwrap();
        for (k, v) in [("user.name", "T"), ("user.email", "t@example.com"), ("commit.gpgsign", "false")] {
            git(&r, &["config", k, v]).unwrap();
        }
        let t = T(d, r);
        t.save("a.txt", "one\n", "init");
        push(&t.1).unwrap();
        t.g(&["switch", "-q", "-c", "feature"]);
        t.save("a.txt", "feature\n", "feature");
        t.g(&["switch", "-q", "main"]);
        t
    }
    fn g(&self, a: &[&str]) -> String {
        git(&self.1, a).unwrap().trim().to_owned()
    }
    fn w(&self, p: &str, s: &str) {
        fs::write(self.1.join(p), s).unwrap();
    }
    fn read(&self, p: &str) -> String {
        fs::read_to_string(self.1.join(p)).unwrap()
    }
    fn save(&self, p: &str, s: &str, m: &str) {
        self.w(p, s);
        commit(&self.1, &[p.into()], m, false).unwrap();
    }
    fn op(&self, op: Op) -> Res<()> {
        run(&self.1, &op)
    }
    fn state(&self) -> Option<String> {
        status(&self.1).unwrap().operation
    }
}
fn s(x: &str) -> String {
    x.into()
}

#[test]
fn merge_conflict_is_resolved_in_the_app() {
    let t = T::new();
    t.save("a.txt", "main\n", "main");
    assert_eq!(t.op(Op::Merge { branch: s("feature") }).unwrap_err(), "@conflict");
    assert_eq!(t.op(Op::Continue).unwrap_err(), "@unresolved");
    let c = conflict(&t.1, "a.txt").unwrap();
    assert_eq!((c.ours.as_deref(), c.theirs.as_deref(), c.text), (Some("main\n"), Some("feature\n"), true));
    assert!(c.merged.contains("<<<<<<<"));
    resolve(&t.1, "a.txt", Side::Text, Some("both\n")).unwrap();
    assert_eq!(resolve(&t.1, "a.txt", Side::Ours, None).unwrap_err(), "@stale");
    t.op(Op::Continue).unwrap();
    assert_eq!((t.state(), t.read("a.txt")), (None, s("both\n")));
}

#[test]
fn a_side_that_deleted_the_file_can_be_taken() {
    let t = T::new();
    t.g(&["rm", "-q", "a.txt"]);
    t.g(&["commit", "-qm", "delete"]);
    assert!(t.op(Op::Merge { branch: s("feature") }).is_err());
    assert_eq!(conflict(&t.1, "a.txt").unwrap().ours, None);
    resolve(&t.1, "a.txt", Side::Ours, None).unwrap();
    t.op(Op::Continue).unwrap();
    assert!(!t.1.join("a.txt").exists() && t.state().is_none());
}

#[test]
fn rebase_keeps_the_author_and_can_be_aborted() {
    let t = T::new();
    t.save("a.txt", "main\n", "main");
    t.g(&["switch", "-q", "feature"]);
    t.g(&["commit", "-q", "--amend", "--no-edit", "--author=Other <o@example.com>"]);
    let before = t.g(&["rev-parse", "HEAD"]);
    assert_eq!(t.op(Op::Rebase { branch: s("main") }).unwrap_err(), "@conflict");
    abort(&t.1).unwrap();
    assert_eq!(t.g(&["rev-parse", "HEAD"]), before);
    assert!(t.op(Op::Rebase { branch: s("main") }).is_err());
    resolve(&t.1, "a.txt", Side::Theirs, None).unwrap();
    assert_eq!(commit(&t.1, &[s("a.txt")], "x", false).unwrap_err(), "@use_continue");
    t.op(Op::Continue).unwrap();
    assert_eq!((t.state(), t.read("a.txt")), (None, s("feature\n")));
    assert_eq!(t.g(&["log", "-1", "--format=%an %s"]), "Other feature");
}

#[test]
fn cherry_pick_revert_and_reset() {
    let t = T::new();
    let hash = t.g(&["rev-parse", "feature"]);
    t.save("z.txt", "z", "z");
    t.op(Op::CherryPick { hash }).unwrap();
    assert_eq!(t.read("a.txt"), "feature\n");
    t.op(Op::Revert { hash: t.g(&["rev-parse", "HEAD"]) }).unwrap();
    assert_eq!(t.read("a.txt"), "one\n");
    // Undoing commits softly keeps their changes.
    t.op(Op::Reset { hash: t.g(&["rev-parse", "HEAD~1"]), keep_changes: true }).unwrap();
    assert_eq!((t.read("a.txt"), status(&t.1).unwrap().changes.len()), (s("one\n"), 1));
    // The other kind does not destroy uncommitted work either.
    t.w("a.txt", "precious");
    let _ = t.op(Op::Reset { hash: t.g(&["rev-parse", "HEAD~1"]), keep_changes: false });
    assert_eq!(t.read("a.txt"), "precious");
}

#[test]
fn branches_are_not_lost_by_accident() {
    let t = T::new();
    assert_eq!(t.op(Op::DeleteBranch { name: s("feature"), force: false }).unwrap_err(), "@unmerged_branch");
    t.op(Op::RenameBranch { old: s("feature"), name: s("IB-1") }).unwrap();
    t.op(Op::DeleteBranch { name: s("IB-1"), force: true }).unwrap();
    assert_eq!(t.g(&["branch", "--format=%(refname:short)"]), "main");
    assert!(t.op(Op::DeleteBranch { name: s("-D"), force: true }).is_err());
}

#[test]
fn update_a_branch_without_checkout() {
    let t = T::new();
    t.save("b.txt", "b", "b");
    push(&t.1).unwrap();
    t.g(&["switch", "-q", "feature"]);
    t.g(&["branch", "-f", "main", "main~1"]);
    t.op(Op::UpdateBranch { name: s("main") }).unwrap();
    assert_eq!(t.g(&["rev-parse", "main"]), t.g(&["rev-parse", "origin/main"]));
    assert_eq!(t.op(Op::UpdateBranch { name: s("feature") }).unwrap_err(), "@no_upstream");
}

#[test]
fn stash_includes_new_files_and_is_found_by_hash() {
    let t = T::new();
    t.w("new.txt", "n");
    t.op(Op::Stash { message: s("first") }).unwrap();
    t.w("a.txt", "2");
    t.op(Op::Stash { message: String::new() }).unwrap();
    assert!(status(&t.1).unwrap().changes.is_empty());
    let l = stashes(&t.1).unwrap();
    assert!(l.len() == 2 && l[1].subject.ends_with("first"));
    t.op(Op::StashPop { hash: l[1].hash.clone() }).unwrap();
    assert_eq!(t.read("new.txt"), "n");
    t.op(Op::StashDrop { hash: l[0].hash.clone() }).unwrap();
    assert!(stashes(&t.1).unwrap().is_empty());
}

#[test]
fn force_push_does_not_erase_unseen_commits() {
    let t = T::new();
    t.save("b.txt", "b", "b");
    push(&t.1).unwrap();
    t.g(&["commit", "-q", "--amend", "-m", "better"]);
    assert!(push(&t.1).is_err());
    t.op(Op::ForcePush).unwrap();
    // Someone else pushes, and this clone has not fetched it.
    git(t.0.path(), &["clone", "-q", "r.git", "o"]).unwrap();
    let o = t.0.path().join("o");
    git(&o, &["-c", "user.name=O", "-c", "user.email=o@example.com", "commit", "-q", "--allow-empty", "-m", "theirs"]).unwrap();
    git(&o, &["push", "-q"]).unwrap();
    t.g(&["commit", "-q", "--amend", "-m", "again"]);
    assert!(t.op(Op::ForcePush).is_err());
}

#[test]
fn edits_do_not_overwrite_other_writers_or_leave_the_project() {
    let t = T::new();
    save_file(&t.1, "a.txt", "one\n", "edited\n").unwrap();
    assert_eq!(save_file(&t.1, "a.txt", "one\n", "x").unwrap_err(), "@changed_on_disk");
    assert_eq!(t.read("a.txt"), "edited\n");
    for p in ["../x", "/etc/hosts", ".git/config"] {
        assert_eq!(save_file(&t.1, p, "", "x").unwrap_err(), "@not_editable");
    }
    let editable = |b: &[u8]| {
        fs::write(t.1.join("a.txt"), b).unwrap();
        crate::git::worktree_pair(&t.1, "a.txt", None).unwrap().editable
    };
    assert!(editable(b"a\r\nb\r\n") && !editable(b"a\r\nb\n") && !editable(b"caf\xe9") && !editable(b"\xef\xbb\xbfa"));
}
