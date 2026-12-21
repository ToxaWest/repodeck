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
  pushTarget: string | null
  hasCommits: boolean
  operation: string | null
  changes: Change[]
}
export type Commit = { hash: string; author: string; time: number; subject: string; body: string }
export type FilePair = { original: string; modified: string; note: string | null }
export type Branch = { name: string; remote: boolean; current: boolean }
export type Remote = { name: string; url: string }
export type Identity = { name: string | null; email: string | null; own: boolean; sshKey: string | null; customSsh: boolean }
export type Profile = { name: string; email: string; sshKey: string }
export type InitCheck = { isRepo: boolean; parent: string | null; hasGitignore: boolean }

export const api = {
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
  openIn: (repo: string, app: 'webstorm' | 'files') => invoke<void>('open_in', { repo, app }),
}
