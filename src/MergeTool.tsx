import { useEffect, useRef, useState } from 'react'
import type { Conflict } from './api'
import { findBlocks, locate, type Block } from './conflicts'
import { t } from './i18n'
import { createModel, editorOptions, monaco } from './monaco'
import { Modal } from './ui'

/** Three panes: one side, the result, the other side. Text conflicts only. */
export default function MergeTool({ path, conflict, ours, theirs, onApply, onClose }: {
  path: string
  conflict: Conflict
  ours: string
  theirs: string
  onApply: (text: string) => Promise<boolean>
  onClose: () => void
}) {
  const hosts = [useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null)]
  const editors = useRef<monaco.editor.IStandaloneCodeEditor[]>([])
  const marks = useRef<monaco.editor.IEditorDecorationsCollection[]>([])
  const [blocks, setBlocks] = useState<Block[]>([])
  const [at, setAt] = useState(0)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const texts = [conflict.ours ?? '', conflict.merged, conflict.theirs ?? '']
    const models = texts.map(x => createModel(x, path))
    editors.current = models.map((model, i) => monaco.editor.create(hosts[i].current!, { ...editorOptions, model, readOnly: i !== 1, lineNumbersMinChars: 3 }))
    marks.current = editors.current.map(e => e.createDecorationsCollection())
    const read = () => setBlocks(findBlocks(models[1].getLinesContent()))
    read()
    const sub = models[1].onDidChangeContent(read)
    return () => {
      sub.dispose()
      editors.current.forEach(e => e.dispose())
      models.forEach(m => m.dispose())
    }
  }, []) // eslint-disable-line

  const index = Math.min(at, blocks.length - 1)
  const block = blocks[index]
  useEffect(() => {
    const line = (from: number, to: number, className: string) => ({ range: new monaco.Range(from, 1, to, 1), options: { isWholeLine: true, className } })
    marks.current[1]?.set(blocks.flatMap((b, i) => [
      line(b.start, b.middle - 1, `side-ours${i === index ? ' now' : ''}`),
      line(b.middle, b.end, `side-theirs${i === index ? ' now' : ''}`),
    ]))
    ;[0, 2].forEach(side => {
      const e = editors.current[side]
      const part = side ? block?.theirs : block?.ours
      const from = part ? locate(e.getModel()!.getLinesContent(), part) : 0
      marks.current[side]?.set(from && part ? [line(from, from + part.length - 1, side ? 'side-theirs now' : 'side-ours now')] : [])
      if (from) e.revealLineNearTop(from)
    })
    if (block) editors.current[1]?.revealLineNearTop(block.start)
  }, [blocks, index]) // eslint-disable-line

  const take = (lines: string[]) => {
    const e = editors.current[1]
    const model = e.getModel()!
    const last = block.end === model.getLineCount()
    // With nothing to keep, the line break goes too.
    const text = lines.length ? lines.join(model.getEOL()) + (last ? '' : model.getEOL()) : ''
    const end = last ? [block.end, model.getLineMaxColumn(block.end)] : [block.end + 1, 1]
    e.pushUndoStop()
    e.executeEdits('merge', [{ range: new monaco.Range(block.start, 1, end[0], end[1]), text }])
    e.pushUndoStop()
  }
  const apply = async () => {
    setSaving(true)
    if (!(await onApply(editors.current[1].getModel()!.getValue()))) setSaving(false)
  }

  return (
    <Modal wide title={path} onClose={onClose} footer={
      <><span className="grow muted">{blocks.length ? t('conflictsLeft', blocks.length) : t('conflictsDone')}</span>
        <button onClick={onClose}>{t('cancel')}</button><button className="primary" disabled={saving || blocks.length > 0} onClick={() => void apply()}>{t('applyMerge')}</button></>
    }>
      <div className="line merge-bar">
        <button disabled={!block || index === 0} onClick={() => setAt(index - 1)}>↑</button>
        <button disabled={!block || index === blocks.length - 1} onClick={() => setAt(index + 1)}>↓</button>
        <span className="muted grow">{block ? `${index + 1} / ${blocks.length}` : ''}</span>
        <button disabled={!block} onClick={() => take(block.ours)}>{t('takeLeft')} →</button>
        <button disabled={!block} onClick={() => take([...block.ours, ...block.theirs])}>{t('takeBoth')}</button>
        <button disabled={!block} onClick={() => take(block.theirs)}>← {t('takeRight')}</button>
      </div>
      <div className="merge">
        {[ours, t('mergeResult'), theirs].map((title, i) => (
          <section key={i}><h3 className="ellipsis" title={title}>{title}</h3><div className="diff-host" ref={hosts[i]} /></section>
        ))}
      </div>
    </Modal>
  )
}
