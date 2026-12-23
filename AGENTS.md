# RepoDeck

Desktop app (Tauri 2, React 19, TypeScript, Monaco) that finds all Git projects on a computer and covers the Git work people otherwise keep an IDE open for.
The user reviews and pushes code that AI agents write in a terminal. WebStorm's Git tools are the reference for how things should look and behave.

The user decided against an embedded terminal, AI features and checks before a push. Do not add them. Editing in the Files view is for small fixes: no completion, error checks, formatting or replacing across files.

## Commands

```sh
npm install
npm run tauri dev                 # run the app
npm run build                     # type check and build the frontend
(cd src-tauri && cargo test)      # backend tests, against real temporary repositories
```

Before you commit, `npm run build` and `cargo test` must pass. There are no frontend tests, so try UI changes in the running app.

## Branches and releases

- Work in `dev`. A push to `main`, a `v*` tag or a pull request starts the macOS and Linux builds.
- Do not push to `main`, open pull requests or publish releases until the user asks for it.
- The version is in `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock` and `src-tauri/tauri.conf.json`. Change all five together, and describe the version in `CHANGELOG.md`.
- The build of a new version on `main` prepares a draft release with that description. The user publishes it.

## Backend: `src-tauri/src`

| File | |
|---|---|
| `main.rs` | Tauri commands. Thin: each one calls a module in a background thread |
| `run.rs` | Starts processes: environment, timeouts |
| `scan.rs` | Finds repositories |
| `git.rs` | Status, diff, commit, fetch, pull, push, branches |
| `ops.rs` | Merge, rebase, cherry-pick, stash, conflicts, saving an edited file |
| `log.rs`, `history.rs` | The log; file history, blame, restoring a version |
| `files.rs`, `image.rs`, `ignore.rs` | File list, text search, creating, renaming and removing files; pictures; `.gitignore` rules |
| `setup.rs` | Remotes, author and SSH key, new repositories |

- Everything goes through the system `git`, so the user's keys, hooks and settings apply. Do not add a Git library.
- Start processes only with the helpers in `run.rs`. They take `PATH` from the login shell, clean the AppImage environment and stop commands that hang.
- File names can hold spaces, line breaks and non-Latin letters: read Git output with `-z`, and put `--` before paths.
- Errors of our own are `@code` or `@code:argument`, with the text under `e_code` in `src/i18n.ts`. Git's own messages are passed on unchanged.
- Losing the user's work is the worst bug here. An action that can lose something asks first, new files go to the trash, a file changed on disk by another program is not overwritten, and force push uses a lease.
- A change in how Git is called needs a test with a real repository.

## Frontend: `src`

- `App.tsx` holds the state, the project list and the commit view. `LogView.tsx`, `FilesView.tsx` and `MergeTool.tsx` are the other large views. `api.ts` has the types and all backend calls.
- `merge3.ts`, `graph.ts`, `files.ts`, `blame.ts` and `conflicts.ts` are logic without React.
- Every text goes through `t()` and exists in both `en` and `uk` in `i18n.ts`. The type check fails if one is missing. In Ukrainian address the user as «ти» and do not assume their gender.
- Settings and panel sizes are kept with `useStored` (localStorage).
- The selected project is polled every 3 seconds. Status objects keep their identity when nothing changed, so do not replace them needlessly: that redraws the diff.
- A request can finish after the user has switched to another project or file. Ignore late answers, and keep view state per repository.
- Long lists of files use `Rows.tsx`, which draws only the visible rows. Projects can have 50,000 files.
- Editors save through `autosave.ts`. It keeps what is typed when the file is read again meanwhile, and never writes over a change made by another program.
- Monaco is used for highlighting, diff and editing only, without language services. Dispose editors and models.
- The app runs in WebKit on both systems, not in Chromium. For example, a flex or grid `button` on macOS does not stretch its content by itself.

## Style

Write the smallest change that solves the task, with few dependencies. Comments say why, not what.
Documentation, comments and commit messages are in English. Screenshots in `docs/` show made-up projects only, never real ones.
