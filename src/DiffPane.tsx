import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import type { Blame, FilePair } from './api'
import type { Edit } from './Diff'
import { errorText, t } from './i18n'
import { useStored } from './store'
import { IconButton } from './ui'

const Diff = lazy(() => import('./Diff'))

export function DiffPane({ id, pair, path, name, hash, sideBySide, setSideBySide, edit, loadBlame, onHistory, onClose }: {
  /** Identifies the file, so that another one starts with a clean editor. */
  id: string
  pair: FilePair
  path: string
  /** The file name for syntax colours, when `path` is something to read. */
  name?: string
  hash?: string
  sideBySide: boolean
  setSideBySide: (v: boolean) => void
  edit?: Edit
  /** Reads who wrote the left side. Left out when there is no left side. */
  loadBlame?: () => Promise<Blame>
  onHistory?: () => void
  onClose?: () => void
}) {
  const go = useRef<((to: 'next' | 'previous') => void) | null>(null)
  const [wantBlame, setWantBlame] = useStored('diffBlame', false)
  const [blame, setBlame] = useState<Blame | null>(null)
  const load = useRef(loadBlame)
  load.current = loadBlame
  // The left column is hidden in the one-column view.
  const canBlame = !!loadBlame && sideBySide && !pair.note
  useEffect(() => {
    setBlame(null)
    if (!wantBlame || !canBlame) return
    let stale = false
    load.current!().then(b => !stale && setBlame(b), () => {})
    return () => { stale = true }
  }, [id, wantBlame, canBlame, pair.original])
  return (
    <>
      <div className="bar">
        <span className="ellipsis grow" title={path}>{path}</span>
        {hash ? <span className="muted">{hash.slice(0, 8)}</span> : !pair.note && <span className="muted small">{pair.editable ? t('editable') : t('readOnly')}</span>}
        <IconButton icon="up" label={t('prevChange')} disabled={!!pair.note} onClick={() => go.current?.('previous')} />
        <IconButton icon="down" label={t('nextChange')} disabled={!!pair.note} onClick={() => go.current?.('next')} />
        {loadBlame && <IconButton icon="user" label={t('blameLeft')} active={wantBlame && canBlame} disabled={!canBlame} onClick={() => setWantBlame(v => !v)} />}
        {onHistory && <IconButton icon="history" label={t('showHistory')} onClick={onHistory} />}
        <IconButton icon="split" label={t('twoColumns')} active={sideBySide} onClick={() => setSideBySide(!sideBySide)} />
        {onClose && <IconButton icon="close" label={t('close')} onClick={onClose} />}
      </div>
      {pair.note
        ? <p className="empty">{errorText(pair.note)}</p>
        : <Suspense fallback={null}><Diff key={id} pair={pair} path={name ?? path} sideBySide={sideBySide} edit={edit} blame={blame} go={go} /></Suspense>}
    </>
  )
}
