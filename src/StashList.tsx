import { useState } from 'react'
import type { Stash } from './api'
import { locale, t } from './i18n'

export function StashList({ list, canStash, busy, onStash, onPop, onDrop }: {
  list: Stash[]
  canStash: boolean
  busy: boolean
  onStash: (message: string) => void
  onPop: (s: Stash) => void
  onDrop: (s: Stash) => void
}) {
  const [message, setMessage] = useState('')
  return (
    <div className="scroll">
      <form className="stash-new" onSubmit={e => { e.preventDefault(); onStash(message); setMessage('') }}>
        <input placeholder={t('stashMessage')} aria-label={t('stashMessage')} value={message} onChange={e => setMessage(e.target.value)} />
        <button disabled={busy || !canStash}>{t('stashAll')}</button>
      </form>
      {list.map(s => (
        <div className="stash" key={s.hash}>
          <span className="ellipsis" title={s.subject}>{s.subject}</span>
          <span className="line">
            <span className="muted small grow">{new Date(s.time * 1000).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' })}</span>
            <button className="link" disabled={busy} onClick={() => onPop(s)}>{t('stashPop')}</button>
            <button className="link" disabled={busy} onClick={() => onDrop(s)}>{t('stashDrop')}</button>
          </span>
        </div>
      ))}
      {!list.length && <p className="empty">{t('noStashes')}</p>}
    </div>
  )
}
