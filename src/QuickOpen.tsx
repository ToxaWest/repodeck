import { useEffect, useMemo, useRef, useState } from 'react'
import { api, type Change } from './api'
import { findFiles, isEnv } from './files'
import { errorText, t } from './i18n'
import { ROW, Rows } from './Rows'
import { baseName, dirName } from './store'
import { Modal } from './ui'

export function QuickOpen({ repo, changes, onOpen, onClose }: { repo: string; changes: Change[]; onOpen: (path: string) => void; onClose: () => void }) {
  const [files, setFiles] = useState<string[] | null>(null)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const [at, setAt] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    input.current?.focus()
    api.listFiles(repo).then(l => setFiles([...l.files, ...l.ignored.filter(isEnv)]), e => setError(errorText(e)))
  }, [repo])
  // Before anything is typed, the files being worked on.
  const found = useMemo(() => (q.trim() ? findFiles(files ?? [], q, 100) : changes.filter(c => c.kind !== 'deleted').map(c => c.path)), [files, q, changes])
  const i = Math.min(at, found.length - 1)
  return (
    <Modal title={t('goToFile')} onClose={onClose} footer={<button onClick={onClose}>{t('close')}</button>}>
      <input ref={input} aria-label={t('goToFile')} placeholder={t('fileName')} value={q} onChange={e => { setQ(e.target.value); setAt(0) }} onKeyDown={e => {
        if (e.key === 'Enter' && found[i]) return onOpen(found[i])
        const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
        if (!step) return
        e.preventDefault()
        setAt(Math.max(0, Math.min(found.length - 1, i + step)))
      }} />
      {error && <p className="error">{error}</p>}
      <div className="quick" style={{ height: ROW * 14 }}>
        <Rows count={found.length} current={i} role="listbox" label={t('files')} render={n => (
          <button role="option" aria-selected={n === i} tabIndex={-1} className={`tree-row${n === i ? ' active' : ''}`} title={found[n]} onClick={() => onOpen(found[n])}>
            <span className={`k-${changes.find(c => c.path === found[n])?.kind ?? ''}`}>{baseName(found[n])}</span>
            <span className="muted ellipsis">{dirName(found[n])}</span>
          </button>
        )} />
        {q.trim() && files && !found.length && <p className="empty">{t('nothingFound')}</p>}
      </div>
    </Modal>
  )
}
