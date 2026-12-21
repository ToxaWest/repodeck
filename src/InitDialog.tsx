import { useEffect, useState } from 'react'
import { api, type InitCheck } from './api'
import { errorText, t } from './i18n'
import { Modal } from './ui'

export function InitDialog({ dir, onCreate, onClose }: { dir: string; onCreate: (gitignore: boolean, remote: string) => Promise<void>; onClose: () => void }) {
  const [check, setCheck] = useState<InitCheck | null>(null)
  const [error, setError] = useState('')
  const [gitignore, setGitignore] = useState(true)
  const [remote, setRemote] = useState('')
  const [running, setRunning] = useState(false)
  useEffect(() => { api.checkInit(dir).then(setCheck, e => setError(errorText(e))) }, [dir])
  const create = async () => {
    setRunning(true)
    await onCreate(gitignore, remote)
    setRunning(false)
  }
  return (
    <Modal title={t('createRepo')} onClose={onClose} footer={
      <><button onClick={onClose}>{t('cancel')}</button><button className="primary" disabled={running || !check || check.isRepo} onClick={() => void create()}>{t('create')}</button></>
    }>
      <p className="wrap">{dir}</p>
      {error && <p className="error">{error}</p>}
      {check?.isRepo && <p className="warn">{t('e_already_repo')}</p>}
      {check && !check.isRepo && (
        <>
          {check.parent && <p className="warn wrap">{t('insideRepo', check.parent)}</p>}
          {check.hasGitignore ? <p className="muted">{t('gitignoreExists')}</p> : (
            <label className="check"><input type="checkbox" checked={gitignore} onChange={e => setGitignore(e.target.checked)} />{t('withGitignore')}</label>
          )}
          <label className="field">{t('remoteOptional')}<input value={remote} placeholder="git@github.com:user/repo.git" onChange={e => setRemote(e.target.value)} /></label>
        </>
      )}
    </Modal>
  )
}
