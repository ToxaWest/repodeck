import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type PullMode } from './api'
import { errorText, t } from './i18n'
import { useStored } from './store'
import { IconButton, Modal } from './ui'

type Last = { remote: string; branch: string; mode: PullMode }

/** Brings a chosen remote branch into the current one. Opens on the last choice for the project. */
export function PullDialog({ repo, into, onPull, onClose }: { repo: string; into: string; onPull: (remote: string, branch: string, mode: PullMode) => void; onClose: () => void }) {
  const [saved, setSaved] = useStored<Record<string, Last>>('pull', {})
  const last = saved[repo]
  const [remotes, setRemotes] = useState<string[]>([])
  const [all, setAll] = useState<string[]>([])
  const [remote, setRemote] = useState(last?.remote ?? 'origin')
  const [branch, setBranch] = useState(last?.branch ?? '')
  const [mode, setMode] = useState<PullMode>(last?.mode ?? 'merge')
  const [q, setQ] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const active = useRef<HTMLButtonElement>(null)

  const load = useCallback(async () => {
    const [r, b] = await Promise.all([api.remotes(repo), api.branches(repo)])
    const names = r.map(x => x.name)
    setRemotes(names)
    setRemote(x => (names.includes(x) ? x : names[0] ?? ''))
    setAll(b.filter(x => x.remote).map(x => x.name).sort())
  }, [repo])
  // showModal() has focused the first control by now.
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => input.current?.focus(), [])
  useEffect(() => { load().catch(e => setError(errorText(e))) }, [load])

  const names = all.filter(b => b.startsWith(`${remote}/`)).map(b => b.slice(remote.length + 1))
  const shown = names.filter(b => b.toLowerCase().includes(q.trim().toLowerCase()))
  const wanted = names.includes(branch) ? branch : ['master', 'main'].find(b => names.includes(b)) ?? ''
  // While filtering, Enter takes what is visible.
  const chosen = shown.includes(wanted) ? wanted : shown[0] ?? ''
  useEffect(() => active.current?.scrollIntoView({ block: 'nearest' }), [chosen])

  const run = (b: string) => {
    if (!b) return
    setSaved(s => ({ ...s, [repo]: { remote, branch: b, mode } }))
    onPull(remote, b, mode)
  }
  const update = async () => {
    setLoading(true)
    setError('')
    try { await api.fetch(repo); await load() } catch (e) { setError(errorText(e)) }
    setLoading(false)
  }
  const flag = { merge: '', rebase: ' --rebase', ff: ' --ff-only' }[mode]
  return (
    <Modal title={t('pullInto', into)} onClose={onClose} footer={
      <><button onClick={onClose}>{t('cancel')}</button><button className="primary" disabled={!chosen} onClick={() => run(chosen)}>Pull</button></>
    }>
      <div className="pull">
        <select aria-label={t('remotes')} value={remote} onChange={e => setRemote(e.target.value)}>
          {remotes.map(r => <option key={r}>{r}</option>)}
        </select>
        <input
          ref={input} placeholder={t('findRemoteBranch')} aria-label={t('findRemoteBranch')} value={q} onChange={e => setQ(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') run(chosen)
            const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
            if (!step) return
            e.preventDefault()
            setBranch(shown[Math.min(shown.length - 1, Math.max(0, shown.indexOf(chosen) + step))] ?? '')
          }}
        />
        <select aria-label="Mode" value={mode} onChange={e => setMode(e.target.value as PullMode)}>
          <option value="merge">{t('modeMerge')}</option>
          <option value="rebase">{t('modeRebase')}</option>
          <option value="ff">{t('modeFf')}</option>
        </select>
        <IconButton icon="refresh" label={t('updateBranches')} spin={loading} disabled={loading} onClick={() => void update()} />
      </div>
      {error && <p className="error">{error}</p>}
      <div className="pick">
        {shown.map(b => (
          <button key={b} ref={b === chosen ? active : undefined} className={`row${b === chosen ? ' active' : ''}`} onClick={() => setBranch(b)} onDoubleClick={() => run(b)}>
            <span className="ellipsis">{b}</span>
          </button>
        ))}
        {!shown.length && <p className="empty">{names.length ? t('nothingFound') : t('noBranches')}</p>}
      </div>
      <code className="muted">git pull{flag} {remote} {chosen}</code>
    </Modal>
  )
}
