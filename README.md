# RepoDeck

Finds the Git repositories in the folders you choose and shows what is not committed or not pushed.
It covers the everyday Git work that otherwise needs an IDE: review and edit the diff, revert single changes or lines, commit, push, pull from any branch,
take or drop every change of a merge in three panes, browse the log, merge, rebase, cherry-pick, revert and stash, see the history and blame of a file, browse the project and search its text. macOS (Apple Silicon and Intel) and Linux. English and Ukrainian.

Built with Tauri 2, React, TypeScript and Monaco. It runs the system `git`, so your SSH keys, credential helpers and hooks apply.

## Development

Needs Node 22+, Rust and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/).

```sh
npm install
npm run tauri dev                    # run
(cd src-tauri && cargo test)         # tests against real temporary repositories
npm run tauri build                  # bundle for the current machine
```

GitHub Actions builds one universal `.dmg` and an `.AppImage` for every push to `main`.
To release, set the version in `package.json`, `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json`, then either publish a release with a new tag
such as `v0.1.0` on GitHub, or push the tag to get a draft release. The files are attached when the build ends.

## Installing

Download the file for your system from [Releases](https://github.com/ToxaWest/repodeck/releases).

**macOS:** the app is not notarized by Apple. If macOS blocks a downloaded copy, run
`xattr -dr com.apple.quarantine /Applications/RepoDeck.app` once.

**Linux:** `chmod +x RepoDeck*.AppImage`, then run it. On Arch install `fuse2`, or start it with `--appimage-extract-and-run`.
If the window stays blank, try `WEBKIT_DISABLE_DMABUF_RENDERER=1`.
