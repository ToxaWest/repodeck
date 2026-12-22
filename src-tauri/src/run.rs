use std::{
    ffi::OsStr,
    io::{Read, Write},
    path::Path,
    process::{Child, Command, ExitStatus, Stdio},
    sync::OnceLock,
    thread,
    time::{Duration, Instant},
};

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

/// Waits for the end of a process, or gives None when the time is over. It asks again and again
/// instead of waiting for SIGCHLD: GLib takes that signal over when GTK starts a process.
fn wait(child: &mut Child, timeout: Duration) -> std::io::Result<Option<ExitStatus>> {
    let start = Instant::now();
    let mut pause = Duration::from_millis(1);
    loop {
        let status = child.try_wait()?;
        if status.is_some() || start.elapsed() >= timeout {
            return Ok(status);
        }
        thread::sleep(pause);
        pause = (pause * 2).min(Duration::from_millis(20));
    }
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
    match wait(&mut child, timeout).map_err(|e| e.to_string())? {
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

/// Shows the folder in the file manager.
pub fn open_folder(repo: &Path) -> Result<(), String> {
    let mut c = command(if cfg!(target_os = "macos") { "open" } else { "xdg-open" });
    c.arg(repo).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    let mut child = c.spawn().map_err(|_| "@open")?;
    // A launcher that is still running after a moment has opened the folder.
    match wait(&mut child, Duration::from_secs(3)) {
        Ok(Some(s)) if !s.success() => return Err("@open".into()),
        Ok(Some(_)) => {}
        _ => {
            thread::spawn(move || child.wait());
        }
    }
    Ok(())
}

/// Opens the folder of a file with the file selected. False when there is nothing that can do it.
pub fn show_in_folder(path: &Path) -> bool {
    let mut c;
    if cfg!(target_os = "macos") {
        c = command("open");
        c.arg("-R").arg(path);
    } else {
        // The common interface of Dolphin, Nautilus, Nemo and others.
        c = command("dbus-send");
        c.args(["--session", "--print-reply", "--reply-timeout=10000", "--dest=org.freedesktop.FileManager1", "/org/freedesktop/FileManager1"]);
        c.args(["org.freedesktop.FileManager1.ShowItems", &format!("array:string:{}", file_uri(path)), "string:"]);
    }
    exec(c, None, Duration::from_secs(12)).is_ok_and(|o| o.ok)
}

fn file_uri(path: &Path) -> String {
    let mut out = String::from("file://");
    for b in path.as_os_str().as_encoded_bytes() {
        match b {
            b'/' | b'-' | b'_' | b'.' | b'~' | b'0'..=b'9' | b'a'..=b'z' | b'A'..=b'Z' => out.push(*b as char),
            _ => out += &format!("%{b:02X}"),
        }
    }
    out
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;

    fn sh(script: &str, secs: u64) -> Result<Output, String> {
        let mut c = Command::new("sh");
        c.args(["-c", script]);
        exec(c, None, Duration::from_secs(secs))
    }

    /// GLib installs its own SIGCHLD handler when GTK starts a process.
    #[test]
    fn notices_the_end_when_something_else_handles_sigchld() {
        assert!(sh("sleep 0.1", 5).unwrap().ok);
        unsafe { libc::signal(libc::SIGCHLD, libc::SIG_DFL) };
        let start = Instant::now();
        let o = sh("sleep 0.2; echo done; exit 3", 5).unwrap();
        assert!(!o.ok && o.stdout == b"done\n");
        assert!(start.elapsed() < Duration::from_secs(2));
    }

    #[test]
    fn escapes_what_dbus_send_would_split() {
        assert_eq!(file_uri(Path::new("/a b/ї,1.ts")), "file:///a%20b/%D1%97%2C1.ts");
    }

    #[test]
    fn stops_a_command_that_hangs() {
        assert_eq!(sh("exec sleep 30", 1).err().unwrap(), "@timeout:1");
    }
}
