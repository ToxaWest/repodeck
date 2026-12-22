import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { api, type Branch, type Change, type FilePair, type LogEntry } from './api'
import { DiffPane } from './DiffPane'
import { layout, type Row } from './graph'
import { count, errorText, locale, t } from './i18n'
import { dirName, useStored } from './store'
import { FileRow, Icon, IconButton, Splitter, type MenuItem } from './ui'

const ROW = 26
const LANE = 13
const MAX_LANES = 16
const PAGE = 300
const COLORS = ['#e8b339', '#c77dff', '#4ecdc4', '#70aeff', '#f0883e', '#73bd79', '#f07178', '#9aa5ce']
const color = (n: number) => COLORS[n % COLORS.length]
const x = (lane: number) => lane * LANE + 10
const when = (time: number) => new Date(time * 1000).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' })

function Graph({ row, width, head }: { row: Row; width: number; head: boolean }) {
  const mid = ROW / 2
  return (
    <svg width={width} height={ROW} aria-hidden="true">
      <g fill="none" strokeWidth="1.8">
        {row.top.map((l, i) => <path key={`t${i}`} stroke={color(l.color)} d={`M${x(l.from)} 0L${x(l.to)} ${mid}`} />)}
        {row.bottom.map((l, i) => <path key={`b${i}`} stroke={color(l.color)} d={`M${x(l.from)} ${mid}L${x(l.to)} ${ROW}`} />)}
      </g>
      {head && <circle cx={x(row.col)} cy={mid} r="7" fill="#1e1f22" stroke={color(row.color)} strokeWidth="1.5" />}
      <circle cx={x(row.col)} cy={mid} r="4" fill={color(row.color)} />
    </svg>
  )
}

