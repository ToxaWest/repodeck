//! Per-project configuration: remotes, commit author, SSH key, and `git init`.
use crate::git::{git, ok, Res};
use serde::{Deserialize, Serialize};
use std::{fs, path::Path};

fn get(repo: &Path, scope: &[&str], key: &str) -> Option<String> {
    let mut a = vec!["config"];
    a.extend(scope);
    a.extend(["--get", key]);
    git(repo, &a).ok().map(|s| s.trim_end_matches('\n').to_owned()).filter(|s| !s.is_empty())
}

fn set(repo: &Path, key: &str, value: Option<&str>) -> Res<()> {
    match value.map(str::trim).filter(|v| !v.is_empty()) {
        Some(v) => git(repo, &["config", "--local", key, v]).map(|_| ()),
        None if get(repo, &["--local"], key).is_some() => {
            git(repo, &["config", "--local", "--unset-all", key]).map(|_| ())
        }
        None => Ok(()),
    }
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Remote {
    pub name: String,
    pub url: String,
}

pub fn remotes(repo: &Path) -> Res<Vec<Remote>> {
    Ok(git(repo, &["remote"])?
        .lines()
        .map(|n| Remote {
            name: n.into(),
            url: get(repo, &["--local"], &format!("remote.{n}.url")).unwrap_or_default(),
        })
        .collect())
}

/// Adds a remote, or renames and re-points `old`.
pub fn save_remote(repo: &Path, old: Option<&str>, name: &str, url: &str) -> Res<()> {
    let (name, url) = (name.trim(), url.trim());
    if name.starts_with('-') || !ok(repo, &["check-ref-format", &format!("refs/remotes/{name}/x")]) {
        return Err("@remote_name".into());
    }
    if url.is_empty() || url.starts_with('-') {
        return Err("@remote_url".into());
    }
    let Some(old) = old else {
        return git(repo, &["remote", "add", name, url]).map(|_| ());
    };
    if old != name {
        git(repo, &["remote", "rename", old, name])?;
    }
    git(repo, &["remote", "set-url", name, url]).map(|_| ())
}

pub fn remove_remote(repo: &Path, name: &str) -> Res<()> {
    git(repo, &["remote", "remove", name]).map(|_| ())
}

#[derive(Serialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct Identity {
    /// What a commit made now would use, wherever it is configured.
    pub name: Option<String>,
    pub email: Option<String>,
    /// Set for this repository only.
    pub own: bool,
    pub ssh_key: Option<String>,
    /// core.sshCommand was written by hand, so the app leaves it alone.
    pub custom_ssh: bool,
}

const SSH_HEAD: &str = "ssh -i '";
const SSH_TAIL: &str = "' -o IdentitiesOnly=yes";

