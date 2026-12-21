import { open } from '@tauri-apps/plugin-dialog'
import { useState } from 'react'
import { t, type Lang } from './i18n'
import type { Config } from './store'
import { Icon, IconButton, Modal } from './ui'

function FolderList({ title, hint, folders, set }: { title: string; hint: string; folders: string[]; set: (f: string[]) => void }) {
  const add = async () => {
    const picked = await open({ directory: true, multiple: true, title })
    if (picked) set([...new Set([...folders, ...picked])])
  }
  return (
    <section>
      <h3>{title}</h3>
      <p className="muted">{hint}</p>
      {folders.map(f => (
        <div className="row" key={f}>
          <Icon name="folder" />
          <span className="ellipsis grow" title={f}>{f}</span>
          <IconButton icon="close" label={t('remove', f)} onClick={() => set(folders.filter(x => x !== f))} />
        </div>
      ))}
      <button onClick={add}>{t('addFolder')}</button>
    </section>
  )
}

export function Settings({ config, onSave, onClose }: { config: Config; onSave: (c: Config) => void; onClose: () => void }) {
  const [c, setC] = useState(config)
  return (
    <Modal
      title={t('settings')}
      onClose={onClose}
      footer={<><button onClick={onClose}>{t('cancel')}</button><button className="primary" onClick={() => onSave(c)}>{t('saveScan')}</button></>}
    >
      <FolderList title={t('scanFolders')} hint={t('scanFoldersHint')} folders={c.roots} set={roots => setC({ ...c, roots })} />
      <FolderList title={t('excluded')} hint={t('excludedHint')} folders={c.excluded} set={excluded => setC({ ...c, excluded })} />
      <section>
        <label className="check">
          <input type="checkbox" checked={c.autoFetch} onChange={e => setC({ ...c, autoFetch: e.target.checked })} />
          {t('autoFetch')}
        </label>
        <p className="muted">{t('autoFetchHint')}</p>
      </section>
      <section>
        <h3>{t('savedAuthors')}</h3>
        {!c.profiles.length && <p className="muted">{t('savedAuthorsHint')}</p>}
        {c.profiles.map(p => (
          <div className="row" key={`${p.name}${p.email}${p.sshKey}`}>
            <Icon name="user" />
            <span className="ellipsis grow" title={p.sshKey}>{p.name} &lt;{p.email}&gt;</span>
            <IconButton icon="close" label={t('remove', p.email)} onClick={() => setC({ ...c, profiles: c.profiles.filter(x => x !== p) })} />
          </div>
        ))}
      </section>
      <section>
        <label className="check">
          {t('language')}
          <select value={c.lang} onChange={e => setC({ ...c, lang: e.target.value as Lang })}>
            <option value="auto">{t('systemLanguage')}</option>
            <option value="en">English</option>
            <option value="uk">Українська</option>
          </select>
        </label>
      </section>
    </Modal>
  )
}