function Refs({ refs }: { refs: string[] }) {
  if (!refs.length) return null
  const names = refs.filter(r => r !== 'HEAD').map(r => ({
    name: r.replace(/^refs\/(heads|remotes|tags)\//, ''),
    kind: r.startsWith('refs/heads/') ? 'local' : r.startsWith('refs/tags/') ? 'tag' : '',
  }))
  return (
    <span className="line" title={names.map(n => n.name).join('\n')}>
      {refs.includes('HEAD') && <span className="ref head">HEAD</span>}
      {names.slice(0, 2).map(n => <span key={n.kind + n.name} className={`ref ${n.kind}`}>{n.name}</span>)}
      {names.length > 2 && <span className="ref">+{names.length - 2}</span>}
    </span>
  )
}

export function LogView({ repo, version, rev: changed, sideBySide, setSideBySide, notify, onCheckout, branchMenu, commitMenu, fileMenu, openMenu, onHistory, focus, uncommitted, onUncommitted }: {
  repo: string
  /** Changes when the project changes, so the log is read again. */
  version: unknown
  rev: number
  sideBySide: boolean
  setSideBySide: (v: boolean) => void
  notify: (text: string, error?: boolean) => void
  onCheckout: (name: string, mode: 'local' | 'track') => void
  branchMenu: (b: Branch, checkout: () => void) => MenuItem[]
  commitMenu: (c: LogEntry) => MenuItem[]
  /** How many files are changed and not in any commit. */
  uncommitted: number
  onUncommitted: () => void
  fileMenu: (f: Change, rev: string) => MenuItem[]
  onHistory: (path: string, rev: string) => void
  /** A commit to find and show; a new object each time. */
  focus: { hash: string } | null
  openMenu: (e: MouseEvent, items: MenuItem[]) => void
}) {
  const [branchW, setBranchW] = useStored('logBranchW', 230)
  const [infoW, setInfoW] = useStored('logInfoW', 340)
  const [branches, setBranches] = useState<Branch[]>([])
  const [branchQ, setBranchQ] = useState('')
  const [rev, setRev] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [author, setAuthor] = useState('')
  const [filter, setFilter] = useState({ text: '', author: '' })
  const [entries, setEntries] = useState<LogEntry[]>([])
  const [more, setMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [reload, setReload] = useState(0)
  const [hash, setHash] = useState('')
  const [files, setFiles] = useState<Change[]>([])
  const [inBranches, setInBranches] = useState<string[]>([])
  const [file, setFile] = useState<Change | null>(null)
  const [pair, setPair] = useState<{ key: string; pair: FilePair } | null>(null)
  const [scroll, setScroll] = useState({ top: 0, height: 600 })
  const box = useRef<HTMLDivElement>(null)
  const loaded = useRef(0)
  loaded.current = entries.length
  const run = useRef(0)

  useEffect(() => {
    const timer = setTimeout(() => setFilter({ text, author }), 300)
    return () => clearTimeout(timer)
  }, [text, author])

  useEffect(() => {
    if (!focus) return
    setRev(null); setAuthor(''); setText(focus.hash); setFilter({ text: focus.hash, author: '' }); setHash(focus.hash)
  }, [focus])

  const load = useCallback(async (skip: number, limit: number) => {
    const id = ++run.current
    setLoading(true)
    try {
      const page = await api.log(repo, { rev, ...filter, skip, limit })
      if (id !== run.current) return
      setEntries(old => (skip ? [...old, ...page.filter(p => !old.some(o => o.hash === p.hash))] : page))
      setMore(page.length >= limit)
    } catch (e) {
      if (id === run.current) notify(errorText(e), true)
    }
    if (id === run.current) setLoading(false)
  }, [repo, rev, filter, notify])

  // A new question starts from the top; a change in the project keeps what is on screen.
  const question = `${rev}\n${filter.text}\n${filter.author}`
  const asked = useRef('')
  useEffect(() => {
    const same = asked.current === question
    asked.current = question
    if (!same) box.current?.scrollTo(0, 0)
    void load(0, same ? Math.max(PAGE, loaded.current) : PAGE)
  }, [load, question, version, changed, reload])
  useEffect(() => { api.branches(repo).then(setBranches, e => notify(errorText(e), true)) }, [repo, version, changed, reload, notify])

  const entry = entries.find(e => e.hash === hash)
  useEffect(() => {
    setFiles([]); setInBranches([]); setFile(null)
    if (!hash) return
    let stale = false
    api.commitFiles(repo, hash).then(f => !stale && setFiles(f), e => !stale && notify(errorText(e), true))
    api.containing(repo, hash).then(b => !stale && setInBranches(b), () => {})
    return () => { stale = true }
  }, [repo, hash, notify])

  const key = file ? `${hash}\n${file.path}` : ''
  useEffect(() => {
    if (!file) return setPair(null)
    let stale = false
    api.commitPair(repo, hash, file).then(
      p => !stale && setPair({ key, pair: p }),
      e => !stale && setPair({ key, pair: { original: '', modified: '', note: errorText(e), editable: false } }),
    )
    return () => { stale = true }
  }, [key]) // eslint-disable-line

  useEffect(() => {
    const el = box.current!
    const watch = new ResizeObserver(() => setScroll({ top: el.scrollTop, height: el.clientHeight }))
    watch.observe(el)
    return () => watch.disconnect()
  }, [])

  // With a filter the commits are not neighbours, so lines between them would lie.
  const filtered = !!(filter.text.trim() || filter.author.trim())
  const rows = useMemo(() => (filtered ? [] : layout(entries)), [entries, filtered])
  const first = Math.max(0, Math.floor(scroll.top / ROW) - 10)
  const last = Math.min(entries.length, Math.ceil((scroll.top + scroll.height) / ROW) + 10)
  const lanes = Math.min(MAX_LANES, Math.max(1, ...rows.slice(first, last).map(r => r.width)))
  const nearEnd = more && !loading && last >= entries.length - 20
  useEffect(() => { if (nearEnd) void load(loaded.current, PAGE) }, [nearEnd, load])

  const authors = useMemo(() => [...new Set(entries.map(e => e.author))].sort(), [entries])
  const byDir = useMemo(() => {
    const m = new Map<string, Change[]>()
    for (const f of files) m.set(dirName(f.path), [...(m.get(dirName(f.path)) ?? []), f])
    return [...m].sort(([a], [b]) => a.localeCompare(b))
  }, [files])

  const move = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (!step || !entries.length) return
    e.preventDefault()
    const i = Math.min(entries.length - 1, Math.max(0, entries.findIndex(c => c.hash === hash) + step))
    setHash(entries[i].hash)
    const el = box.current!
    if (i * ROW < el.scrollTop) el.scrollTop = i * ROW
    else if ((i + 1) * ROW > el.scrollTop + el.clientHeight) el.scrollTop = (i + 1) * ROW - el.clientHeight
  }
  const copy = (h: string) => void navigator.clipboard.writeText(h).then(() => notify(`${h.slice(0, 8)}: ${t('copied')}`), e => notify(String(e), true))

  const locals = new Set(branches.filter(b => !b.remote).map(b => b.name))
  const branchList = (title: string, remote: boolean) => {
    const list = branches.filter(b => b.remote === remote && b.name.toLowerCase().includes(branchQ.trim().toLowerCase()))
      .sort((a, b) => Number(b.current) - Number(a.current) || a.name.localeCompare(b.name, undefined, { numeric: true }))
    if (!list.length) return null
    return (
      <>
        <h4>{title}</h4>
        {list.map(b => {
          const ref = `refs/${b.remote ? 'remotes' : 'heads'}/${b.name}`
          const short = b.name.slice(b.name.indexOf('/') + 1)
          const checkout = () => (!b.remote ? onCheckout(b.name, 'local') : locals.has(short) ? onCheckout(short, 'local') : onCheckout(b.name, 'track'))
          return (
            <button
              key={ref} className={`row${rev === ref ? ' active' : ''}`} title={`${b.name}\n${t('checkoutHint')}\n${t('actionsHint')}`} onClick={() => setRev(ref)}
              onContextMenu={e => openMenu(e, branchMenu(b, checkout))}
              onDoubleClick={() => !b.current && checkout()}
            >
              <Icon name="branch" />
              <span className={`ellipsis grow${b.current ? ' warn' : ''}`}>{b.name}</span>
              {b.behind > 0 && <span className="badge">↓{b.behind}</span>}
              {b.ahead > 0 && <span className="badge ahead">↑{b.ahead}</span>}
            </button>
          )
        })}
      </>
    )
  }

  return (
    <div className="log">
      <div className="log-top">
        <section className="mid log-branches" style={{ width: branchW }}>
          <div className="log-filters"><input placeholder={t('branchFilter')} aria-label={t('branchFilter')} value={branchQ} onChange={e => setBranchQ(e.target.value)} /></div>
          <div className="scroll">
            <button className={`row${rev === null ? ' active' : ''}`} onClick={() => setRev(null)}>{t('allBranches')}</button>
            <button className={`row${rev === 'HEAD' ? ' active' : ''}`} onClick={() => setRev('HEAD')}>{t('currentBranch')}</button>
            {branchList(t('local'), false)}
            {branchList(t('remote'), true)}
          </div>
        </section>
        <Splitter width={branchW} setWidth={setBranchW} />
        <section className="log-list">
          <div className="log-filters">
            <input placeholder={t('textOrHash')} aria-label={t('textOrHash')} value={text} onChange={e => setText(e.target.value)} />
            <input className="user" list="log-authors" placeholder={t('user')} aria-label={t('user')} value={author} onChange={e => setAuthor(e.target.value)} />
            <datalist id="log-authors">{authors.map(a => <option key={a} value={a} />)}</datalist>
            <IconButton icon="refresh" label={t('refreshLog')} spin={loading} onClick={() => setReload(n => n + 1)} />
          </div>
          {uncommitted > 0 && <button className="uncommitted" onClick={onUncommitted}>{t('uncommittedRow', count('file', uncommitted))}</button>}
          <div className="log-scroll" ref={box} tabIndex={0} role="listbox" aria-label={t('viewLog')} onKeyDown={move} onScroll={e => setScroll({ top: e.currentTarget.scrollTop, height: e.currentTarget.clientHeight })}>
            <div style={{ height: entries.length * ROW }} />
            {entries.slice(first, last).map((c, n) => {
              const i = first + n
              return (
                <div key={c.hash} role="option" aria-selected={c.hash === hash} className={`log-row${c.hash === hash ? ' active' : ''}`} style={{ top: i * ROW }} onClick={() => setHash(c.hash)}
                  onContextMenu={e => { setHash(c.hash); openMenu(e, [{ label: t('copyHash'), run: () => copy(c.hash) }, 'line', ...commitMenu(c)]) }}>
                  {rows[i] ? <Graph row={rows[i]} width={lanes * LANE + 8} head={c.refs.includes('HEAD')} /> : <span />}
                  <span className={`ellipsis grow${c.parents.length > 1 ? ' muted' : ''}`} title={c.subject}>{c.subject}</span>
                  <Refs refs={c.refs} />
                  <span className="who ellipsis muted">{c.author}</span>
                  <span className="when muted small">{when(c.time)}</span>
                </div>
              )
            })}
            {!entries.length && !loading && <p className="empty">{t('noCommits')}</p>}
          </div>
        </section>
        <Splitter width={infoW} setWidth={setInfoW} right />
        <section className="log-info" style={{ width: infoW }}>
          {!hash ? <p className="empty">{t('pickCommit')}</p> : (
            <>
              <div className="scroll">
                {byDir.map(([dir, list]) => (
                  <div key={dir}>
                    <p className="dir">{dir || '/'} · {count('file', list.length)}</p>
                    {list.map(f => <FileRow key={f.path} file={{ ...f }} active={file?.path === f.path} onSelect={() => setFile(f)} hideDir onMenu={e => openMenu(e, fileMenu(f, hash))} />)}
                  </div>
                ))}
              </div>
              {entry && (
                <div className="log-message">
                  <strong>{entry.subject}</strong>
                  {entry.body && <pre>{entry.body}</pre>}
                  <span className="muted"><button className="link" title={t('copyHash')} onClick={() => copy(hash)}>{hash.slice(0, 8)}</button> {entry.author} &lt;{entry.email}&gt;, {when(entry.time)}</span>
                  {inBranches.length > 0 && <span className="muted">{t('inBranches', inBranches.length, inBranches.slice(0, 12).join(', ') + (inBranches.length > 12 ? '…' : ''))}</span>}
                </div>
              )}
            </>
          )}
        </section>
      </div>
      {file && pair && (
        <section className="log-diff diff">
          <DiffPane id={pair.key} pair={pair.pair} path={pair.key.split('\n').slice(1).join('\n')} hash={hash} sideBySide={sideBySide} setSideBySide={setSideBySide}
            image={{ repo, before: { rev: `${hash}^`, path: file.orig ?? file.path }, after: { rev: hash, path: file.path } }}
            loadBlame={file.kind === 'added' ? undefined : () => api.blame(repo, file.orig ?? file.path, hash, true)} onHistory={() => onHistory(file.path, hash)} onClose={() => setFile(null)} />
        </section>
      )}
    </div>
  )
}
