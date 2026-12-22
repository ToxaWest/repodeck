import { lazy, Suspense, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { api, type Change, type FilePair, type Match, type SearchHow } from './api'
import type { Edit } from './autosave'
import type { Place } from './CodeView'
import { buildTree, isEnv, parents, treeRows } from './files'
import { errorText, t } from './i18n'
import { ImageDiff, isImage, isSvg } from './ImageDiff'
import { Rows } from './Rows'
import { baseName, dirName, useStored } from './store'
import { Icon, IconButton, Splitter, type MenuItem } from './ui'

const CodeView = lazy(() => import('./CodeView'))

/** What to show from outside: a file, one that had another name (a folder too), or the search. A new object each time. */
export type FilesTarget = { path: string; from?: string } | { search: true } | { removed: string }
type Memory = { open: Set<string>; path: string; tab: 'tree' | 'search'; query: string }
/** Where one was in every project, until the app is closed. */
const memory = new Map<string, Memory>()
/** Coming back to this view must not repeat an old request. */
const done = new WeakSet<FilesTarget>()

export function FilesView({ repo, version, changes, target, fileMenu, dirMenu, openMenu, onHistory, onBlame, onCopy, onNew, onSave }: {
  repo: string
  /** Changes when the status does. */
  version: unknown
  changes: Change[]
  target: FilesTarget | null
  fileMenu: (f: Change, ignored: boolean) => MenuItem[]
  dirMenu: (path: string) => MenuItem[]
  openMenu: (e: MouseEvent, items: MenuItem[]) => void
  onHistory: (path: string) => void
  onBlame: (path: string) => void
  onCopy: (path: string) => void
  onNew: () => void
  onSave: (path: string, before: string, text: string) => Promise<boolean>
}) {
  const saved = memory.get(repo)
  const [open, setOpen] = useState(saved?.open ?? new Set<string>())
  const [path, setPath] = useState(saved?.path ?? '')
  const [tab, setTab] = useState(saved?.tab ?? 'tree')
  const [query, setQuery] = useState(saved?.query ?? '')
  useEffect(() => { memory.set(repo, { open, path, tab, query }) }, [repo, open, path, tab, query])

  const [width, setWidth] = useStored('filesW', 330)
  const [listing, setListing] = useState<{ files: string[]; ignored: string[] }>({ files: [], ignored: [] })
  const [showIgnored, setShowIgnored] = useStored('showIgnored', false)
  /** What is in the unfolded ignored folders. */
  const [inside, setInside] = useState<Record<string, string[]>>({})
  const [error, setError] = useState('')
  const [place, setPlace] = useState<Place | null>(null)
  /** The row the keyboard is on: a file or a folder. */
  const [cursor, setCursor] = useState(path)
  useEffect(() => {
    let stale = false
    api.listFiles(repo).then(f => { if (!stale) { setListing(f); setError('') } }, e => !stale && setError(errorText(e)))
    return () => { stale = true }
  }, [repo, version, target])

  const searchBox = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!target || done.has(target)) return
    done.add(target)
    if ('search' in target) {
      setTab('search')
      // The input appears only after the tab does.
      requestAnimationFrame(() => searchBox.current?.select())
    } else if ('removed' in target) {
      setPath(p => (`${p}/`.startsWith(`${target.removed}/`) ? '' : p))
    } else if (target.from) {
      const { from, path: to } = target
      const moved = (p: string) => (`${p}/`.startsWith(`${from}/`) ? to + p.slice(from.length) : p)
      setPath(moved)
      setCursor(to)
      setOpen(o => new Set([...[...o].map(moved), ...parents(to)]))
    } else {
      setTab('tree')
      setPlace(null)
      setPath(target.path)
      setCursor(target.path)
      setOpen(o => new Set([...o, ...parents(target.path)]))
    }
  }, [target])

  const kinds = useMemo(() => new Map(changes.map(c => [c.path, c.kind])), [changes])
  const changedDirs = useMemo(() => new Set(changes.flatMap(c => parents(c.path))), [changes])
  const ignored = useMemo(() => new Set(listing.ignored.map(p => p.replace(/\/$/, ''))), [listing])
  const isIgnored = (p: string) => ignored.size > 0 && (ignored.has(p) || parents(p).some(d => ignored.has(d)))
  const unfolded = showIgnored ? [...open].filter(isIgnored).sort().join('\n') : ''
  useEffect(() => {
    if (!unfolded) return
    let stale = false
    const dirs = unfolded.split('\n')
    // A folder that is gone by now is simply empty.
    void Promise.all(dirs.map(d => api.listDir(repo, d).catch(() => []))).then(all => !stale && setInside(Object.fromEntries(dirs.map((d, i) => [d, all[i]]))))
    return () => { stale = true }
  }, [repo, unfolded, listing])
  const tree = useMemo(() => buildTree([
    ...listing.files,
    ...(showIgnored ? [...listing.ignored, ...Object.values(inside).flat()] : listing.ignored.filter(isEnv)),
  ]), [listing, showIgnored, inside])
  const rows = useMemo(() => treeRows(tree, open), [tree, open])
  const at = rows.findIndex(r => r.path === cursor)

  const toggle = (dir: string, on = !open.has(dir)) => setOpen(o => { const n = new Set(o); if (on) n.add(dir); else n.delete(dir); return n })
  const pick = (i: number) => {
    const r = rows[i]
    if (!r) return
    setCursor(r.path)
    if (!r.dir) { setPlace(null); setPath(r.path) }
  }
  const keys = (e: KeyboardEvent) => {
    const r = rows[at]
    if (e.key === 'ArrowDown') pick(Math.min(rows.length - 1, at + 1))
    else if (e.key === 'ArrowUp') pick(Math.max(0, at - 1))
    else if (e.key === 'ArrowRight' && r?.dir) { if (r.open) pick(at + 1); else toggle(r.path, true) }
    else if (e.key === 'ArrowLeft' && r?.dir && r.open) toggle(r.path, false)
    else if (e.key === 'ArrowLeft' && r) { if (dirName(r.path)) setCursor(dirName(r.path)) }
    else if (e.key === 'Enter' && r?.dir) toggle(r.path)
    else return
    e.preventDefault()
  }
  const change = (p: string): Change => changes.find(c => c.path === p) ?? { path: p, orig: null, kind: isIgnored(p) ? 'untracked' : 'modified' }

  return (
    <div className="cols">
      <section className="mid" style={{ width }}>
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'tree'} onClick={() => setTab('tree')}>{t('files')}</button>
          <button role="tab" aria-selected={tab === 'search'} onClick={() => setTab('search')}>{t('textSearch')}</button>
          <span className="grow" />
          {tab === 'tree' && <>
            <IconButton icon="plus" label={t('newFile')} onClick={onNew} />
            <IconButton icon="eye" label={t('showIgnored')} active={showIgnored} onClick={() => setShowIgnored(v => !v)} />
          </>}
        </div>
        {error && <p className="error">{error}</p>}
        {tab === 'tree' ? (
          <Rows count={rows.length} current={at} role="tree" label={t('files')} onKeyDown={keys} render={i => {
            const r = rows[i]
            const kind = r.dir ? (changedDirs.has(r.path) ? 'modified' : '') : (kinds.get(r.path) ?? '')
            return (
              <button role="treeitem" aria-expanded={r.dir ? r.open : undefined} aria-selected={r.path === cursor} aria-level={r.depth + 1} tabIndex={-1}
                className={`tree-row${r.path === cursor ? ' active' : ''}`} style={{ paddingLeft: 8 + r.depth * 14 }} title={r.path}
                onClick={() => { pick(i); if (r.dir) toggle(r.path) }}
                onContextMenu={e => openMenu(e, r.dir ? dirMenu(r.path) : fileMenu(change(r.path), isIgnored(r.path)))}>
                <span className={`arrow${r.open ? ' open' : ''}`}>{r.dir && <Icon name="chevron" />}</span>
                {r.dir && <Icon name="folder" />}
                <span className={`ellipsis ${isIgnored(r.path) ? 'muted' : `k-${kind}`}`}>{r.name}</span>
              </button>
            )
          }} />
        ) : (
          <Search repo={repo} query={query} setQuery={setQuery} input={searchBox} path={path} place={place}
            onOpen={(m, length) => { setPath(m.path); setCursor(m.path); setOpen(o => new Set([...o, ...parents(m.path)])); setPlace({ line: m.line, column: m.column, length }) }} />
        )}
      </section>
      <Splitter width={width} setWidth={setWidth} />
      <section className="diff">
        {path ? (
          <FilePane key={path} repo={repo} path={path} place={place} tracked={kinds.get(path) !== 'untracked' && !isIgnored(path)} onSave={(before, text) => onSave(path, before, text)}
            onHistory={() => onHistory(path)} onBlame={() => onBlame(path)} onCopy={() => onCopy(path)} />
        ) : <p className="empty">{t('pickAnyFile')}</p>}
      </section>
    </div>
  )
}

