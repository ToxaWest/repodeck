import { open } from '@tauri-apps/plugin-dialog'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, type Change, type Commit, type FilePair, type Identity, type Profile, type Status } from './api'
import { BranchMenu } from './BranchMenu'
import { InitDialog } from './InitDialog'
import { ProjectDialog } from './ProjectDialog'
import { Settings } from './Settings'
import { count, errorText, locale, setLang, t } from './i18n'
import { baseName, dirName, emptyConfig, pool, useStored, type Config } from './store'
import { FileRow, Icon, IconButton, Modal, Splitter } from './ui'

const Diff = lazy(() => import('./Diff'))

type Entry = { status?: Status; error?: string }
type Toast = { id: number; text: string; error: boolean }
type Selected = { file: Change; commit?: Commit }
type Confirm = { title: string; body: string; files: string[]; action: string; run: () => void }

const needsAttention = (e?: Entry) =>
  !!e?.error || (!!e?.status && (e.status.changes.length > 0 || e.status.unpushed > 0 || e.status.otherUnpushed.length > 0))

export function App() {
  const [config, setConfig] = useStored<Config>('config', emptyConfig)
  setLang(config.lang)
  const [selectedRepo, setRepo] = useStored<string>('repo', '')
  const [drafts, setDrafts] = useStored<Record<string, string>>('drafts', {})
  const [onlyAttention, setOnlyAttention] = useStored('onlyAttention', true)
  const [sideBySide, setSideBySide] = useStored('sideBySide', true)
  const [leftW, setLeftW] = useStored('leftW', 290)
  const [midW, setMidW] = useStored('midW', 370)

  const [entries, setEntries] = useState<Record<string, Entry>>({})
  const [busy, setBusy] = useState<Record<string, string>>({})
  const [scanning, setScanning] = useState(false)
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState<'changes' | 'commits'>('changes')
  const [commits, setCommits] = useState<Commit[]>([])
  const [openCommit, setOpenCommit] = useState<{ hash: string; files: Change[] } | null>(null)
  const [selected, setSelected] = useState<Selected | null>(null)
  const [pair, setPair] = useState<{ key: string; pair: FilePair } | null>(null)
  const [checks, setChecks] = useState<Record<string, boolean>>({})
  const [amend, setAmend] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [showProject, setShowProject] = useState(false)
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

  const toast = useCallback((text: string, error = false) => {
    const id = Date.now() + Math.random()
    setToasts(l => [...l.slice(-3), { id, text, error }])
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
      if (done) toast(`${baseName(path)}: ${done}`)
    } catch (e) {
      success = false
      toast(`${baseName(path)}: ${errorText(e)}`, true)
    }
    await refresh(path)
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
    const fast = setInterval(() => {
      if (!document.hidden && repoRef.current && !busyRef.current[repoRef.current]) void refresh(repoRef.current)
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
    setSelected(null); setChecks({}); setAmend(false); setOpenCommit(null); setCommits([]); setShowBranches(false)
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
      let next: FilePair
      try {
        next = selected.commit
          ? await api.commitPair(repo, selected.commit.hash, selected.file)
          : await api.worktreePair(repo, selected.file)
      } catch (e) {
        next = { original: '', modified: '', note: errorText(e) }
      }
      if (!stale) setPair(p => (p?.key === key && JSON.stringify(p.pair) === JSON.stringify(next) ? p : { key, pair: next }))
    }
    void load()
    const timer = selected.commit ? undefined : setInterval(() => !document.hidden && void load(), 3000)
    return () => { stale = true; clearInterval(timer) }
  }, [key, selected]) // eslint-disable-line

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return config.repos.filter(p => (q ? p.toLowerCase().includes(q) : !onlyAttention || p === repo || needsAttention(entries[p])))
  }, [config.repos, entries, onlyAttention, query, repo])

  // Tracked changes are ticked from the start, new files are not, as in WebStorm.
  const isChecked = (c: Change) => checks[c.path] ?? c.kind !== 'untracked'
  const picked = changes.filter(isChecked)
  const tracked = changes.filter(c => c.kind !== 'untracked')
  const untracked = changes.filter(c => c.kind === 'untracked')
  const message = drafts[repo] ?? ''
  const setMessage = (path: string, text: string) => setDrafts(d => ({ ...d, [path]: text }))
  const isBusy = !!busy[repo]
  const canCommit = !isBusy && !!message.trim() && (picked.length > 0 || amend)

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
        <Toasts list={toasts} close={id => setToasts(l => l.filter(x => x.id !== id))} />
      </div>
    )
  }

  return (
    <div className="app">
      <aside style={{ width: leftW }}>
        <div className="bar">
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
          {visible.map(p => {
            const e = entries[p]
            const s = e?.status
            return (
              <button key={p} className={`repo${p === repo ? ' active' : ''}`} onClick={() => setRepo(p)} title={e?.error ?? p}>
                <span className="line">
                  <span className="ellipsis grow">{baseName(p)}</span>
                  {busy[p] && <span className="muted">{busy[p]}</span>}
                  {e?.error && <span className="badge bad">{t('error')}</span>}
                  {!!s?.changes.length && <span className="badge changed" title={t('uncommitted', count('file', s.changes.length))}>{s.changes.length}</span>}
                  {!!s?.unpushed && <span className="badge ahead" title={t('notPushed', count('commit', s.unpushed))}>↑{s.unpushed}</span>}
                  {!!s?.behind && <span className="badge" title={t('canPull', count('commit', s.behind))}>↓{s.behind}</span>}
                </span>
                <span className="line muted small">
                  <span className="ellipsis grow">{tilde(dirName(p))}</span>
                  <span className="ellipsis branch">{s && (s.branch ?? 'detached')}</span>
                </span>
                {!!s?.otherUnpushed.length && <span className="small warn ellipsis">{t('otherUnpushed', s.otherUnpushed.join(', '))}</span>}
              </button>
            )
          })}
          {!visible.length && !scanning && (
            <p className="empty">{!config.repos.length ? t('noRepos') : query ? t('nothingFound') : t('allClean')}</p>
          )}
          {scanning && <p className="empty">{t('scanning')}</p>}
        </div>
      </aside>
      <Splitter width={leftW} setWidth={setLeftW} />

      {!repo ? <main className="empty-main"><p className="muted">{t('pickProject')}</p></main> : (
        <main>
          <header>
            <strong className="ellipsis">{baseName(repo)}</strong>
            <div className="rel">
              <button className="ghost" disabled={isBusy || !status} onClick={() => setShowBranches(v => !v)}><Icon name="branch" />{status?.branch ?? 'detached HEAD'}</button>
              {showBranches && <BranchMenu repo={repo} onClose={() => setShowBranches(false)} onPick={(name, mode) => {
                setShowBranches(false)
                void act(repo, 'Checkout…', () => api.switchBranch(repo, name, mode), t('onBranch', name))
              }} />}
            </div>
            {status?.operation && <span className="badge bad">{t('inProgress', status.operation)}</span>}
            <span className="grow muted ellipsis">{busy[repo]}</span>
            <button className="ghost" onClick={() => void api.openIn(repo, 'webstorm').catch(e => toast(errorText(e), true))}>WebStorm</button>
            <IconButton icon="settings" label={t('projectSettings')} onClick={() => setShowProject(true)} />
            <IconButton icon="folder" label={t('openFolder')} onClick={() => void api.openIn(repo, 'files').catch(e => toast(errorText(e), true))} />
            <button className="ghost" disabled={isBusy} onClick={() => void act(repo, 'Fetch…', () => api.fetch(repo), t('fetched'))}><Icon name="fetch" />Fetch</button>
            {status && status.ahead > 0 && status.behind > 0 ? (
              <button className="ghost" disabled={isBusy} title={t('diverged')} onClick={() => void act(repo, 'Pull…', () => api.pull(repo, true), t('pulled'))}><Icon name="down" />{t('pullRebase')} {status.behind}</button>
            ) : (
              <button className="ghost" disabled={isBusy || !status?.upstream} onClick={() => void act(repo, 'Pull…', () => api.pull(repo, false), t('pulled'))}><Icon name="down" />Pull {status?.behind || ''}</button>
            )}
            <button className={status?.unpushed ? 'primary' : 'ghost'} disabled={isBusy || !status?.unpushed || !status.pushTarget} title={status?.pushTarget ? t('pushTo', status.pushTarget) : t('noTarget')} onClick={() => void doPush(repo)}><Icon name="up" />Push {status?.unpushed || ''}</button>
          </header>
          <div className="cols">
            <section className="mid" style={{ width: midW }}>
              <div className="tabs" role="tablist">
                <button role="tab" aria-selected={tab === 'changes'} onClick={() => setTab('changes')}>{t('changes')} <b>{changes.length || ''}</b></button>
                <button role="tab" aria-selected={tab === 'commits'} onClick={() => setTab('commits')}>{t('unpushedTab')} <b>{status?.unpushed || ''}</b></button>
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
                        <input type="checkbox" checked={amend} disabled={!status?.unpushed || !!status.operation} onChange={e => void toggleAmend(e.target.checked)} />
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
              ) : (
                <div className="scroll">
                  {commits.map(c => (
                    <div key={c.hash}>
                      <button className={`repo${openCommit?.hash === c.hash ? ' open' : ''}`} aria-expanded={openCommit?.hash === c.hash} title={c.body || c.subject} onClick={() => void toggleCommit(c)}>
                        <span className="ellipsis">{c.subject}</span>
                        <span className="muted small ellipsis">{c.hash.slice(0, 8)} · {c.author} · {new Date(c.time * 1000).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' })}</span>
                      </button>
                      {openCommit?.hash === c.hash && openCommit.files.map(f => (
                        <FileRow key={f.path} file={f} active={selected?.commit?.hash === c.hash && selected.file.path === f.path} onSelect={() => setSelected({ file: f, commit: c })} />
                      ))}
                    </div>
                  ))}
                  {!commits.length && <p className="empty">{t('branchPushed')}</p>}
                </div>
              )}
            </section>
            <Splitter width={midW} setWidth={setMidW} />
            <section className="diff">
              {selected && pair ? (
                <>
                  <div className="bar">
                    <span className="ellipsis grow" title={selected.file.path}>{selected.file.path}</span>
                    {selected.commit && <span className="muted">{selected.commit.hash.slice(0, 8)}</span>}
                    <IconButton icon="split" label={t('twoColumns')} active={sideBySide} onClick={() => setSideBySide(v => !v)} />
                  </div>
                  {pair.pair.note
                    ? <p className="empty">{errorText(pair.pair.note)}</p>
                    : <Suspense fallback={null}><Diff pair={pair.pair} path={pair.key.split('\n').slice(2).join('\n')} key={pair.key} sideBySide={sideBySide} /></Suspense>}
                </>
              ) : <p className="empty">{t('pickFile')}</p>}
            </section>
          </div>
        </main>
      )}

      {showProject && repo && identity && (
        <ProjectDialog
          repo={repo} identity={identity} profiles={config.profiles} home={home} busy={isBusy}
          onIdentity={saveIdentity} onRemote={saveRemote} onRemoveRemote={askRemoveRemote} onClose={() => setShowProject(false)}
        />
      )}
      {initDir && <InitDialog dir={initDir} onCreate={createRepo} onClose={() => setInitDir('')} />}
      {showSettings && <Settings config={config} onClose={() => setShowSettings(false)} onSave={c => { setShowSettings(false); setConfig(c); void scan(c) }} />}
      {confirm && (
        <Modal title={confirm.title} onClose={() => setConfirm(null)} footer={
          <><button onClick={() => setConfirm(null)}>{t('cancel')}</button><button className="danger" onClick={() => { setConfirm(null); confirm.run() }}>{confirm.action}</button></>
        }>
          <p>{confirm.body}</p>
          {confirm.files.length > 0 && <ul>{confirm.files.map(f => <li key={f}>{f}</li>)}</ul>}
        </Modal>
      )}
      <Toasts list={toasts} close={id => setToasts(l => l.filter(x => x.id !== id))} />
    </div>
  )
}

function Toasts({ list, close }: { list: Toast[]; close: (id: number) => void }) {
  return (
    <div className="toasts" role="status">
      {list.map(x => (
        <div key={x.id} className={`toast${x.error ? ' bad' : ''}`}>
          <pre>{x.text}</pre>
          <IconButton icon="close" label={t('close')} onClick={() => close(x.id)} />
        </div>
      ))}
    </div>
  )
}
