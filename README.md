# RepoDeck

All your Git projects in one window, with the everyday Git work of an IDE and without the IDE.

![Reviewing a change before a commit](docs/commit.png)

## Why

If an AI agent in a terminal writes most of the code, what is left for you is to read the changes, fix or drop some of them, commit and push.
Keeping a full IDE open in every project for that costs gigabytes of memory, and it still does not show which of your projects have work you forgot to commit or push.

RepoDeck does that part. It finds the repositories in the folders you choose, shows what is not committed or not pushed in each of them,
and has the review, merge and history tools close at hand, laid out much like in JetBrains IDEs. It has no terminal, no code completion and no AI of its own.

macOS (Apple Silicon and Intel) and Linux. English and Ukrainian.

## What it does

**All projects at a glance**
- Finds repositories in the chosen folders. The "Need attention" list has only those with uncommitted or unpushed work.
- Fetches all projects at once, or every 15 minutes if you turn that on.
- Creates a repository in an existing folder, adds and changes remotes.
- A separate commit author and SSH key for each project.

**Review and commit**
- Side-by-side or inline diff that you can edit. Pictures are compared as pictures.
- Reverts one change with `»`, only the selected lines, or whole files.
- Commits the chosen files, amends, pushes. Force push first shows how many remote commits would disappear, and is refused if someone has pushed something you have not seen.
- Adds a file, a folder or an extension to `.gitignore` from the context menu.
- Stash.

**Merge conflicts**

Three panes: yours, the result, incoming. Every change can be taken or dropped, not only the conflicts, and the result can be edited by hand.

![Resolving a conflict in three panes](docs/merge.png)

**Log and branches**
- Commit graph with search by text, hash, author and branch.
- Pull from any branch with merge, rebase or fast-forward only.
- Merge, rebase, cherry-pick, revert, reset, and create, rename or delete branches.

![The log with the changes of a commit](docs/log.png)

**Files and history**
- Project tree, go to file by a part of its name, text search in the whole project.
- Simple editing that saves by itself, for a config or an `.env`. `.env` files are always shown, everything else that `.gitignore` hides on request.
- Create, rename, move to the trash, show in the file manager.
- History of a file across renames: compare any version with the current file or restore it.
- Blame, including the file as it was before a given commit.

![Searching text in a project](docs/search.png)

## Shortcuts

On Linux use Ctrl instead of Cmd.

| | |
|---|---|
| Cmd+1 | Hide or show the projects |
| Cmd+Shift+O | Go to file |
| Cmd+Shift+F | Search text in the project |
| Cmd+Enter | Commit, in the message field |
| Cmd+Alt+Z | Revert the change or the selected lines, in the diff |

## Installing

Download the file for your system from [Releases](https://github.com/ToxaWest/repodeck/releases).

**macOS:** the app is not notarized by Apple. If macOS blocks a downloaded copy, run
`xattr -dr com.apple.quarantine /Applications/RepoDeck.app` once.

**Linux:** `chmod +x RepoDeck*.AppImage`, then run it. On Arch install `fuse2`, or start it with `--appimage-extract-and-run`.
If the window stays blank, try `WEBKIT_DISABLE_DMABUF_RENDERER=1`.

## Development

Built with Tauri 2, React, TypeScript and Monaco. It runs the system `git`, so your SSH keys, credential helpers and hooks apply.
[AGENTS.md](AGENTS.md) describes how the code is organized and the rules for changing it.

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
