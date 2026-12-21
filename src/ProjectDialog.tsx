import { open } from '@tauri-apps/plugin-dialog'
import { useCallback, useEffect, useState } from 'react'
import { api, type Identity, type Profile, type Remote } from './api'
import { errorText, t } from './i18n'
import { baseName } from './store'
import { Modal } from './ui'

type SaveRemote = (old: string | null, name: string, url: string) => Promise<boolean>

function RemoteRow({ remote, names, busy, onSave, onRemove }: { remote?: Remote; names: string[]; busy: boolean; onSave: SaveRemote; onRemove?: () => void }) {
  const initial = remote?.name ?? (names.includes('origin') ? '' : 'origin')
  const [name, setName] = useState(initial)
  const [url, setUrl] = useState(remote?.url ?? '')
  const changed = name.trim() !== (remote?.name ?? '') || url.trim() !== (remote?.url ?? '')
  return (
    <form className="remote" onSubmit={e => { e.preventDefault(); void onSave(remote?.name ?? null, name, url).then(ok => { if (ok && !remote) { setName(''); setUrl('') } }) }}>
      <input className="short" aria-label={t('name')} placeholder={t('name')} value={name} onChange={e => setName(e.target.value)} />
      <input aria-label="URL" placeholder="git@github.com:user/repo.git" value={url} onChange={e => setUrl(e.target.value)} />
      <button disabled={busy || !changed || !name.trim() || !url.trim()}>{remote ? t('save') : t('add')}</button>
      {onRemove && <button type="button" className="link" disabled={busy} onClick={onRemove}>{t('removeShort')}</button>}
    </form>
  )
}

export function ProjectDialog({ repo, identity, profiles, home, busy, onIdentity, onRemote, onRemoveRemote, onClose }: {
  repo: string
  identity: Identity
  profiles: Profile[]
  home: string
  busy: boolean
  onIdentity: (p: Profile | null) => Promise<boolean>
  onRemote: SaveRemote
  onRemoveRemote: (name: string) => void
  onClose: () => void
}) {
  const [remotes, setRemotes] = useState<Remote[] | null>(null)
  const [error, setError] = useState('')
  const load = useCallback(() => api.remotes(repo).then(setRemotes, e => setError(errorText(e))), [repo])
  useEffect(() => void load(), [load])

  const current: Profile = { name: identity.name ?? '', email: identity.email ?? '', sshKey: identity.sshKey ?? '' }
  const same = (a: Profile, b: Profile) => a.name === b.name && a.email === b.email && a.sshKey === b.sshKey
  const [own, setOwn] = useState(identity.own || !!identity.sshKey)
  const [p, setP] = useState(current)
  const index = profiles.findIndex(x => same(x, p))
  const choice = !own ? 'general' : index >= 0 ? String(index) : 'other'
  const valid = !own || (p.name.trim() && p.email.trim())

  const pickKey = async () => {
    const f = await open({ title: t('sshKey'), defaultPath: `${home}/.ssh` })
    if (f) setP({ ...p, sshKey: f })
  }
  return (
    <Modal title={`${baseName(repo)}: ${t('projectSettings').toLowerCase()}`} onClose={onClose} footer={<button onClick={onClose}>{t('close')}</button>}>
      <section>
        <h3>{t('remotes')}</h3>
        {error && <p className="error">{error}</p>}
        {remotes?.length === 0 && <p className="muted">{t('noRemotes')}</p>}
        {remotes?.map(r => (
          <RemoteRow key={`${r.name}\n${r.url}`} remote={r} names={[]} busy={busy} onRemove={() => onRemoveRemote(r.name)}
            onSave={async (...a) => { const ok = await onRemote(...a); await load(); return ok }} />
        ))}
        {remotes && <RemoteRow key={remotes.map(r => r.name).join()} names={remotes.map(r => r.name)} busy={busy}
          onSave={async (...a) => { const ok = await onRemote(...a); await load(); return ok }} />}
      </section>
      <section>
        <h3>{t('authorTitle')}</h3>
        <select aria-label={t('authorTitle')} value={choice} onChange={e => {
          const v = e.target.value
          setOwn(v !== 'general')
          if (v === 'other') setP({ name: '', email: '', sshKey: '' })
          else if (v !== 'general') setP(profiles[Number(v)])
        }}>
          <option value="general">{t('generalIdentity')}{!identity.own && identity.email ? ` (${identity.email})` : ''}</option>
          {profiles.map((x, i) => <option key={i} value={i}>{x.name} &lt;{x.email}&gt;{x.sshKey && `, ${baseName(x.sshKey)}`}</option>)}
          <option value="other">{t('otherIdentity')}</option>
        </select>
        {own && (
          <>
            <label className="field">{t('name')}<input value={p.name} onChange={e => setP({ ...p, name: e.target.value })} /></label>
            <label className="field">{t('email')}<input value={p.email} onChange={e => setP({ ...p, email: e.target.value })} /></label>
            <div className="line full">
              {t('sshKey')}: <span className="ellipsis grow" title={p.sshKey}>{p.sshKey || t('sshDefault')}</span>
              {p.sshKey && <button className="link" onClick={() => setP({ ...p, sshKey: '' })}>{t('removeShort')}</button>}
              <button onClick={() => void pickKey()}>{t('chooseKey')}</button>
            </div>
            <p className="muted">{t('sshHint')}</p>
          </>
        )}
        {identity.customSsh && <p className="warn">{t('customSsh')}</p>}
        <button className="primary" disabled={busy || !valid} onClick={() => void onIdentity(own ? { name: p.name.trim(), email: p.email.trim(), sshKey: p.sshKey } : null)}>{t('saveAuthor')}</button>
      </section>
    </Modal>
  )
}
