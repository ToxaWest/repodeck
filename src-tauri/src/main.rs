#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod files;
mod git;
mod history;
mod ignore;
mod image;
mod log;
mod ops;
mod run;
mod scan;
mod setup;

use git::{Branch, Commit, CommitFile, FilePair, Status};
use setup::{Identity, InitCheck, NewIdentity, Remote};
use std::path::PathBuf;

type Res<T> = Result<T, String>;

/// Git calls block, so they run off the UI thread.
async fn bg<T: Send + 'static>(f: impl FnOnce() -> Res<T> + Send + 'static) -> Res<T> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn scan(roots: Vec<PathBuf>, excluded: Vec<PathBuf>) -> Res<Vec<PathBuf>> {
    bg(move || Ok(scan::find_repos(&roots, &excluded))).await
}
#[tauri::command]
fn home_dir() -> Res<PathBuf> {
    std::env::var_os("HOME").map(PathBuf::from).ok_or_else(|| "@home".into())
}
#[tauri::command]
async fn status(repo: PathBuf) -> Res<Status> {
    bg(move || git::status(&repo)).await
}
#[tauri::command]
async fn unpushed(repo: PathBuf) -> Res<Vec<Commit>> {
    bg(move || git::unpushed(&repo)).await
}
#[tauri::command]
async fn commit_files(repo: PathBuf, hash: String) -> Res<Vec<CommitFile>> {
    bg(move || git::commit_files(&repo, &hash)).await
}
#[tauri::command]
async fn worktree_pair(repo: PathBuf, path: String, orig: Option<String>) -> Res<FilePair> {
    bg(move || git::worktree_pair(&repo, &path, orig.as_deref())).await
}
#[tauri::command]
async fn commit_pair(repo: PathBuf, hash: String, path: String, orig: Option<String>) -> Res<FilePair> {
    bg(move || git::commit_pair(&repo, &hash, &path, orig.as_deref())).await
}
#[tauri::command]
async fn commit(repo: PathBuf, paths: Vec<String>, message: String, amend: bool) -> Res<()> {
    bg(move || git::commit(&repo, &paths, &message, amend)).await
}
#[tauri::command]
async fn last_message(repo: PathBuf) -> Res<String> {
    bg(move || git::last_message(&repo)).await
}
#[tauri::command]
async fn discard(repo: PathBuf, paths: Vec<String>) -> Res<()> {
    bg(move || git::discard(&repo, &paths)).await
}
#[tauri::command]
async fn push(repo: PathBuf) -> Res<()> {
    bg(move || git::push(&repo)).await
}
#[tauri::command]
async fn fetch(repo: PathBuf) -> Res<()> {
    bg(move || git::fetch(&repo)).await
}
#[tauri::command]
async fn pull(repo: PathBuf, rebase: bool) -> Res<()> {
    bg(move || git::pull(&repo, rebase)).await
}
#[tauri::command]
async fn pull_from(repo: PathBuf, remote: String, branch: String, mode: git::PullMode) -> Res<()> {
    bg(move || git::pull_from(&repo, &remote, &branch, mode)).await
}
#[tauri::command]
async fn log_page(repo: PathBuf, query: log::Query) -> Res<Vec<log::Entry>> {
    bg(move || log::log(&repo, &query)).await
}
#[tauri::command]
async fn containing(repo: PathBuf, hash: String) -> Res<Vec<String>> {
    bg(move || log::containing(&repo, &hash)).await
}
#[tauri::command]
async fn run_op(repo: PathBuf, op: ops::Op) -> Res<()> {
    bg(move || ops::run(&repo, &op)).await
}
#[tauri::command]
async fn stashes(repo: PathBuf) -> Res<Vec<ops::Stash>> {
    bg(move || ops::stashes(&repo)).await
}
#[tauri::command]
async fn conflict(repo: PathBuf, path: String) -> Res<ops::Conflict> {
    bg(move || ops::conflict(&repo, &path)).await
}
#[tauri::command]
async fn resolve(repo: PathBuf, path: String, side: ops::Side, text: Option<String>) -> Res<()> {
    bg(move || ops::resolve(&repo, &path, side, text.as_deref())).await
}
#[tauri::command]
async fn save_file(repo: PathBuf, path: String, before: String, text: String) -> Res<()> {
    bg(move || ops::save_file(&repo, &path, &before, &text)).await
}
#[tauri::command]
async fn versions(repo: PathBuf, path: String, rev: Option<String>) -> Res<Vec<history::Version>> {
    bg(move || history::versions(&repo, &path, rev.as_deref())).await
}
#[tauri::command]
async fn version_pair(repo: PathBuf, hash: String, old: String, path: String) -> Res<FilePair> {
    bg(move || history::version_pair(&repo, &hash, &old, &path)).await
}
#[tauri::command]
async fn list_files(repo: PathBuf) -> Res<files::Listing> {
    bg(move || files::list(&repo)).await
}
#[tauri::command]
async fn list_dir(repo: PathBuf, path: String) -> Res<Vec<String>> {
    bg(move || files::list_dir(&repo, &path)).await
}
#[tauri::command]
async fn create_file(repo: PathBuf, path: String) -> Res<()> {
    bg(move || files::create(&repo, &path)).await
}
#[tauri::command]
async fn rename_file(repo: PathBuf, from: String, to: String) -> Res<()> {
    bg(move || files::rename(&repo, &from, &to)).await
}
#[tauri::command]
async fn trash_file(repo: PathBuf, path: String) -> Res<()> {
    bg(move || files::trash(&repo, &path)).await
}
#[tauri::command]
async fn reveal(repo: PathBuf, path: String) -> Res<()> {
    bg(move || files::reveal(&repo, &path)).await
}
#[tauri::command]
async fn read_file(repo: PathBuf, path: String) -> Res<FilePair> {
    bg(move || files::read(&repo, &path)).await
}
#[tauri::command]
async fn search(repo: PathBuf, query: String, how: files::How) -> Res<files::Matches> {
    bg(move || files::search(&repo, &query, how)).await
}
#[tauri::command]
async fn add_ignore(repo: PathBuf, path: String, what: ignore::What) -> Res<()> {
    bg(move || ignore::add(&repo, &path, what)).await
}
#[tauri::command]
async fn image(repo: PathBuf, rev: Option<String>, path: String) -> Res<tauri::ipc::Response> {
    bg(move || image::read(&repo, rev.as_deref(), &path)).await.map(tauri::ipc::Response::new)
}
#[tauri::command]
async fn restore_version(repo: PathBuf, hash: String, old: String, path: String) -> Res<()> {
    bg(move || history::restore(&repo, &hash, &old, &path)).await
}
#[tauri::command]
async fn blame(repo: PathBuf, path: String, rev: Option<String>, parent: bool) -> Res<history::Blame> {
    bg(move || history::blame(&repo, &path, rev.as_deref(), parent)).await
}
#[tauri::command]
async fn abort(repo: PathBuf) -> Res<()> {
    bg(move || git::abort(&repo)).await
}
#[tauri::command]
async fn merge_message(repo: PathBuf) -> Res<String> {
    bg(move || git::merge_message(&repo)).await
}
#[tauri::command]
async fn branches(repo: PathBuf) -> Res<Vec<Branch>> {
    bg(move || git::branches(&repo)).await
}
#[tauri::command]
async fn switch_branch(repo: PathBuf, name: String, mode: git::SwitchMode) -> Res<()> {
    bg(move || git::switch(&repo, &name, mode)).await
}
#[tauri::command]
async fn open_folder(repo: PathBuf) -> Res<()> {
    bg(move || run::open_folder(&repo)).await
}

