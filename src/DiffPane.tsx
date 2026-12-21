import { lazy, Suspense, useRef } from 'react'
import type { FilePair } from './api'
import type { Edit } from './Diff'
import { errorText, t } from './i18n'
import { IconButton } from './ui'

const Diff = lazy(() => import('./Diff'))

export function DiffPane({ id, pair, path, hash, sideBySide, setSideBySide, edit, onClose }: {
  /** Identifies the file, so that another one starts with a clean editor. */
  id: string
  pair: FilePair
  path: string
  hash?: string
  sideBySide: boolean
  setSideBySide: (v: boolean) => void
  edit?: Edit
  onClose?: () => void
}) {
  const go = useRef<((to: 'next' | 'previous') => void) | null>(null)
  return (
    <>
      <div className="bar">
        <span className="ellipsis grow" title={path}>{path}</span>
        {hash ? <span className="muted">{hash.slice(0, 8)}</span> : !pair.note && <span className="muted small">{pair.editable ? t('editable') : t('readOnly')}</span>}
        <IconButton icon="up" label={t('prevChange')} disabled={!!pair.note} onClick={() => go.current?.('previous')} />
        <IconButton icon="down" label={t('nextChange')} disabled={!!pair.note} onClick={() => go.current?.('next')} />
        <IconButton icon="split" label={t('twoColumns')} active={sideBySide} onClick={() => setSideBySide(!sideBySide)} />
        {onClose && <IconButton icon="close" label={t('close')} onClick={onClose} />}
      </div>
      {pair.note
        ? <p className="empty">{errorText(pair.note)}</p>
        : <Suspense fallback={null}><Diff key={id} pair={pair} path={path} sideBySide={sideBySide} edit={edit} go={go} /></Suspense>}
    </>
  )
}
