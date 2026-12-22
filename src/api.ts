import { invoke } from '@tauri-apps/api/core'

export type Kind = 'modified' | 'added' | 'deleted' | 'renamed' | 'untracked' | 'conflict'
export type Change = { path: string; orig: string | null; kind: Kind }
export type Status = {
  branch: string | null
  upstream: string | null
  ahead: number
  behind: number
  unpushed: number
  otherUnpushed: string[]
  /** No remotes, so nothing counts as not pushed. */
  local: boolean
  pushTarget: string | null
  canAmend: boolean
  hasCommits: boolean
  operation: string | null
  changes: Change[]
}
export type Commit = { hash: string; author: string; time: number; subject: string; body: string }
export type FilePair = { original: string; modified: string; note: string | null; editable: boolean; stamp?: number }
export type Branch = { name: string; remote: boolean; current: boolean; ahead: number; behind: number }
export type Remote = { name: string; url: string }
export type Identity = { name: string | null; email: string | null; own: boolean; sshKey: string | null; customSsh: boolean }
export type Profile = { name: string; email: string; sshKey: string }
export type InitCheck = { isRepo: boolean; parent: string | null; hasGitignore: boolean }

export type LogEntry = { hash: string; parents: string[]; author: string; email: string; time: number; refs: string[]; subject: string; body: string }
export type LogQuery = { rev: string | null; text: string; author: string; skip: number; limit: number }
export type Op =
  | { op: 'merge' | 'rebase'; branch: string }
  | { op: 'cherryPick' | 'revert'; hash: string }
  | { op: 'reset'; hash: string; keep_changes: boolean }
  | { op: 'createBranch'; name: string; hash: string }
  | { op: 'renameBranch'; old: string; name: string }
  | { op: 'deleteBranch'; name: string; force: boolean }
  | { op: 'updateBranch'; name: string }
  | { op: 'continue' | 'forcePush' }
  | { op: 'stash'; message: string }
  | { op: 'stashPop' | 'stashDrop'; hash: string }
export type Stash = { hash: string; time: number; subject: string }
export type Conflict = { base: string | null; ours: string | null; theirs: string | null; merged: string; text: boolean }
export type SearchHow = { case: boolean; word: boolean; regex: boolean }
export type Match = { path: string; line: number; column: number; text: string; at: number }
export type Version = Change & { hash: string; author: string; email: string; time: number; subject: string }
export type Origin = { hash: string; author: string; email: string; time: number; subject: string; previous: [string, string] | null }
export type Blame = { commits: Origin[]; lines: number[]; text: string }
export type PullMode = 'merge' | 'rebase' | 'ff'