#[tauri::command]
async fn remotes(repo: PathBuf) -> Res<Vec<Remote>> {
    bg(move || setup::remotes(&repo)).await
}
#[tauri::command]
async fn save_remote(repo: PathBuf, old: Option<String>, name: String, url: String) -> Res<()> {
    bg(move || setup::save_remote(&repo, old.as_deref(), &name, &url)).await
}
#[tauri::command]
async fn remove_remote(repo: PathBuf, name: String) -> Res<()> {
    bg(move || setup::remove_remote(&repo, &name)).await
}
#[tauri::command]
async fn identity(repo: PathBuf) -> Res<Identity> {
    bg(move || Ok(setup::identity(&repo))).await
}
#[tauri::command]
async fn set_identity(repo: PathBuf, identity: NewIdentity) -> Res<()> {
    bg(move || setup::set_identity(&repo, &identity)).await
}
#[tauri::command]
async fn check_init(dir: PathBuf) -> Res<InitCheck> {
    bg(move || Ok(setup::check_init(&dir))).await
}
#[tauri::command]
async fn init_repo(dir: PathBuf, gitignore: bool, remote: Option<String>) -> Res<()> {
    bg(move || setup::init(&dir, gitignore, remote.as_deref())).await
}

fn main() {
    run::init_env();
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            scan, home_dir, status, unpushed, commit_files, worktree_pair, commit_pair, commit,
            last_message, discard, push, fetch, pull, pull_from, list_files, list_dir, create_file, rename_file, trash_file, reveal, read_file, search, add_ignore, image, versions, version_pair, restore_version, blame, log_page, containing, run_op, stashes, conflict, resolve, save_file, abort, merge_message, branches, switch_branch, open_folder,
            remotes, save_remote, remove_remote, identity, set_identity, check_init, init_repo
        ])
        .run(tauri::generate_context!())
        .expect("RepoDeck failed to start");
}