function FilePane({ repo, path, place, tracked, onSave, onHistory, onBlame, onCopy }: {
  repo: string; path: string; place: Place | null; tracked: boolean; onSave: Edit['save']; onHistory: () => void; onBlame: () => void; onCopy: () => void
}) {
  const [file, setFile] = useState<FilePair | null>(null)
  const [svgAsImage, setSvgAsImage] = useStored('svgAsImage', false)
  /** Grows with every edit: what was read before one is out of date. */
  const edits = useRef(0)
  useEffect(() => {
    let stale = false
    let asking = false
    const load = async () => {
      if (asking) return
      asking = true
      const started = edits.current
      const next = await api.readFile(repo, path).catch((e): FilePair => ({ original: '', modified: '', note: errorText(e), editable: false }))
      asking = false
      if (!stale && started === edits.current) setFile(f => (JSON.stringify(f) === JSON.stringify(next) ? f : next))
    }
    void load()
    const timer = setInterval(() => !document.hidden && void load(), 3000)
    return () => { stale = true; clearInterval(timer) }
  }, [repo, path])
  const edit: Edit = {
    touch: () => { edits.current++ },
    save: async (before, text) => {
      const ok = await onSave(before, text)
      edits.current++
      if (ok) setFile(f => f && { ...f, modified: text })
      return ok
    },
  }
  const svg = isSvg(path) && !file?.note
  const picture = isImage(path) && (!svg || svgAsImage) && file?.note !== errorText('@gone')
  return (
    <>
      <div className="bar">
        <span className="ellipsis grow" title={path}>{path}</span>
        {file && !file.note && !picture && <span className="muted small">{file.editable ? t('editable') : t('readOnly')}</span>}
        {svg && <button className="link" onClick={() => setSvgAsImage(v => !v)}>{svgAsImage ? t('showCode') : t('showImage')}</button>}
        <IconButton icon="copy" label={t('copyPath')} onClick={onCopy} />
        <IconButton icon="user" label={t('showBlame')} disabled={!tracked || !file || !!file.note} onClick={onBlame} />
        <IconButton icon="history" label={t('showHistory')} disabled={!tracked} onClick={onHistory} />
      </div>
      {!file ? null : picture ? <ImageDiff repo={repo} before={null} after={{ rev: null, path }} version={file} />
        : file.note ? <p className="empty">{errorText(file.note)}</p>
          : <Suspense fallback={null}><CodeView text={file.modified} path={path} place={place} edit={file.editable ? edit : undefined} /></Suspense>}
    </>
  )
}

