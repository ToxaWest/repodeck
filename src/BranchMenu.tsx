import { useEffect, useRef, useState } from 'react'
import { api, type Branch } from './api'
import { errorText, t } from './i18n'

export function BranchMenu({ repo, onPick, onClose }: { repo: string; onPick: (name: string, mode: 'local' | 'track' | 'create') => void; onClose: () => void }) {
  const [list, setList] = useState<Branch[] | null>(null)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    api.branches(repo).then(setList, e => setError(errorText(e)))
    const away = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onClose()
    // Next tick, so the click that opened the menu does not close it.
    const timer = setTimeout(() => document.addEventListener('click', away))
    return () => { clearTimeout(timer); document.removeEventListener('click', away) }
  }, [repo]) // eslint-disable-line

  const name = q.trim()
  const locals = new Set(list?.filter(b => !b.remote).map(b => b.name))
  const short = (b: Branch) => b.name.slice(b.name.indexOf('/') + 1)
  const match = (b: Branch) => b.name.toLowerCase().includes(name.toLowerCase())
  const local = list?.filter(b => !b.remote && match(b)) ?? []
  const remote = list?.filter(b => b.remote && !locals.has(short(b)) && match(b)) ?? []
  return (
    <div className="menu" ref={ref} onKeyDown={e => e.key === 'Escape' && onClose()}>
      <input autoFocus placeholder={t('findBranch')} aria-label={t('findBranch')} value={q} onChange={e => setQ(e.target.value)} />
      <div className="menu-list">
        {error && <p className="error">{error}</p>}
        {name && list && !list.some(b => b.name === name) && (
          <button className="row" onClick={() => onPick(name, 'create')}>{t('createBranch', name)}</button>
        )}
        {local.length > 0 && <h4>{t('local')}</h4>}
        {local.map(b => (
          <button className="row" key={b.name} disabled={b.current} onClick={() => onPick(b.name, 'local')}>
            <span className="ellipsis">{b.name}</span>{b.current && <span className="muted">{t('current')}</span>}
          </button>
        ))}
        {remote.length > 0 && <h4>{t('remote')}</h4>}
        {remote.map(b => (
          <button className="row" key={b.name} onClick={() => onPick(b.name, 'track')}><span className="ellipsis">{b.name}</span></button>
        ))}
      </div>
    </div>
  )
}
