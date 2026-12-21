use std::{
    collections::BTreeSet,
    fs,
    path::{Path, PathBuf},
};

const SKIP: &[&str] = &["node_modules", "bower_components", "vendor", "target", "__pycache__", "Pods"];

/// Finds repositories under `roots`. Hidden and dependency folders are skipped, symlinks are not
/// followed. A root itself is always entered, even when its own name would be skipped.
pub fn find_repos(roots: &[PathBuf], excluded: &[PathBuf]) -> Vec<PathBuf> {
    let home_library = std::env::var_os("HOME").map(|h| Path::new(&h).join("Library"));
    let mut found = BTreeSet::new();
    let mut visited = BTreeSet::new();
    let mut stack: Vec<PathBuf> = roots.to_vec();
    while let Some(dir) = stack.pop() {
        if excluded.contains(&dir) || !visited.insert(dir.clone()) {
            continue;
        }
        if is_repo(&dir) {
            found.insert(dir.clone());
        }
        let Ok(entries) = fs::read_dir(&dir) else { continue };
        for e in entries.flatten() {
            if !e.file_type().is_ok_and(|t| t.is_dir()) {
                continue;
            }
            let name = e.file_name();
            let name = name.to_string_lossy();
            let path = e.path();
            if name.starts_with('.')
                || SKIP.contains(&name.as_ref())
                || (cfg!(target_os = "macos") && home_library.as_ref() == Some(&path))
            {
                continue;
            }
            stack.push(path);
        }
    }
    found.into_iter().collect()
}

/// `.git` is a folder in a normal clone and a file in a linked worktree or a submodule.
/// Worktrees count as projects; submodules belong to their parent.
fn is_repo(dir: &Path) -> bool {
    let git = dir.join(".git");
    if git.is_dir() {
        return git.join("HEAD").exists();
    }
    fs::read_to_string(&git).is_ok_and(|s| s.starts_with("gitdir:") && s.contains("/worktrees/"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_nested_and_skips_dependencies() {
        let t = tempfile::tempdir().unwrap();
        for p in ["a", "a/nested", "a/node_modules/dep", ".hidden/x", "out/b"] {
            let g = t.path().join(p).join(".git");
            fs::create_dir_all(&g).unwrap();
            fs::write(g.join("HEAD"), "ref: refs/heads/main").unwrap();
        }
        let root = t.path().to_path_buf();
        let got = find_repos(&[root.clone(), root.join("a")], &[root.join("out")]);
        assert_eq!(got, vec![root.join("a"), root.join("a/nested")]);
    }
}