export const api = {
  pullFrom: (repo: string, remote: string, branch: string, mode: PullMode) => invoke<void>('pull_from', { repo, remote, branch, mode }),
  log: (repo: string, query: LogQuery) => invoke<LogEntry[]>('log_page', { repo, query }),
  containing: (repo: string, hash: string) => invoke<string[]>('containing', { repo, hash }),
  op: (repo: string, op: Op) => invoke<void>('run_op', { repo, op }),
  stashes: (repo: string) => invoke<Stash[]>('stashes', { repo }),
  conflict: (repo: string, path: string) => invoke<Conflict>('conflict', { repo, path }),
  resolve: (repo: string, path: string, side: 'ours' | 'theirs' | 'text', text?: string) =>
    invoke<void>('resolve', { repo, path, side, text: text ?? null }),
  saveFile: (repo: string, path: string, before: string, text: string) => invoke<void>('save_file', { repo, path, before, text }),
  versions: (repo: string, path: string, rev: string | null) => invoke<Version[]>('versions', { repo, path, rev }),
  listFiles: (repo: string) => invoke<{ files: string[]; ignored: string[] }>('list_files', { repo }),
  /** The contents of an ignored folder. Folders end with a slash. */
  listDir: (repo: string, path: string) => invoke<string[]>('list_dir', { repo, path }),
  createFile: (repo: string, path: string) => invoke<void>('create_file', { repo, path }),
  renameFile: (repo: string, from: string, to: string) => invoke<void>('rename_file', { repo, from, to }),
  trashFile: (repo: string, path: string) => invoke<void>('trash_file', { repo, path }),
  /** Shows it in the file manager. */
  reveal: (repo: string, path: string) => invoke<void>('reveal', { repo, path }),
  /** The text is in `modified`. */
  readFile: (repo: string, path: string) => invoke<FilePair>('read_file', { repo, path }),
  search: (repo: string, query: string, how: SearchHow) => invoke<{ list: Match[]; more: boolean }>('search', { repo, query, how }),
  addIgnore: (repo: string, path: string, what: 'file' | 'folder' | 'extension') => invoke<void>('add_ignore', { repo, path, what }),
  /** Empty when the file is not there. */
  image: (repo: string, rev: string | null, path: string) => invoke<ArrayBuffer>('image', { repo, rev, path }),
  versionPair: (repo: string, hash: string, old: string, path: string) => invoke<FilePair>('version_pair', { repo, hash, old, path }),
  restoreVersion: (repo: string, hash: string, old: string, path: string) => invoke<void>('restore_version', { repo, hash, old, path }),
  /** With `parent`, the state just before `rev`. */
  blame: (repo: string, path: string, rev: string | null, parent: boolean) => invoke<Blame>('blame', { repo, path, rev, parent }),
  abort: (repo: string) => invoke<void>('abort', { repo }),
  mergeMessage: (repo: string) => invoke<string>('merge_message', { repo }),
  remotes: (repo: string) => invoke<Remote[]>('remotes', { repo }),
  saveRemote: (repo: string, old: string | null, name: string, url: string) => invoke<void>('save_remote', { repo, old, name, url }),
  removeRemote: (repo: string, name: string) => invoke<void>('remove_remote', { repo, name }),
  identity: (repo: string) => invoke<Identity>('identity', { repo }),
  /** null returns the project to the general Git settings. */
  setIdentity: (repo: string, p: Profile | null) =>
    invoke<void>('set_identity', { repo, identity: { name: p?.name ?? null, email: p?.email ?? null, sshKey: p?.sshKey || null } }),
  checkInit: (dir: string) => invoke<InitCheck>('check_init', { dir }),
  initRepo: (dir: string, gitignore: boolean, remote: string) => invoke<void>('init_repo', { dir, gitignore, remote }),
  scan: (roots: string[], excluded: string[]) => invoke<string[]>('scan', { roots, excluded }),
  homeDir: () => invoke<string>('home_dir'),
  status: (repo: string) => invoke<Status>('status', { repo }),
  unpushed: (repo: string) => invoke<Commit[]>('unpushed', { repo }),
  commitFiles: (repo: string, hash: string) => invoke<Change[]>('commit_files', { repo, hash }),
  worktreePair: (repo: string, f: Change) => invoke<FilePair>('worktree_pair', { repo, path: f.path, orig: f.orig }),
  commitPair: (repo: string, hash: string, f: Change) =>
    invoke<FilePair>('commit_pair', { repo, hash, path: f.path, orig: f.orig }),
  commit: (repo: string, paths: string[], message: string, amend: boolean) =>
    invoke<void>('commit', { repo, paths, message, amend }),
  lastMessage: (repo: string) => invoke<string>('last_message', { repo }),
  discard: (repo: string, paths: string[]) => invoke<void>('discard', { repo, paths }),
  push: (repo: string) => invoke<void>('push', { repo }),
  fetch: (repo: string) => invoke<void>('fetch', { repo }),
  pull: (repo: string, rebase: boolean) => invoke<void>('pull', { repo, rebase }),
  branches: (repo: string) => invoke<Branch[]>('branches', { repo }),
  switchBranch: (repo: string, name: string, mode: 'local' | 'track' | 'create') =>
    invoke<void>('switch_branch', { repo, name, mode }),
  openFolder: (repo: string) => invoke<void>('open_folder', { repo }),
}
