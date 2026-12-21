use serde::Deserialize;
use std::{
    ffi::OsStr,
    io::{Read, Write},
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::OnceLock,
    thread,
    time::Duration,
};
use wait_timeout::ChildExt;

static PATH: OnceLock<String> = OnceLock::new();

/// Apps started from Finder or a desktop menu get a minimal PATH, so hooks would not find node,
/// Homebrew and so on. Ask the login shell for the real one.
pub fn init_env() {
    let current = std::env::var("PATH").unwrap_or_default();
    let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/sh".into());
    let mut cmd = Command::new(shell);
    cmd.args(["-ilc", "printf '\\n__RD__%s__RD__\\n' \"$(printenv PATH)\""]);
    clean_env(&mut cmd);
    let from_shell = exec(cmd, None, Duration::from_secs(5))
        .ok()
        .and_then(|o| String::from_utf8_lossy(&o.stdout).split("__RD__").nth(1).map(str::to_owned))
        .filter(|p| !p.is_empty());
    let _ = PATH.set(from_shell.unwrap_or(current));
}

/// An AppImage points library variables at its own bundled files, which breaks the system git,
/// ssh and editors. Children must not inherit them.
fn clean_env(cmd: &mut Command) {
    let Some(appdir) = std::env::var_os("APPDIR").filter(|_| cfg!(target_os = "linux")) else { return };
    let appdir = appdir.to_string_lossy().into_owned();
    for (k, v) in std::env::vars_os() {
        let v = v.to_string_lossy();
        if !v.contains(&appdir) && k != "LD_LIBRARY_PATH" && k != "LD_PRELOAD" {
            continue;
        }
        let kept: Vec<&str> = v.split(':').filter(|p| !p.is_empty() && !p.contains(&appdir)).collect();
        if kept.is_empty() || !v.contains(':') {
            cmd.env_remove(&k);
        } else {
            cmd.env(&k, kept.join(":"));
        }
    }
    for k in ["APPDIR", "APPIMAGE", "ARGV0", "OWD", "GDK_BACKEND"] {
        cmd.env_remove(k);
    }
}

pub fn command(program: impl AsRef<OsStr>) -> Command {
    let mut cmd = Command::new(program);
    clean_env(&mut cmd);
    if let Some(p) = PATH.get() {
        cmd.env("PATH", p);
    }
    cmd
}

pub struct Output {
    pub ok: bool,
    pub stdout: Vec<u8>,
    pub stderr: String,
}

pub fn exec(mut cmd: Command, stdin: Option<Vec<u8>>, timeout: Duration) -> Result<Output, String> {
    let mut child = cmd
        .stdin(if stdin.is_some() { Stdio::piped() } else { Stdio::null() })
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("{}: {e}", cmd.get_program().to_string_lossy()))?;
    if let (Some(data), Some(mut pipe)) = (stdin, child.stdin.take()) {
        thread::spawn(move || pipe.write_all(&data));
    }
    let read = |mut r: Box<dyn Read + Send>| {
        thread::spawn(move || {
            let mut b = Vec::new();
            let _ = r.read_to_end(&mut b);
            b
        })
    };
    let out = read(Box::new(child.stdout.take().unwrap()));
    let err = read(Box::new(child.stderr.take().unwrap()));
    match child.wait_timeout(timeout).map_err(|e| e.to_string())? {
        Some(status) => Ok(Output {
            ok: status.success(),
            stdout: out.join().unwrap_or_default(),
            stderr: String::from_utf8_lossy(&err.join().unwrap_or_default()).trim().to_owned(),
        }),
        None => {
            let _ = child.kill();
            let _ = child.wait();
            Err(format!("@timeout:{}", timeout.as_secs()))
        }
    }
}

#[derive(Deserialize, Clone, Copy)]
#[serde(rename_all = "lowercase")]
pub enum App {
    Webstorm,
    Files,
}

pub fn open_in(repo: &Path, app: App) -> Result<(), String> {
    let mac = cfg!(target_os = "macos");
    let mut attempts: Vec<Command> = vec![];
    let mut add = |program: PathBuf, args: &[&str]| {
        let mut c = command(program);
        c.args(args).arg(repo);
        attempts.push(c);
    };
    match app {
        App::Files => add(if mac { "open" } else { "xdg-open" }.into(), &[]),
        App::Webstorm if mac => {
            add("open".into(), &["-a", "WebStorm"]);
            add("webstorm".into(), &[]);
        }
        App::Webstorm => {
            add("webstorm".into(), &[]);
            add("webstorm.sh".into(), &[]);
            if let Some(h) = std::env::var_os("HOME") {
                add(Path::new(&h).join(".local/share/JetBrains/Toolbox/scripts/webstorm"), &[]);
            }
        }
    }
    for mut c in attempts {
        let Ok(mut child) = c.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn() else {
            continue;
        };
        // A launcher that is still running after a moment has opened the app.
        match child.wait_timeout(Duration::from_secs(3)) {
            Ok(Some(s)) if !s.success() => continue,
            Ok(Some(_)) => {}
            _ => {
                thread::spawn(move || child.wait());
            }
        }
        return Ok(());
    }
    Err(match app {
        App::Webstorm => "@no_webstorm".into(),
        App::Files => "@open".into(),
    })
}