type Line = { file: string; count: number } | { match: Match }

function Search({ repo, query, setQuery, input, path, place, onOpen }: {
  repo: string
  query: string
  setQuery: (q: string) => void
  input: React.RefObject<HTMLInputElement | null>
  path: string
  place: Place | null
  onOpen: (m: Match, length: number) => void
}) {
  const [how, setHow] = useStored<SearchHow>('searchHow', { case: false, word: false, regex: false })
  const [found, setFound] = useState<{ list: Match[]; more: boolean; length: (m: Match) => number } | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    setError('')
    if (query.trim().length < 2) { setFound(null); setBusy(false); return }
    let stale = false
    setBusy(true)
    const timer = setTimeout(() => {
      // Git does not say how long a match is.
      let pattern: RegExp | null = null
      if (how.regex) try { pattern = new RegExp(query, how.case ? 'y' : 'iy') } catch { /* Git has its own syntax. */ }
      const length = (m: Match) => {
        if (!how.regex) return query.length
        if (!pattern) return 0
        pattern.lastIndex = m.at
        return pattern.exec(m.text)?.[0].length ?? 0
      }
      api.search(repo, query, how).then(
        r => { if (!stale) { setFound({ ...r, length }); setBusy(false) } },
        e => { if (!stale) { setFound(null); setError(errorText(e)); setBusy(false) } },
      )
    }, 250)
    return () => { stale = true; clearTimeout(timer) }
  }, [repo, query, how])

  const lines = useMemo(() => {
    const out: Line[] = []
    let head = null as { file: string; count: number } | null
    for (const match of found?.list ?? []) {
      if (head?.file !== match.path) out.push((head = { file: match.path, count: 0 }))
      head.count++
      out.push({ match })
    }
    return out
  }, [found])
  const at = lines.findIndex(l => 'match' in l && l.match.path === path && l.match.line === place?.line)
  const files = lines.length - (found?.list.length ?? 0)
  const keys = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    e.preventDefault()
    for (let i = at + step; i >= 0 && i < lines.length; i += step) {
      const l = lines[i]
      if ('match' in l) return onOpen(l.match, found!.length(l.match))
    }
  }
  const option = (key: keyof SearchHow, text: string, label: string) => (
    <button className="icon-btn how" aria-pressed={how[key]} title={label} aria-label={label} onClick={() => setHow(h => ({ ...h, [key]: !h[key] }))}>{text}</button>
  )
  return (
    <>
      <div className="log-filters">
        <input ref={input} autoFocus placeholder={t('searchInFiles')} aria-label={t('searchInFiles')} value={query} onChange={e => setQuery(e.target.value)} onKeyDown={keys} />
        {option('case', 'Aa', t('matchCase'))}{option('word', 'W', t('wholeWord'))}{option('regex', '.*', t('regex'))}
      </div>
      {error && <p className="error">{error}</p>}
      <p className="muted small found" aria-live="polite">
        {busy ? t('searching') : !found ? '' : !found.list.length ? t('nothingFound') : t(found.more ? 'foundMore' : 'found', found.list.length, files)}
      </p>
      <Rows count={lines.length} current={at} role="listbox" label={t('textSearch')} onKeyDown={keys} render={i => {
        const l = lines[i]
        if ('file' in l) return <div className="tree-row found-file" title={l.file}><span>{baseName(l.file)}</span><span className="muted ellipsis grow">{dirName(l.file)}</span><span className="muted">{l.count}</span></div>
        const { match: m } = l
        const end = m.at + found!.length(m)
        return (
          <button role="option" aria-selected={i === at} tabIndex={-1} className={`tree-row found-line${i === at ? ' active' : ''}`} title={m.text} onClick={() => onOpen(m, end - m.at)}>
            <span className="muted">{m.line}</span>
            <code className="ellipsis">{m.text.slice(Math.max(0, m.at - 24), m.at)}<mark>{m.text.slice(m.at, end)}</mark>{m.text.slice(end)}</code>
          </button>
        )
      }} />
    </>
  )
}
