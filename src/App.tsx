import { open } from '@tauri-apps/plugin-dialog'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { api, type Change, type Commit, type FilePair, type Branch, type Identity, type LogEntry, type Op, type Profile, type Stash, type Status } from './api'
import { BranchMenu } from './BranchMenu'
import { ConflictPane } from './ConflictPane'
import { DiffPane } from './DiffPane'
import { FileDialog, type FileAt } from './FileDialog'
import { FilesView, type FilesTarget } from './FilesView'
import { QuickOpen } from './QuickOpen'
import { InitDialog } from './InitDialog'
import { ProjectDialog } from './ProjectDialog'
import { LogView } from './LogView'
import { PullDialog } from './PullDialog'
import { Settings } from './Settings'
import { StashList } from './StashList'
import { count, errorText, locale, setLang, t } from './i18n'
import { autoColor, baseName, dirName, emptyConfig, favoritesFirst, initials, pool, COLORS, useStored, type Config } from './store'
import { Chip, ContextMenu, FileRow, Icon, IconButton, Modal, Prompt, Splitter, type MenuAt, type MenuItem } from './ui'

type Entry = { status?: Status; error?: string }
type Toast = { id: number; text: string; error: boolean; repo?: string; login?: boolean }
type Selected = { file: Change; commit?: Commit }
type Confirm = { title: string; body: string; files: string[]; action: string; run: () => void }

const needsAttention = (e?: Entry) =>
  !!e?.error || (!!e?.status && (e.status.changes.length > 0 || e.status.unpushed > 0 || e.status.otherUnpushed.length > 0))

const MAC = navigator.platform.startsWith('Mac')
const MOD = MAC ? '⌘' : 'Ctrl+'

