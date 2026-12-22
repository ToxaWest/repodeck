import { lazy, Suspense, useEffect, useState, type KeyboardEvent } from 'react'
import { api, type FilePair, type Version } from './api'
import { DiffPane } from './DiffPane'
import { errorText, locale, t } from './i18n'
import { useStored } from './store'
import { Modal } from './ui'

const BlameView = lazy(() => import('./BlameView'))

/** `current` is the name in the working folder, if it differs from the one with the history. */
export type FileAt = { path: string; current?: string; rev: string | null; tab: 'history' | 'blame' }

export function FileDialog({ repo, file, sideBySide, setSideBySide, onRestore, onCommit, onClose }: {
  repo: string
  file: FileAt
  sideBySide: boolean
  setSideBySide: (v: boolean) => void
  onRestore: (v: Version) => void
  onCommit: (hash: string) => void
  onClose: () => void
}) {
  const [tab, setTab] = useState(file.tab)
  const [list, setList] = useState<Version[] | null>(null)
  const [error, setError] = useState('')
  const [at, setAt] = useState(0)
  const [withCurrent, setWithCurrent] = useStored('historyWithCurrent', false)
  const [pair, setPair] = useState<{ key: string; pair: FilePair } | null>(null)
  useEffect(() => {
    api.versions(repo, file.path, file.rev).then(setList, e => setError(errorText(e)))
  }, [repo, file])

  const v = list?.[at]
  const key = v ? `${v.hash}\n${withCurrent}` : ''
  useEffect(() => {
    if (!v) return
    let stale = false
    const read = withCurrent ? api.versionPair(repo, v.hash, v.path, file.current ?? file.path) : api.commitPair(repo, v.hash, v)
    read.then(
      p => !stale && setPair({ key, pair: p }),
      e => !stale && setPair({ key, pair: { original: '', modified: '', note: errorText(e), editable: false } }),
    )
    return () => { stale = true }
  }, [key]) // eslint-disable-line

  const move = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (!step || !list?.length) return
    e.preventDefault()
    const next = Math.min(list.length - 1, Math.max(0, at + step))
    setAt(next)
    const row = e.currentTarget.children[next] as HTMLElement | undefined
    row?.focus()
  }
  return (
    <Modal wide title={file.path + (file.rev ? ` (${t('upTo', file.rev.slice(0, 8))})` : '')} onClose={onClose} footer={<button onClick={onClose}>{t('close')}</button>}>
      <div className="line merge-bar">
        <div className="seg views">
          <button aria-pressed={tab === 'history'} onClick={() => setTab('history')}>{t('history')}</button>
          <button aria-pressed={tab === 'blame'} onClick={() => setTab('blame')}>Blame</button>
        </div>
        <span className="grow" />
        {tab === 'history' && v && (
          <>
            <label className="check"><input type="checkbox" checked={withCurrent} onChange={e => setWithCurrent(e.target.checked)} />{t('withCurrent')}</label>
            <button onClick={() => onCommit(v.hash)}>{t('showInLog')}</button>
            <button disabled={v.kind === 'deleted'} onClick={() => onRestore(v)}>{t('restoreVersion')}</button>
          </>
        )}
      </div>
      {tab === 'blame' ? (
        <Suspense fallback={null}><BlameView repo={repo} path={file.path} rev={file.rev} onCommit={onCommit} /></Suspense>
      ) : (
        <div className="history">
          <div className="history-list" role="listbox" aria-label={t('history')} onKeyDown={move}>
            {error && <p className="error">{error}</p>}
            {list?.map((c, i) => (
              <button key={c.hash} role="option" aria-selected={i === at} className={`repo${i === at ? ' active' : ''}`} title={c.subject} onClick={() => setAt(i)}>
                <span className="ellipsis">{c.subject}</span>
                <span className="muted small ellipsis">{new Date(c.time * 1000).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' })} · {c.author}</span>
                {c.orig && <span className="warn small ellipsis" title={c.orig}>{t('renamedFrom', c.orig)}</span>}
              </button>
            ))}
            {list?.length === 0 && <p className="empty">{t('noHistory')}</p>}
          </div>
          <div className="diff">
            {v && pair && (
              <DiffPane id={pair.key} pair={pair.pair} path={withCurrent ? `${v.hash.slice(0, 8)} → ${t('currentFile')}` : v.path} name={v.path} hash={v.hash}
                image={withCurrent ? { repo, before: { rev: v.hash, path: v.path }, after: { rev: null, path: file.current ?? file.path } } : { repo, before: { rev: `${v.hash}^`, path: v.orig ?? v.path }, after: { rev: v.hash, path: v.path } }}
                sideBySide={sideBySide} setSideBySide={setSideBySide} />
            )}
          </div>
        </div>
      )}
    </Modal>
  )
}
