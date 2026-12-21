import { lazy, Suspense, useEffect, useState } from 'react'
import { api, type Conflict } from './api'
import { findBlocks } from './conflicts'
import { errorText, t } from './i18n'

const MergeTool = lazy(() => import('./MergeTool'))

export function ConflictPane({ repo, path, operation, branch, busy, onResolve }: {
  repo: string
  path: string
  operation: string | null
  branch: string | null
  busy: boolean
  onResolve: (side: 'ours' | 'theirs' | 'text', text?: string) => Promise<boolean>
}) {
  const [c, setC] = useState<Conflict | null>(null)
  const [error, setError] = useState('')
  const [open, setOpen] = useState(false)
  useEffect(() => {
    let stale = false
    api.conflict(repo, path).then(x => !stale && setC(x), e => !stale && setError(errorText(e)))
    return () => { stale = true }
  }, [repo, path])
  // During a rebase the branch below is "ours" for Git, and the commit being moved is "theirs".
  const rebase = operation === 'rebase'
  const ours = rebase ? t('sideBase') : t('sideMine', branch ?? 'HEAD')
  const theirs = rebase ? t('sideMyCommit') : t('sideIncoming')
  const start = async () => {
    // The file may have been edited since it was read.
    try { setC(await api.conflict(repo, path)); setOpen(true) } catch (e) { setError(errorText(e)) }
  }
  // Someone, an agent for example, may have resolved it in the file itself.
  const done = !!c?.text && c.ours !== null && c.theirs !== null && !findBlocks(c.merged.split(/\r?\n/)).length
  const useFile = async () => {
    try {
      const fresh = await api.conflict(repo, path)
      setC(fresh)
      if (!findBlocks(fresh.merged.split(/\r?\n/)).length) await onResolve('text', fresh.merged)
    } catch (e) { setError(errorText(e)) }
  }
  return (
    <div className="conflict">
      <h3 className="wrap">{t('conflictIn', path)}</h3>
      {error && <p className="error">{error}</p>}
      {c && (
        <>
          {c.ours === null && <p className="warn">{t('deletedBy', ours)}</p>}
          {c.theirs === null && <p className="warn">{t('deletedBy', theirs)}</p>}
          {!c.text && <p className="muted">{t('binaryConflict')}</p>}
          {c.text && c.ours !== null && c.theirs !== null && <button className="primary" disabled={busy} onClick={() => void start()}>{t('resolveConflict')}</button>}
          {done && <><p className="muted">{t('noMarkers')}</p><button disabled={busy} onClick={() => void useFile()}>{t('useFile')}</button></>}
          <button disabled={busy} onClick={() => void onResolve('ours')}>{t('takeWhole', ours)}</button>
          <button disabled={busy} onClick={() => void onResolve('theirs')}>{t('takeWhole', theirs)}</button>
        </>
      )}
      {open && c && (
        <Suspense fallback={null}>
          <MergeTool path={path} conflict={c} ours={ours} theirs={theirs} onApply={text => onResolve('text', text)} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </div>
  )
}