export function App() {
  const [config, setConfig] = useStored<Config>('config', emptyConfig)
  setLang(config.lang)
  const [selectedRepo, setRepo] = useStored<string>('repo', '')
  const [drafts, setDrafts] = useStored<Record<string, string>>('drafts', {})
  const [favorites, setFavorites] = useStored<string[]>('favorites', [])
  /** Only the colors that were picked by hand. */
  const [colors, setColors] = useStored<Record<string, number>>('colors', {})
  const [onlyAttention, setOnlyAttention] = useStored('onlyAttention', true)
  const [sideBySide, setSideBySide] = useStored('sideBySide', true)
  const [view, setView] = useStored<'commit' | 'log' | 'files'>('view', 'commit')
  const [leftW, setLeftW] = useStored('leftW', 290)
  const [collapsed, setCollapsed] = useStored('projectsCollapsed', false)
  const [midW, setMidW] = useStored('midW', 370)

  const [entries, setEntries] = useState<Record<string, Entry>>({})
  const [busy, setBusy] = useState<Record<string, string>>({})
  const [scanning, setScanning] = useState(false)
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState<'changes' | 'commits' | 'stash'>('changes')
  const [stashes, setStashes] = useState<Stash[]>([])
  const [menu, setMenu] = useState<MenuAt | null>(null)
  const [prompt, setPrompt] = useState<{ title: string; label: string; initial: string; action: string; run: (v: string) => void } | null>(null)
  /** Grows after every action, because not all of them change the status. */
  const [rev, setRev] = useState(0)
  const edits = useRef(0)
  const [fileAt, setFileAt] = useState<FileAt | null>(null)
  const [quickOpen, setQuickOpen] = useState(false)
  const [filesTarget, setFilesTarget] = useState<(FilesTarget & { repo: string }) | null>(null)
  const [focus, setFocus] = useState<{ repo: string; hash: string } | null>(null)
  const [commits, setCommits] = useState<Commit[]>([])
  const [openCommit, setOpenCommit] = useState<{ hash: string; files: Change[] } | null>(null)
  const [selected, setSelected] = useState<Selected | null>(null)
  const [pair, setPair] = useState<{ key: string; pair: FilePair } | null>(null)
  const [checks, setChecks] = useState<Record<string, boolean>>({})
  const [amend, setAmend] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [showProject, setShowProject] = useState(false)
  const [showPull, setShowPull] = useState(false)
  const [initDir, setInitDir] = useState('')
  const [identity, setIdentity] = useState<Identity | null>(null)
  const [showBranches, setShowBranches] = useState(false)
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [home, setHome] = useState('')

  const repo = config.repos.includes(selectedRepo) ? selectedRepo : ''
  const repoRef = useRef(repo)
  repoRef.current = repo
  // The source of truth for "is it running"; the state only mirrors it for rendering.
  const busyRef = useRef<Record<string, string>>({})
  const status = entries[repo]?.status
  const changes = status?.changes ?? []
  const tilde = (p: string) => (home && p.startsWith(home) ? `~${p.slice(home.length)}` : p)

  const toast = useCallback((text: string, error = false, repo?: string, login = false) => {
    const id = Date.now() + Math.random()
    // The same error again replaces the first one.
    setToasts(l => [...l.filter(x => !error || x.text !== text).slice(-3), { id, text, error, repo, login }])
    // Errors stay until they are closed: git output takes time to read.
    if (!error) setTimeout(() => setToasts(l => l.filter(x => x.id !== id)), 4000)
  }, [])

  const refresh = useCallback(async (path: string) => {
    let entry: Entry
    try {
      entry = { status: await api.status(path) }
    } catch (e) {
      entry = { error: errorText(e) }
    }
    setEntries(all => (JSON.stringify(all[path]) === JSON.stringify(entry) ? all : { ...all, [path]: entry }))
  }, [])

  const refreshing = useRef(false)
  const refreshAll = useCallback(async (repos: string[]) => {
    if (refreshing.current) return
    refreshing.current = true
    await pool(repos, 6, refresh)
    refreshing.current = false
  }, [refresh])

  const scan = useCallback(async (c: Config) => {
    setScanning(true)
    try {
      const repos = await api.scan(c.roots, c.excluded)
      setConfig({ ...c, repos })
      await pool(repos, 6, refresh)
    } catch (e) {
      toast(errorText(e), true)
    }
    setScanning(false)
  }, [refresh, setConfig, toast])

  /** Runs one action at a time per project, then re-reads its state. */
  const act = useCallback(async (path: string, label: string, fn: () => Promise<unknown>, done?: string) => {
    if (busyRef.current[path]) return false
    busyRef.current = { ...busyRef.current, [path]: label }
    setBusy(busyRef.current)
    let success = true
    try {
      await fn()
      // The earlier failure in this project is no longer news.
      setToasts(l => l.filter(x => !x.error || x.repo !== path))
      if (done) toast(`${baseName(path)}: ${done}`)
    } catch (e) {
      success = false
      toast(`${baseName(path)}: ${errorText(e)}`, true, path, String(e).startsWith('@login'))
    }
    await refresh(path)
    setRev(n => n + 1)
    // The ref too: "Commit and Push" starts the push before the next render.
    const { [path]: _, ...rest } = busyRef.current
    busyRef.current = rest
    setBusy(rest)
    return success
  }, [refresh, toast])

  useEffect(() => void api.homeDir().then(setHome, () => {}), [])

  // Projects change outside the app, so look again on focus and from time to time.
  useEffect(() => {
    const all = () => !document.hidden && void refreshAll(config.repos)
    all()
    window.addEventListener('focus', all)
    const slow = setInterval(all, 60_000)
    // One at a time: on a slow disk a status can take longer than the interval.
    const asking = new Set<string>()
    const fast = setInterval(() => {
      const path = repoRef.current
      if (document.hidden || !path || busyRef.current[path] || asking.has(path)) return
      asking.add(path)
      void refresh(path).finally(() => asking.delete(path))
    }, 3000)
    return () => {
      window.removeEventListener('focus', all)
      clearInterval(slow)
      clearInterval(fast)
    }
  }, [config.repos, refresh, refreshAll])

  const [fetchingAll, setFetchingAll] = useState(false)
  const fetchAll = useCallback(async (quiet = false) => {
    setFetchingAll(true)
    const failed: string[] = []
    await pool(config.repos, 4, async p => {
      try { await api.fetch(p) } catch { failed.push(baseName(p)) }
      await refresh(p)
    })
    setFetchingAll(false)
    if (!quiet) toast(failed.length ? t('fetchFailed', failed.join(', ')) : t('fetchDone'), failed.length > 0)
  }, [config.repos, refresh, toast])
  useEffect(() => {
    if (!config.autoFetch) return
    const timer = setInterval(() => void fetchAll(true), 15 * 60_000)
    return () => clearInterval(timer)
  }, [config.autoFetch, fetchAll])

  // Another project: drop everything that belonged to the previous one.
  useEffect(() => {
    setSelected(null); setChecks({}); setAmend(false); setOpenCommit(null); setCommits([]); setShowBranches(false); setFileAt(null); setFocus(null); setFilesTarget(null)
    const s = entries[repo]?.status
    setTab(s && !s.changes.length && s.unpushed ? 'commits' : 'changes')
  }, [repo]) // eslint-disable-line

  useEffect(() => {
    let stale = false
    if (repo) api.unpushed(repo).then(c => {
      if (stale) return
      setCommits(c)
      setOpenCommit(o => (o && c.some(x => x.hash === o.hash) ? o : null))
      setSelected(s => (s?.commit && !c.some(x => x.hash === s.commit!.hash) ? null : s))
    }, e => !stale && toast(errorText(e), true))
    return () => { stale = true }
  }, [repo, status, toast])

  const loadIdentity = useCallback(async (path: string) => {
    try {
      const id = await api.identity(path)
      if (repoRef.current === path) setIdentity(id)
    } catch (e) { toast(errorText(e), true) }
  }, [toast])
  useEffect(() => {
    setIdentity(null)
    if (repo) void loadIdentity(repo)
  }, [repo, loadIdentity])

  const togglePanel = useCallback(() => {
    // A search that cannot be seen must not hide projects.
    setQuery('')
    setCollapsed(v => !v)
  }, [setCollapsed])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.repeat || document.querySelector('dialog[open]')) return
      const run = !e.shiftKey ? { Digit1: togglePanel }[e.code]
        : repo ? { KeyO: () => setQuickOpen(true), KeyF: () => { setView('files'); setFilesTarget({ repo, search: true }) } }[e.code] : undefined
      if (!run) return
      // The editor has its own use for some of these.
      e.preventDefault()
      e.stopPropagation()
      run()
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [togglePanel, repo, setView])

  // Git has already written a message for the merge commit.
  const merging = status?.operation === 'merge'
  const [mergeDrafts, setMergeDrafts] = useStored<Record<string, string>>('mergeDrafts', {})
  useEffect(() => {
    if (merging) {
      api.mergeMessage(repo).then(m => {
        setDrafts(d => (d[repo]?.trim() ? d : { ...d, [repo]: m }))
        setMergeDrafts(d => ({ ...d, [repo]: m }))
      }, () => {})
    } else if (status && mergeDrafts[repo] !== undefined) {
      // The merge was finished or cancelled, maybe in a terminal: its message is not for the next commit.
      setDrafts(d => (d[repo] === mergeDrafts[repo] ? { ...d, [repo]: '' } : d))
      setMergeDrafts(({ [repo]: _, ...rest }) => rest)
    }
  }, [repo, merging, !status]) // eslint-disable-line

  useEffect(() => {
    let stale = false
    setStashes([])
    if (repo) api.stashes(repo).then(s => !stale && setStashes(s), () => {})
    return () => { stale = true }
  }, [repo])
  useEffect(() => {
    if (repoRef.current) api.stashes(repoRef.current).then(setStashes, () => {})
  }, [status, rev])

  // A committed or reverted file has nothing left to show.
  useEffect(() => {
    setSelected(s => {
      if (!s || s.commit) return s
      const now = changes.find(c => c.path === s.file.path)
      return now ? (now.kind === s.file.kind && now.orig === s.file.orig ? s : { file: now }) : null
    })
  }, [status]) // eslint-disable-line

  const key = selected ? `${repo}\n${selected.commit?.hash ?? ''}\n${selected.file.path}` : ''
  useEffect(() => {
    if (!selected) return setPair(null)
    let stale = false
    const load = async () => {
      const started = edits.current
      let next: FilePair
      try {
        next = selected.commit
          ? await api.commitPair(repo, selected.commit.hash, selected.file)
          : await api.worktreePair(repo, selected.file)
      } catch (e) {
        next = { original: '', modified: '', note: errorText(e), editable: false }
      }
      if (!stale && started === edits.current) setPair(p => (p?.key === key && JSON.stringify(p.pair) === JSON.stringify(next) ? p : { key, pair: next }))
    }
    void load()
    let asking = false
    const timer = selected.commit ? undefined : setInterval(() => {
      if (document.hidden || asking) return
      asking = true
      void load().finally(() => { asking = false })
    }, 3000)
    return () => { stale = true; clearInterval(timer) }
  }, [key, selected]) // eslint-disable-line

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return favoritesFirst(config.repos, favorites).filter(p => (q ? p.toLowerCase().includes(q) : !onlyAttention || p === repo || needsAttention(entries[p])))
  }, [config.repos, entries, favorites, onlyAttention, query, repo])
  /** A line goes before the first project that is not a favorite, if there are favorites above it. */
  const restFrom = visible.findIndex((p, i) => i > 0 && !favorites.includes(p) && favorites.includes(visible[i - 1]))

  const colorOf = (p: string) => (COLORS[colors[p]] ? colors[p] : autoColor(baseName(p)))
  const toggleFavorite = (p: string) => setFavorites(l => (l.includes(p) ? l.filter(x => x !== p) : [...l, p]))
  const projectMenu = (p: string) => (e: MouseEvent) => {
    e.preventDefault()
    const items: MenuItem[] = [
      { label: t(favorites.includes(p) ? 'removeFavorite' : 'addFavorite'), run: () => toggleFavorite(p) },
      'line',
      { color: colorOf(p), pick: n => setColors(all => ({ ...all, [p]: n })) },
    ]
    if (p in colors) items.push({ label: t('autoColor'), run: () => setColors(({ [p]: _, ...rest }) => rest) })
    setMenu({ x: e.clientX, y: e.clientY, items })
  }

  // Tracked changes are ticked from the start, new files are not.
  const isChecked = (c: Change) => checks[c.path] ?? c.kind !== 'untracked'
  const picked = changes.filter(isChecked)
  const tracked = changes.filter(c => c.kind !== 'untracked').sort((a, b) => Number(b.kind === 'conflict') - Number(a.kind === 'conflict'))
  const untracked = changes.filter(c => c.kind === 'untracked')
  const message = drafts[repo] ?? ''
  const setMessage = (path: string, text: string) => setDrafts(d => ({ ...d, [path]: text }))
  const isBusy = !!busy[repo]
  const canCommit = !isBusy && (!status?.operation || status.operation === 'merge') && !picked.some(c => c.kind === 'conflict') && !!message.trim() && (picked.length > 0 || amend || status?.operation === 'merge')

  const doPush = (path: string) => act(path, 'Push…', () => api.push(path), t('pushed'))
  const doCommit = async (thenPush: boolean) => {
    const path = repo
    const ok = await act(path, 'Commit…', () => api.commit(path, picked.map(c => c.path), message, amend), thenPush ? undefined : t('committed'))
    if (!ok) return
    setMessage(path, '')
    if (repoRef.current === path) { setAmend(false); setChecks({}) }
    if (thenPush) await doPush(path)
  }
  const askDiscard = (list: Change[]) => {
    const path = repo
    setConfirm({
      title: t('revertTitle', count('file', list.length)),
      body: t('revertBody'),
      files: list.map(c => c.path),
      action: t('revert'),
      run: () => void act(path, t('reverting'), () => api.discard(path, list.map(c => c.path)), t('reverted')),
    })
  }
  const toggleAmend = async (on: boolean) => {
    setAmend(on)
    if (on && !message.trim()) {
      const path = repo
      try { setMessage(path, await api.lastMessage(path)) } catch (e) { toast(errorText(e), true) }
    }
  }
  const toggleCommit = async (c: Commit) => {
    if (openCommit?.hash === c.hash) return setOpenCommit(null)
    try {
      const list = await api.commitFiles(repo, c.hash)
      setOpenCommit({ hash: c.hash, files: list })
      if (list[0]) setSelected({ file: list[0], commit: c })
    } catch (e) { toast(errorText(e), true) }
  }
  const saveIdentity = async (p: Profile | null) => {
    const ok = await act(repo, '…', () => api.setIdentity(repo, p), t('authorSaved'))
    await loadIdentity(repo)
    if (ok && p) setConfig(c => ({
      ...c, profiles: [p, ...c.profiles.filter(x => x.name !== p.name || x.email !== p.email || x.sshKey !== p.sshKey)],
    }))
    return ok
  }
  const saveRemote = async (old: string | null, name: string, url: string) => {
    const ok = await act(repo, '…', () => api.saveRemote(repo, old, name, url), t('remoteSaved'))
    // Until a fetch, the remote branches are the ones of the previous address.
    if (ok) await act(repo, 'Fetch…', () => api.fetch(repo))
    return ok
  }
  const askRemoveRemote = (name: string) => {
    const path = repo
    setShowProject(false)
    setConfirm({
      title: t('removeRemoteTitle', name), body: t('removeRemoteBody'), files: [], action: t('removeShort'),
      run: () => void act(path, '…', () => api.removeRemote(path, name), t('remoteRemoved')),
    })
  }
  const saveFile = async (path: string, name: string, before: string, text: string) => {
    let ok = true
    try { await api.saveFile(path, name, before, text) } catch (e) { ok = false; toast(`${name}: ${errorText(e)}`, true) }
    edits.current++
    void refresh(path)
    return ok
  }
  const runOp = (op: Op, done = t('done')) => act(repo, '…', () => api.op(repo, op), done)
  const openMenu = (e: MouseEvent, items: MenuItem[]) => {
    e.preventDefault()
    setMenu({ x: e.clientX, y: e.clientY, items })
  }
  const here = status?.branch ?? 'HEAD'
  // Nothing new can start until a merge or rebase is finished.
  const blocked = isBusy || !!status?.operation
  const deleteBranch = async (name: string) => {
    const path = repo
    let unmerged = false
    await act(path, '…', async () => {
      try { await api.op(path, { op: 'deleteBranch', name, force: false }) } catch (e) {
        if (e !== '@unmerged_branch') throw e
        unmerged = true
      }
    })
    if (!unmerged) return toast(`${name}: ${t('branchDeleted')}`)
    setConfirm({
      title: t('unmergedTitle', name), body: t('unmergedBody'), files: [], action: t('deleteBranch'),
      run: () => void act(path, '…', () => api.op(path, { op: 'deleteBranch', name, force: true }), `${name}: ${t('branchDeleted')}`),
    })
  }
  const branchMenu = (b: Branch, checkout: () => void): MenuItem[] => [
    { label: t('checkout'), run: checkout, disabled: blocked || b.current },
    'line',
    { label: t('mergeInto', here), run: () => void runOp({ op: 'merge', branch: b.name }), disabled: blocked || b.current },
    { label: t('rebaseOnto', here), run: () => void runOp({ op: 'rebase', branch: b.name }), disabled: blocked || b.current },
    ...(b.remote ? [] : [
      'line' as const,
      { label: t('updateBranch'), run: () => void runOp({ op: 'updateBranch', name: b.name }, t('pulled')), disabled: isBusy || b.current },
      { label: t('rename'), disabled: isBusy, run: () => setPrompt({ title: b.name, label: t('newName'), initial: b.name, action: t('save'), run: name => void runOp({ op: 'renameBranch', old: b.name, name }) }) },
      { label: t('deleteBranch'), run: () => void deleteBranch(b.name), disabled: isBusy || b.current },
    ]),
  ]
  const commitMenu = (c: LogEntry): MenuItem[] => [
    { label: t('branchHere'), disabled: blocked, run: () => setPrompt({ title: c.subject, label: t('branchName'), initial: '', action: t('add'), run: name => void runOp({ op: 'createBranch', name, hash: c.hash }, t('onBranch', name)) }) },
    { label: t('cherryPick', here), disabled: blocked || c.parents.length > 1, run: () => void runOp({ op: 'cherryPick', hash: c.hash }) },
    { label: t('revertCommit'), disabled: blocked, run: () => void runOp({ op: 'revert', hash: c.hash }) },
    'line',
    { label: t('resetSoft'), disabled: blocked, run: () => void runOp({ op: 'reset', hash: c.hash, keep_changes: true }) },
    { label: t('resetHard', here), disabled: blocked, run: () => {
      const path = repo
      setConfirm({ title: t('resetTitle', c.hash.slice(0, 8)), body: t('resetBody'), files: [], action: t('done'), run: () => void act(path, '…', () => api.op(path, { op: 'reset', hash: c.hash, keep_changes: false }), t('done')) })
    } },
  ]
  // A rename that is not committed yet has its history under the old name.
  const showHistory = (f: Change, rev: string | null) => setFileAt({ path: !rev && f.orig ? f.orig : f.path, rev, current: f.path, tab: 'history' })
  const copyPath = (path: string) => void navigator.clipboard.writeText(path).then(() => toast(`${path}: ${t('copied')}`), e => toast(String(e), true))
  const reveal = (path: string) => void api.reveal(repo, path).catch(e => toast(errorText(e), true))
  const newFile = (dir: string) => {
    const at = repo
    setPrompt({ title: dir ? t('newFileIn', dir) : t('newFile'), label: t('newFileName'), initial: '', action: t('add'), run: name => {
      const path = dir ? `${dir}/${name}` : name
      void act(at, '…', () => api.createFile(at, path)).then(ok => ok && setFilesTarget({ repo: at, path }))
    } })
  }
  /** Of a file or a folder, in the Files view. */
  const moveItems = (path: string): MenuItem[] => {
    const at = repo
    const dir = dirName(path)
    return [
      'line',
      { label: t('rename'), disabled: isBusy, run: () => setPrompt({ title: path, label: t('newName'), initial: baseName(path), action: t('save'), run: name => {
        const to = dir ? `${dir}/${name}` : name
        void act(at, '…', () => api.renameFile(at, path, to)).then(ok => ok && setFilesTarget({ repo: at, path: to, from: path }))
      } }) },
      { label: t('toTrash'), disabled: isBusy, run: () => setConfirm({
        title: t('toTrashTitle', baseName(path)), body: t('toTrashBody'), files: [path], action: t('toTrashAction'),
        run: () => void act(at, '…', () => api.trashFile(at, path)).then(ok => ok && setFilesTarget({ repo: at, removed: path })),
      }) },
    ]
  }
  const pathItems = (path: string): MenuItem[] => [
    { label: t('copyName'), run: () => copyPath(baseName(path)) },
    { label: t('copyPath'), run: () => copyPath(path) },
    { label: t('reveal'), run: () => reveal(path) },
  ]
  const dirMenu = (path: string): MenuItem[] => [{ label: t('newFileMenu'), disabled: isBusy, run: () => newFile(path) }, 'line', ...pathItems(path), ...moveItems(path)]
  const showFile = (path: string) => {
    setQuickOpen(false)
    setView('files')
    setFilesTarget({ repo, path })
  }
  const ignoreItems = (path: string): MenuItem[] => {
    const add = (what: 'file' | 'folder' | 'extension', label: string): MenuItem => ({
      label: t('ignore', label), run: () => void act(repo, '…', () => api.addIgnore(repo, path, what), t('ignored', label)),
    })
    const extension = /[^/]\.([^./]+)$/.exec(path)?.[1]
    return ['line', add('file', baseName(path)), ...(path.includes('/') ? [add('folder', `${dirName(path)}/`)] : []), ...(extension ? [add('extension', `*.${extension}`)] : [])]
  }
  /** `rev` is null for the working file. */
  const fileMenu = (f: Change, rev: string | null, ignored = false): MenuItem[] => [
    { label: t('showHistory'), disabled: f.kind === 'untracked', run: () => showHistory(f, rev) },
    { label: t('showBlame'), disabled: f.kind === 'untracked' || f.kind === 'deleted', run: () => setFileAt({ path: f.path, rev, tab: 'blame' }) },
    ...(f.kind === 'untracked' && !rev && !ignored ? ignoreItems(f.path) : []),
    'line',
    ...(rev || f.kind === 'deleted' || view === 'files' ? [] : [{ label: t('showInFiles'), run: () => showFile(f.path) }]),
    ...pathItems(f.path),
    ...(view === 'files' && !rev ? moveItems(f.path) : []),
  ]
  const showCommit = (hash: string) => {
    setFileAt(null)
    setView('log')
    setFocus({ repo, hash })
  }
  const askForcePush = () => {
    const path = repo
    setConfirm({
      title: t('forcePushTitle', status?.pushTarget ?? ''), body: t('forcePushBody', status?.behind ?? 0), files: [], action: 'Force push',
      run: () => void act(path, 'Push…', () => api.op(path, { op: 'forcePush' }), t('pushed')),
    })
  }
  const askAbort = (op: string) => {
    const path = repo
    setConfirm({
      title: t('abortTitle', op), body: t('abortBody'), files: [], action: t('abortOp', op),
      run: () => void act(path, '…', () => api.abort(path), `${op}: ${t('aborted')}`).then(ok => ok && setMessage(path, '')),
    })
  }
  const pickInitDir = async () => {
    const dir = await open({ directory: true, title: t('createRepo') })
    if (dir) setInitDir(dir)
  }
  const createRepo = async (gitignore: boolean, remote: string) => {
    const dir = initDir
    try {
      await api.initRepo(dir, gitignore, remote)
    } catch (e) {
      // A bad remote address still leaves a created repository behind.
      toast(errorText(e), true)
      if (!(await api.checkInit(dir)).isRepo) return
    }
    setInitDir('')
    setConfig(c => ({
      ...c,
      // A folder outside the scanned ones would disappear at the next scan.
      roots: c.roots.some(r => dir === r || dir.startsWith(`${r}/`)) ? c.roots : [...c.roots, dir],
      repos: [...new Set([...c.repos, dir])].sort(),
    }))
    await refresh(dir)
    setRepo(dir)
    toast(`${baseName(dir)}: ${t('repoCreated')}`)
  }
  const addFirstRoot = async (all: boolean) => {
    const picked = all ? [home] : await open({ directory: true, multiple: true, title: t('projectFolders') })
    if (picked?.length) await scan({ ...config, roots: picked })
  }

  const group = (title: string, list: Change[]) => {
    if (!list.length) return null
    const on = list.filter(isChecked).length
    return (
      <>
        <label className="group">
          <input
            type="checkbox" checked={on === list.length} ref={el => { if (el) el.indeterminate = on > 0 && on < list.length }}
            onChange={e => setChecks(c => ({ ...c, ...Object.fromEntries(list.map(f => [f.path, e.target.checked])) }))}
          />
          {title} <span className="muted">{count('file', list.length)}</span>
        </label>
        {list.slice(0, 500).map(f => (
          <FileRow
            key={f.path} file={f} active={!selected?.commit && selected?.file.path === f.path}
            onSelect={() => setSelected({ file: f })}
            check={{ on: isChecked(f), set: v => setChecks(c => ({ ...c, [f.path]: v })) }}
            onDiscard={() => askDiscard([f])}
            onMenu={e => openMenu(e, fileMenu(f, null))}
          />
        ))}
        {list.length > 500 && <p className="empty">{t('moreFiles', count('file', list.length - 500))}</p>}
      </>
    )
  }

  if (!config.roots.length) {
    return (
      <div className="welcome">
        <h1>{t('welcome')}</h1>
        <p className="muted">{t('welcomeText')}</p>
        <div className="actions">
          <button className="primary" onClick={() => addFirstRoot(false)}>{t('chooseFolders')}</button>
          <button disabled={!home} onClick={() => addFirstRoot(true)}>{t('scanHome')}</button>
        </div>
        {scanning && <p className="muted">{t('scanning')}</p>}
        <Toasts list={toasts} repo={repo} close={id => setToasts(l => l.filter(x => x.id !== id))} onRemote={() => setShowProject(true)} />
      </div>
    )
  }

  return (
    <div className="app">
      {collapsed ? (
        <aside className="rail">
          <div className="bar"><IconButton icon="panel" label={t('showProjects', MOD)} onClick={togglePanel} /></div>
          <div className="scroll">
            {visible.map((p, i) => <Fragment key={p}>
              {i === restFrom && <hr />}
              <button style={{ background: COLORS[colorOf(p)] }} onContextMenu={projectMenu(p)} className={`mini${p === repo ? ' active' : ''}`} aria-current={p === repo} aria-label={baseName(p)} title={`${baseName(p)}\n${tilde(dirName(p))}`} onClick={() => setRepo(p)}>
                {initials(baseName(p))}
                {(entries[p]?.error || needsAttention(entries[p])) && <i className={entries[p]?.error ? 'bad' : ''} />}
              </button>
            </Fragment>)}
          </div>
        </aside>
      ) : <><aside style={{ width: leftW }}>
        <div className="bar">
          <IconButton icon="panel" label={t('hideProjects', MOD)} onClick={togglePanel} />
          <strong className="grow">{t('projects')}</strong>
          <IconButton icon="plus" label={t('createRepo')} onClick={() => void pickInitDir()} />
          <IconButton icon="fetch" label={t('fetchAll')} spin={fetchingAll} disabled={fetchingAll} onClick={() => void fetchAll()} />
          <IconButton icon="refresh" label={t('rescan')} spin={scanning} disabled={scanning} onClick={() => void scan(config)} />
          <IconButton icon="settings" label={t('settings')} onClick={() => setShowSettings(true)} />
        </div>
        <div className="search"><input placeholder={t('search')} aria-label={t('searchProject')} value={query} onChange={e => setQuery(e.target.value)} /></div>
        <div className="seg">
          <button aria-pressed={onlyAttention} onClick={() => setOnlyAttention(true)}>{t('attention')} <b>{config.repos.filter(p => needsAttention(entries[p])).length}</b></button>
          <button aria-pressed={!onlyAttention} onClick={() => setOnlyAttention(false)}>{t('all')} <b>{config.repos.length}</b></button>
        </div>
        <div className="scroll">
          {visible.map((p, i) => {
            const favorite = favorites.includes(p)
            const e = entries[p]
            const s = e?.status
            return (
              <Fragment key={p}>
                {i === restFrom && <hr />}
                <div className={`project${favorite ? ' favorite' : ''}`} onContextMenu={projectMenu(p)}>
                  <button className={`repo${p === repo ? ' active' : ''}`} onClick={() => setRepo(p)} title={e?.error ?? p}>
                    <Chip name={baseName(p)} color={colorOf(p)} />
                    <span className="grow project-text">
                      <span className="line">
                        <span className="ellipsis grow">{baseName(p)}</span>
                        {busy[p] && <span className="muted">{busy[p]}</span>}
                        {e?.error && <span className="badge bad">{t('error')}</span>}
                        {!!s?.changes.length && <span className="badge changed" title={t('uncommitted', count('file', s.changes.length))}>{s.changes.length}</span>}
                        {s?.local && <span className="badge muted" title={t('noRemotes')}>{t('localOnly')}</span>}
                        {!!s?.unpushed && <span className="badge ahead" title={t('notPushed', count('commit', s.unpushed))}>↑{s.unpushed}</span>}
                        {!!s?.behind && <span className="badge" title={t('canPull', count('commit', s.behind))}>↓{s.behind}</span>}
                      </span>
                      <span className="line muted small">
                        <span className="ellipsis grow">{tilde(dirName(p))}</span>
                        <span className="ellipsis branch">{s && (s.branch ?? 'detached')}</span>
                      </span>
                      {!!s?.otherUnpushed.length && <span className="small warn ellipsis">{t('otherUnpushed', s.otherUnpushed.join(', '))}</span>}
                    </span>
                  </button>
                  <IconButton icon="star" label={t(favorite ? 'removeFavorite' : 'addFavorite')} onClick={() => toggleFavorite(p)} />
                </div>
              </Fragment>
            )
          })}
          {!visible.length && !scanning && (
            <p className="empty">{!config.repos.length ? t('noRepos') : query ? t('nothingFound') : t('allClean')}</p>
          )}
          {scanning && <p className="empty">{t('scanning')}</p>}
        </div>
      </aside>
      <Splitter width={leftW} setWidth={setLeftW} /></>}

      {!repo ? <main className="empty-main"><p className="muted">{t('pickProject')}</p></main> : (
        <main>
          <header>
            <Chip name={baseName(repo)} color={colorOf(repo)} />
            <strong className="ellipsis">{baseName(repo)}</strong>
            <div className="rel">
              <button className="ghost" disabled={isBusy || !status} onClick={() => setShowBranches(v => !v)}><Icon name="branch" />{status?.branch ?? 'detached HEAD'}</button>
              {showBranches && <BranchMenu repo={repo} onClose={() => setShowBranches(false)} onPick={(name, mode) => {
                setShowBranches(false)
                void act(repo, 'Checkout…', () => api.switchBranch(repo, name, mode), t('onBranch', name))
              }} />}
            </div>
            <div className="seg views" role="group" aria-label={t('view')}>
              <button aria-pressed={view === 'commit'} onClick={() => setView('commit')}>{t('viewCommit')} <b>{changes.length || ''}</b></button>
              <button aria-pressed={view === 'log'} onClick={() => setView('log')}>{t('viewLog')}</button>
              <button aria-pressed={view === 'files'} title={t('filesHint', MOD, MAC ? '⇧' : 'Shift+')} onClick={() => setView('files')}>{t('files')}</button>
            </div>
            {status?.operation && (
              <>
                <span className="badge bad">{t('inProgress', status.operation)}</span>
                <button className="link" disabled={isBusy} onClick={() => askAbort(status.operation!)}>{t('abortOp', status.operation)}</button>
                {status.operation !== 'merge' && (
                  <button className="primary" disabled={isBusy || changes.some(c => c.kind === 'conflict')} onClick={() => void runOp({ op: 'continue' })}>{t('continueOp', status.operation)}</button>
                )}
              </>
            )}
            <span className="grow muted ellipsis">{busy[repo]}</span>
            <IconButton icon="settings" label={t('projectSettings')} onClick={() => setShowProject(true)} />
            <IconButton icon="folder" label={t('openFolder')} onClick={() => void api.openFolder(repo).catch(e => toast(errorText(e), true))} />
            <button className="ghost" disabled={isBusy} onClick={() => void act(repo, 'Fetch…', () => api.fetch(repo), t('fetched'))}><Icon name="fetch" />Fetch</button>
            <div className="line split">
              {status && status.ahead > 0 && status.behind > 0 ? (
                <button className="ghost" disabled={isBusy} title={t('diverged')} onClick={() => void act(repo, 'Pull…', () => api.pull(repo, true), t('pulled'))}><Icon name="down" />{t('pullRebase')} {status.behind}</button>
              ) : (
                <button className="ghost" disabled={isBusy || !status?.upstream} onClick={() => void act(repo, 'Pull…', () => api.pull(repo, false), t('pulled'))}><Icon name="down" />Pull {status?.behind || ''}</button>
              )}
              <IconButton icon="chevron" label={t('pullOther')} disabled={isBusy || !!status?.operation || !status?.pushTarget} onClick={() => setShowPull(true)} />
            </div>
            <div className="line split">
              <button className={status?.unpushed ? 'primary' : 'ghost'} disabled={isBusy || !status?.unpushed || !status.pushTarget} title={status?.pushTarget ? t('pushTo', status.pushTarget) : t('noTarget')} onClick={() => void doPush(repo)}><Icon name="up" />Push {status?.unpushed || ''}</button>
              <IconButton icon="chevron" label={t('forcePush')} disabled={isBusy || !status?.pushTarget} onClick={askForcePush} />
            </div>
          </header>
          {view === 'files' ? (
            <FilesView key={repo} repo={repo} version={status} changes={changes} target={filesTarget?.repo === repo ? filesTarget : null} fileMenu={(f, ignored) => fileMenu(f, null, ignored)} dirMenu={dirMenu} openMenu={openMenu} onCopy={copyPath}
              onNew={() => newFile('')} onSave={(path, before, text) => saveFile(repo, path, before, text)}
              onHistory={path => showHistory(changes.find(c => c.path === path) ?? { path, orig: null, kind: 'modified' }, null)} onBlame={path => setFileAt({ path, rev: null, tab: 'blame' })} />
          ) : view === 'log' ? (
            <LogView
              key={repo} repo={repo} version={status} rev={rev} branchMenu={branchMenu} commitMenu={commitMenu} openMenu={openMenu} fileMenu={fileMenu} focus={focus?.repo === repo ? focus : null}
              onHistory={(path, rev) => setFileAt({ path, rev, tab: 'history' })} sideBySide={sideBySide} setSideBySide={setSideBySide} notify={toast}
              uncommitted={changes.length} onUncommitted={() => { setView('commit'); setTab('changes') }}
              onCheckout={(name, mode) => void act(repo, 'Checkout…', () => api.switchBranch(repo, name, mode), t('onBranch', name))}
            />
          ) : (<div className="cols">
            <section className="mid" style={{ width: midW }}>
              <div className="tabs" role="tablist">
                <button role="tab" aria-selected={tab === 'changes'} onClick={() => setTab('changes')}>{t('changes')} <b>{changes.length || ''}</b></button>
                <button role="tab" aria-selected={tab === 'commits'} onClick={() => setTab('commits')}>{t(status?.local ? 'commitsTab' : 'unpushedTab')} <b>{status?.unpushed || ''}</b></button>
                <button role="tab" aria-selected={tab === 'stash'} onClick={() => setTab('stash')}>{t('stash')} <b>{stashes.length || ''}</b></button>
              </div>
              {entries[repo]?.error && <p className="error">{entries[repo].error}</p>}
              {tab === 'changes' ? (
                <>
                  <div className="scroll">
                    {group(t('changes'), tracked)}
                    {group(t('newFiles'), untracked)}
                    {status && !changes.length && <p className="empty">{t('noChanges')}</p>}
                  </div>
                  <div className="commit">
                    <div className="line">
                      <label className="check grow">
                        <input type="checkbox" checked={amend} disabled={!status?.canAmend || !!status.operation} onChange={e => void toggleAmend(e.target.checked)} />
                        Amend
                      </label>
                      <button className="link" disabled={isBusy || !picked.length} onClick={() => askDiscard(picked)}>{t('revertSelected')}</button>
                    </div>
                    <textarea
                      placeholder={t('message')} aria-label={t('message')} value={message} onChange={e => setMessage(repo, e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && canCommit) void doCommit(false) }}
                    />
                    {identity && (
                      <button className={`author ${identity.name && identity.email ? 'muted' : 'warn'}`} title={t('projectSettings')} onClick={() => setShowProject(true)}>
                        <Icon name="user" />
                        <span className="ellipsis">{identity.name && identity.email ? t('author', `${identity.name} <${identity.email}>`) : t('noAuthor')}</span>
                      </button>
                    )}
                    <div className="actions">
                      <button className="primary" disabled={!canCommit} onClick={() => void doCommit(false)}>Commit{picked.length ? ` (${picked.length})` : ''}</button>
                      <button disabled={!canCommit || !status?.pushTarget} title={status?.pushTarget ? t('pushTo', status.pushTarget) : t('noTarget')} onClick={() => void doCommit(true)}>Commit and Push</button>
                    </div>
                  </div>
                </>
              ) : tab === 'stash' ? (
                <StashList
                  list={stashes} canStash={!!status?.hasCommits && changes.length > 0 && !status.operation} busy={isBusy}
                  onStash={message => void runOp({ op: 'stash', message }, t('stashed'))}
                  onPop={s => void runOp({ op: 'stashPop', hash: s.hash }, t('stashRestored'))}
                  onDrop={s => { const path = repo; setConfirm({ title: t('dropStashTitle'), body: t('dropStashBody', s.subject), files: [], action: t('stashDrop'), run: () => void act(path, '…', () => api.op(path, { op: 'stashDrop', hash: s.hash }), t('stashDropped')) }) }}
                />
              ) : (
                <div className="scroll">
                  {commits.map(c => (
                    <div key={c.hash}>
                      <button className={`repo${openCommit?.hash === c.hash ? ' open' : ''}`} aria-expanded={openCommit?.hash === c.hash} title={c.body || c.subject} onClick={() => void toggleCommit(c)}>
                        <span className="ellipsis">{c.subject}</span>
                        <span className="muted small ellipsis">{c.hash.slice(0, 8)} · {c.author} · {new Date(c.time * 1000).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' })}</span>
                      </button>
                      {openCommit?.hash === c.hash && openCommit.files.map(f => (
                        <FileRow key={f.path} file={f} active={selected?.commit?.hash === c.hash && selected.file.path === f.path} onSelect={() => setSelected({ file: f, commit: c })} onMenu={e => openMenu(e, fileMenu(f, c.hash))} />
                      ))}
                    </div>
                  ))}
                  {!commits.length && <p className="empty">{t('branchPushed')}</p>}
                </div>
              )}
            </section>
            <Splitter width={midW} setWidth={setMidW} />
            <section className="diff">
              {selected?.file.kind === 'conflict' && !selected.commit ? (
                <ConflictPane
                  key={`${repo}\n${selected.file.path}`} repo={repo} path={selected.file.path} operation={status?.operation ?? null} branch={status?.branch ?? null} busy={isBusy}
                  onResolve={(side, text) => act(repo, '…', () => api.resolve(repo, selected.file.path, side, text), t('resolvedFile'))}
                />
              ) : selected && pair ? (
                <>
                  <DiffPane
                    id={pair.key} pair={pair.pair} path={pair.key.split('\n').slice(2).join('\n')} hash={selected.commit?.hash} sideBySide={sideBySide} setSideBySide={setSideBySide}
                    image={{ repo, before: { rev: selected.commit ? `${selected.commit.hash}^` : 'HEAD', path: selected.file.orig ?? selected.file.path }, after: { rev: selected.commit?.hash ?? null, path: selected.file.path } }}
                    loadBlame={selected.file.kind === 'added' || selected.file.kind === 'untracked' ? undefined
                      : () => api.blame(repo, selected.file.orig ?? selected.file.path, selected.commit?.hash ?? 'HEAD', !!selected.commit)}
                    onHistory={selected.file.kind === 'untracked' ? undefined : () => showHistory(selected.file, selected.commit?.hash ?? null)}
                    edit={selected.commit ? undefined : { touch: () => { edits.current++ }, save: async (before, text) => {
                      const ok = await saveFile(repo, selected.file.path, before, text)
                      if (ok) setPair(p => (p?.key === pair.key ? { ...p, pair: { ...p.pair, modified: text } } : p))
                      return ok
                    } }}
                  />
                </>
              ) : <p className="empty">{t('pickFile')}</p>}
            </section>
          </div>)}
        </main>
      )}

      {showProject && repo && identity && (
        <ProjectDialog
          repo={repo} identity={identity} profiles={config.profiles} home={home} busy={isBusy}
          onIdentity={saveIdentity} onRemote={saveRemote} onRemoveRemote={askRemoveRemote} onClose={() => setShowProject(false)}
        />
      )}
      {showPull && repo && status?.branch && (
        <PullDialog repo={repo} into={status.branch} onClose={() => setShowPull(false)} onPull={(remote, branch, mode) => {
          setShowPull(false)
          void act(repo, 'Pull…', () => api.pullFrom(repo, remote, branch, mode), t('pulledFrom', `${remote}/${branch}`))
        }} />
      )}
      {initDir && <InitDialog dir={initDir} onCreate={createRepo} onClose={() => setInitDir('')} />}
      {showSettings && <Settings config={config} onClose={() => setShowSettings(false)} onSave={c => { setShowSettings(false); setConfig(c); void scan(c) }} />}
      {quickOpen && repo && <QuickOpen repo={repo} changes={changes} onOpen={showFile} onClose={() => setQuickOpen(false)} />}
      {fileAt && repo && (
        <FileDialog
          key={`${fileAt.path}\n${fileAt.rev}\n${fileAt.tab}`} repo={repo} file={fileAt} sideBySide={sideBySide} setSideBySide={setSideBySide} onCommit={showCommit} onClose={() => setFileAt(null)}
          onRestore={v => {
            const path = fileAt.current ?? fileAt.path
            const at = repo
            setConfirm({
              title: t('restoreTitle', baseName(path), v.hash.slice(0, 8)), body: t('restoreBody'), files: [path], action: t('restoreAction'),
              run: () => { setFileAt(null); void act(at, '…', () => api.restoreVersion(at, v.hash, v.path, path), `${baseName(path)}: ${t('restored')}`) },
            })
          }}
        />
      )}
      {menu && <ContextMenu at={menu} onClose={() => setMenu(null)} />}
      {prompt && <Prompt {...prompt} cancel={t('cancel')} onClose={() => setPrompt(null)} onSubmit={v => { setPrompt(null); prompt.run(v) }} />}
      {confirm && (
        <Modal title={confirm.title} onClose={() => setConfirm(null)} footer={
          <><button onClick={() => setConfirm(null)}>{t('cancel')}</button><button className="danger" onClick={() => { setConfirm(null); confirm.run() }}>{confirm.action}</button></>
        }>
          <p>{confirm.body}</p>
          {confirm.files.length > 0 && <ul>{confirm.files.map(f => <li key={f}>{f}</li>)}</ul>}
        </Modal>
      )}
      <Toasts list={toasts} repo={repo} close={id => setToasts(l => l.filter(x => x.id !== id))} onRemote={() => setShowProject(true)} />
    </div>
  )
}

/** A missing sign-in offers the remote address, while its project is the open one. */
function Toasts({ list, repo, close, onRemote }: { list: Toast[]; repo: string; close: (id: number) => void; onRemote: () => void }) {
  return (
    <div className="toasts" role="status">
      {list.map(x => (
        <div key={x.id} className={`toast${x.error ? ' bad' : ''}`}>
          <div>
            <pre>{x.text}</pre>
            {x.login && x.repo === repo && <button onClick={() => { close(x.id); onRemote() }}>{t('changeRemote')}</button>}
          </div>
          <IconButton icon="close" label={t('close')} onClick={() => close(x.id)} />
        </div>
      ))}
    </div>
  )
}