pub fn identity(repo: &Path) -> Identity {
    let ssh = get(repo, &["--local"], "core.sshCommand");
    let key = ssh
        .as_deref()
        .and_then(|s| s.strip_prefix(SSH_HEAD)?.strip_suffix(SSH_TAIL))
        .map(|s| s.replace("'\\''", "'"));
    Identity {
        name: get(repo, &[], "user.name"),
        email: get(repo, &[], "user.email"),
        own: get(repo, &["--local"], "user.name").is_some() || get(repo, &["--local"], "user.email").is_some(),
        custom_ssh: ssh.is_some() && key.is_none(),
        ssh_key: key,
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewIdentity {
    pub name: Option<String>,
    pub email: Option<String>,
    pub ssh_key: Option<String>,
}

/// Empty values go back to the user's general Git settings.
pub fn set_identity(repo: &Path, id: &NewIdentity) -> Res<()> {
    let key = id.ssh_key.as_deref().filter(|k| !k.is_empty());
    if key.is_some_and(|k| !Path::new(k).is_file()) {
        return Err("@ssh_key".into());
    }
    set(repo, "user.name", id.name.as_deref())?;
    set(repo, "user.email", id.email.as_deref())?;
    if key.is_none() && identity(repo).custom_ssh {
        return Ok(());
    }
    let cmd = key.map(|k| format!("{SSH_HEAD}{}{SSH_TAIL}", k.replace('\'', "'\\''")));
    set(repo, "core.sshCommand", cmd.as_deref())
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct InitCheck {
    pub is_repo: bool,
    /// Root of the repository this folder already belongs to.
    pub parent: Option<String>,
    pub has_gitignore: bool,
}

pub fn check_init(dir: &Path) -> InitCheck {
    let parent = git(dir, &["rev-parse", "--show-toplevel"]).ok().map(|s| s.trim_end().to_owned());
    InitCheck {
        is_repo: dir.join(".git").exists(),
        parent,
        has_gitignore: dir.join(".gitignore").exists(),
    }
}

const GITIGNORE: &str = "node_modules/\ndist/\nbuild/\ntarget/\ncoverage/\n\n.env\n.env.*\n!.env.example\n\n*.log\n.DS_Store\n.idea/\n";

pub fn init(dir: &Path, gitignore: bool, remote: Option<&str>) -> Res<()> {
    if dir.join(".git").exists() {
        return Err("@already_repo".into());
    }
    git(dir, &["init", "-b", "main"])?;
    let ignore = dir.join(".gitignore");
    if gitignore && !ignore.exists() {
        fs::write(ignore, GITIGNORE).map_err(|e| e.to_string())?;
    }
    match remote.filter(|u| !u.trim().is_empty()) {
        Some(url) => save_remote(dir, None, "origin", url),
        None => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::git::{fetch, push, status};

    fn sample() -> (tempfile::TempDir, std::path::PathBuf) {
        let t = tempfile::tempdir().unwrap();
        let r = t.path().join("my project");
        fs::create_dir_all(r.join("node_modules")).unwrap();
        fs::write(r.join("node_modules/x.js"), "x").unwrap();
        fs::write(r.join(".env"), "SECRET=1").unwrap();
        fs::write(r.join("a.js"), "x").unwrap();
        (t, r)
    }

    #[test]
    fn init_ignores_dependencies_and_secrets() {
        let (_t, r) = sample();
        assert!(!check_init(&r).is_repo);
        init(&r, true, None).unwrap();
        let mut p: Vec<_> = status(&r).unwrap().changes.into_iter().map(|c| c.path).collect();
        p.sort();
        assert_eq!(p, [".gitignore", "a.js"]);
        assert_eq!(init(&r, true, None).unwrap_err(), "@already_repo");
        fs::create_dir(r.join("sub")).unwrap();
        assert!(check_init(&r.join("sub")).parent.unwrap().ends_with("my project"));
    }

    #[test]
    fn identity_is_per_project_and_can_be_cleared() {
        let (t, r) = sample();
        init(&r, true, None).unwrap();
        let before = identity(&r);
        let key = t.path().join("it's a key");
        fs::write(&key, "").unwrap();
        let some = |s: &str| Some(s.to_owned());
        let id = NewIdentity { name: some("Work Me"), email: some("me@work.example"), ssh_key: key.to_str().map(Into::into) };
        set_identity(&r, &id).unwrap();
        let i = identity(&r);
        assert_eq!((i.email.as_deref(), i.own, i.custom_ssh), (Some("me@work.example"), true, false));
        assert_eq!(i.ssh_key.as_deref(), key.to_str());
        crate::git::commit(&r, &["a.js".into()], "m", false).unwrap();
        assert_eq!(git(&r, &["log", "-1", "--format=%an <%ae>"]).unwrap().trim(), "Work Me <me@work.example>");

        set_identity(&r, &NewIdentity { name: None, email: None, ssh_key: None }).unwrap();
        let i = identity(&r);
        assert_eq!((i.name, i.own, i.ssh_key), (before.name, false, None));

        git(&r, &["config", "core.sshCommand", "ssh -v"]).unwrap();
        set_identity(&r, &NewIdentity { name: None, email: None, ssh_key: None }).unwrap();
        assert!(identity(&r).custom_ssh);
        assert!(set_identity(&r, &NewIdentity { name: None, email: None, ssh_key: some("/nope") }).is_err());
    }

    #[test]
    fn changing_the_url_makes_commits_unpushed_again() {
        let (t, r) = sample();
        let bare = |n: &str| {
            git(t.path(), &["init", "-q", "--bare", n]).unwrap();
            t.path().join(n).to_str().unwrap().to_owned()
        };
        let (one, two) = (bare("one.git"), bare("two.git"));
        init(&r, true, Some(&one)).unwrap();
        set_identity(&r, &NewIdentity { name: Some("T".into()), email: Some("t@example.com".into()), ssh_key: None }).unwrap();
        crate::git::commit(&r, &["a.js".into()], "m", false).unwrap();
        push(&r).unwrap();
        assert_eq!(status(&r).unwrap().unpushed, 0);

        save_remote(&r, Some("origin"), "origin", &two).unwrap();
        fetch(&r).unwrap();
        assert_eq!(status(&r).unwrap().unpushed, 1);
        push(&r).unwrap();
        assert_eq!(status(&r).unwrap().unpushed, 0);

        save_remote(&r, Some("origin"), "backup", &two).unwrap();
        assert_eq!(remotes(&r).unwrap(), [Remote { name: "backup".into(), url: two }]);
        assert!(save_remote(&r, None, "bad name", "x").is_err());
        assert!(save_remote(&r, None, "ok", "--upload-pack=x").is_err());
        remove_remote(&r, "backup").unwrap();
        assert!(remotes(&r).unwrap().is_empty());
    }
}
