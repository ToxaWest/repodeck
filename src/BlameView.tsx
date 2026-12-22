import { useEffect, useRef, useState } from 'react'
import { api, type Blame, type Origin } from './api'
import { gutter, isLocal } from './blame'
import { errorText, locale, t } from './i18n'
import { createModel, editorOptions, monaco } from './monaco'

type At = { path: string; rev: string | null }

/** The file with the last commit of every line. Can step back to the state before a commit. */
export default function BlameView({ repo, path, rev, onCommit }: { repo: string; path: string; rev: string | null; onCommit: (hash: string) => void }) {
  const [stack, setStack] = useState<At[]>([{ path, rev }])
  const at = stack[stack.length - 1]
  const [blame, setBlame] = useState<Blame | null>(null)
  const [error, setError] = useState('')
  const [line, setLine] = useState(1)
  const host = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let stale = false
    setBlame(null)
    setError('')
    api.blame(repo, at.path, at.rev, false).then(b => !stale && setBlame(b), e => !stale && setError(errorText(e)))
    return () => { stale = true }
  }, [repo, at])

  useEffect(() => {
    if (!blame) return
    const model = createModel(blame.text, at.path)
    const e = monaco.editor.create(host.current!, { ...editorOptions, ...gutter(blame), model, readOnly: true, folding: false })
    const sub = e.onDidChangeCursorPosition(p => setLine(p.position.lineNumber))
    // Stepping back keeps the place in the file.
    e.setPosition({ lineNumber: Math.min(line, model.getLineCount()), column: 1 })
    e.revealLineInCenter(Math.min(line, model.getLineCount()))
    return () => { sub.dispose(); e.dispose(); model.dispose() }
  }, [blame]) // eslint-disable-line

  const o: Origin | undefined = blame?.commits[blame.lines[line - 1]]
  return (
    <div className="blame-view">
      {error ? <p className="error">{error}</p> : <div className="diff-host" ref={host}>{!blame && <p className="empty">{t('loadingBlame')}</p>}</div>}
      <div className="line blame-info">
        {stack.length > 1 && <button onClick={() => setStack(s => s.slice(0, -1))}>← {t('back')}</button>}
        {o && (isLocal(o) ? <span className="muted grow">{t('notCommitted')}</span> : (
          <>
            <span className="grow ellipsis" title={o.subject}><strong>{o.subject}</strong> <span className="muted">{o.hash.slice(0, 8)}, {o.author}, {new Date(o.time * 1000).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' })}</span></span>
            <button onClick={() => onCommit(o.hash)}>{t('showInLog')}</button>
          </>
        ))}
        {o?.previous && <button title={t('blameBeforeHint')} onClick={() => setStack(s => [...s, { rev: o.previous![0], path: o.previous![1] }])}>{t('blameBefore')}</button>}
      </div>
    </div>
  )
}
