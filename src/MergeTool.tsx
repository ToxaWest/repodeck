import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import type { Conflict } from './api'
import { t } from './i18n'
import { isOpen, mapLine, merge3, part, regionLines, shiftRegions, splitLines, type Region } from './merge3'
import { createModel, editorOptions, monaco, replaceLines } from './monaco'
import { Modal } from './ui'

const PANES = ['ours', 'result', 'theirs'] as const
type Side = 'ours' | 'theirs'

/**
 * Three panes: one side, the result, the other side. Every change of both sides can be taken or
 * dropped on its own, also those that do not conflict. Text only.
 */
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
  const [left, right] = useMemo(() => [splitLines(conflict.ours ?? ''), splitLines(conflict.theirs ?? '')], []) // eslint-disable-line
  const start = useMemo(() => merge3(conflict.base === null ? null : splitLines(conflict.base), left, right), []) // eslint-disable-line
  const [regions, setRegions] = useState(start.regions)
  const live = useRef(regions)
  /** What was chosen at every state of the text, so that undo brings the choices back too. */
  const versions = useRef(new Map<number, Region[]>())
  /** Set while a button changes the text. */
  const mine = useRef<Region[] | null>(null)
  const [at, setAt] = useState(() => Math.max(0, start.regions.findIndex(isOpen)))
  const [saving, setSaving] = useState(false)
  // The buttons between the panes follow the scrolling.
  const [, redraw] = useReducer((n: number) => n + 1, 0)

  const keep = (next: Region[]) => {
    versions.current.set(editors.current[1].getModel()!.getAlternativeVersionId(), next)
    live.current = next
    setRegions(next)
  }

  useEffect(() => {
    const eol = conflict.merged.includes('\r\n') ? '\r\n' : '\n'
    const texts = [conflict.ours ?? '', start.lines.join(eol), conflict.theirs ?? '']
    const models = texts.map(x => createModel(x, path))
    const list = models.map((model, i) => monaco.editor.create(hosts[i].current!, {
      ...editorOptions, model, readOnly: i !== 1, lineNumbersMinChars: 3, folding: false, glyphMargin: false, renderLineHighlight: 'none',
    }))
    editors.current = list
    marks.current = list.map(e => e.createDecorationsCollection())
    versions.current.set(models[1].getAlternativeVersionId(), live.current)

    const subs = [models[1].onDidChangeContent(e => {
      let next = mine.current
      if (!next && (e.isUndoing || e.isRedoing)) next = versions.current.get(models[1].getAlternativeVersionId()) ?? null
      if (!next) {
        next = live.current
        for (const { range: r, text } of e.changes) {
          // Whole lines are counted without the line after them.
          const whole = r.startColumn === 1 && r.endColumn === 1 && (text === '' ? r.endLineNumber > r.startLineNumber : text.endsWith('\n'))
          const count = text.split('\n').length - (whole ? 1 : 0)
          next = shiftRegions(next, r.startLineNumber, r.endLineNumber - (whole ? 1 : 0), count)
        }
      }
      keep(next)
    })]
    let busy = false
    list.forEach((e, i) => subs.push(e.onDidLayoutChange(redraw), e.onDidScrollChange(s => {
      redraw()
      if (busy || (!s.scrollTopChanged && !s.scrollLeftChanged)) return
      busy = true
      const height = e.getOption(monaco.editor.EditorOption.lineHeight)
      list.forEach((other, n) => {
        if (n === i) return
        if (s.scrollTopChanged) other.setScrollTop((mapLine(live.current, PANES[i], PANES[n], s.scrollTop / height + 1) - 1) * height)
        if (s.scrollLeftChanged) other.setScrollLeft(s.scrollLeft)
      })
      busy = false
    })))
    return () => {
      subs.forEach(s => s.dispose())
      list.forEach(e => e.dispose())
      models.forEach(m => m.dispose())
    }
  }, []) // eslint-disable-line

  const open = regions.filter(isOpen).length
  const index = Math.min(at, regions.length - 1)
  const now = regions[index]

  useEffect(() => {
    PANES.forEach((pane, i) => {
      const count = editors.current[i].getModel()!.getLineCount()
      marks.current[i].set(regions.flatMap((r, n) => {
        if (pane === 'ours' && r.kind === 'theirs' || pane === 'theirs' && r.kind === 'ours') return []
        const { at: from, len } = r[pane]
        const taken = pane === 'ours' ? r.takeOurs : pane === 'theirs' ? r.takeTheirs || (r.kind === 'same' && r.takeOurs) : true
        const color = isOpen(r) ? 'open' : pane !== 'result' ? pane : r.edited ? 'edited' : r.takeOurs && r.takeTheirs ? 'both' : r.takeOurs ? 'ours' : r.takeTheirs ? 'theirs' : 'none'
        const className = `side-${color}${taken || isOpen(r) ? '' : ' dropped'}${n === index ? ' now' : ''}`
        // Nothing here on this side: a thin line shows the place.
        const range = len ? new monaco.Range(from, 1, from + len - 1, 1) : new monaco.Range(Math.min(from, count), 1, Math.min(from, count), 1)
        return [{ range, options: { isWholeLine: true, className: len ? className : `side-gap${from > count ? ' below' : ''}${n === index ? ' now' : ''}` } }]
      }))
    })
  }, [regions, index]) // eslint-disable-line

  const show = (n: number) => {
    setAt(n)
    editors.current[1].revealLineInCenter(Math.max(1, live.current[n].result.at))
  }
  useEffect(() => { if (regions.length) show(index) }, []) // eslint-disable-line

  const choose = (n: number, takeOurs: boolean | null, takeTheirs: boolean | null) => {
    const e = editors.current[1]
    const model = e.getModel()!
    const old = live.current[n]
    const r = { ...old, takeOurs, takeTheirs, edited: false }
    const text = regionLines(r, left, right)
    r.result = { at: old.result.at, len: text.length }
    const moved = text.length - old.result.len
    const next = live.current.map((x, i) => i < n ? x : i === n ? r : { ...x, result: { ...x.result, at: x.result.at + moved } })
    setAt(n)
    const before = part(model.getLinesContent(), old.result)
    if (before.length === text.length && before.every((l, i) => l === text[i])) keep(next)
    else {
      mine.current = next
      replaceLines(e, old.result.at, old.result.len, text)
      mine.current = null
    }
    // Undo from the keyboard works right away.
    e.focus()
  }
  const toggle = (n: number, side: Side, take: boolean) => {
    const r = live.current[n]
    if (r.kind === 'same' || r.kind === 'ours') choose(n, take, false)
    else if (r.kind === 'theirs') choose(n, false, take)
    // Taking one side settles the conflict; the other one can still be added.
    else if (take) choose(n, side === 'ours' || !!r.takeOurs, side === 'theirs' || !!r.takeTheirs)
    else choose(n, side === 'ours' ? false : r.takeOurs, side === 'theirs' ? false : r.takeTheirs)
  }

  const apply = async () => {
    setSaving(true)
    if (!(await onApply(editors.current[1].getModel()!.getValue(undefined, true)))) setSaving(false)
  }

  const strip = (side: Side) => {
    const e = editors.current[side === 'ours' ? 0 : 2]
    const height = e?.getLayoutInfo().height ?? 0
    return (
      <div className="merge-strip">
        {e && regions.map((r, n) => {
          if (r.kind !== side && r.kind !== 'conflict' && r.kind !== 'same') return null
          const top = e.getTopForLineNumber(Math.min(r[side].at, e.getModel()!.getLineCount())) - e.getScrollTop()
          if (top < -4 || top > height - 14) return null
          const taken = r.kind === 'same' ? r.takeOurs : side === 'ours' ? r.takeOurs : r.takeTheirs
          const take = <button key="take" title={t('takeChange')} aria-label={t('takeChange')} onClick={() => toggle(n, side, true)}>{side === 'ours' ? '»' : '«'}</button>
          const drop = <button key="drop" title={t('dropChange')} aria-label={t('dropChange')} onClick={() => toggle(n, side, false)}>✕</button>
          const both = isOpen(r) && taken === null
          return <div key={n} style={{ top }}>{both ? (side === 'ours' ? [drop, take] : [take, drop]) : taken && !r.edited ? drop : take}</div>
        })}
      </div>
    )
  }
  const pane = (i: number, title: string) => (
    <section><h3 className="ellipsis" title={title}>{title}</h3><div className="diff-host" ref={hosts[i]} /></section>
  )

  return (
    <Modal wide title={path} onClose={onClose} footer={
      <><span className="grow muted">{open ? t('conflictsLeft', open) : t('conflictsDone')}</span>
        <button onClick={onClose}>{t('cancel')}</button><button className="primary" disabled={saving || open > 0} onClick={() => void apply()}>{t('applyMerge')}</button></>
    }>
      <div className="line merge-bar">
        <button aria-label={t('prevChange')} disabled={!now || index === 0} onClick={() => show(index - 1)}>↑</button>
        <button aria-label={t('nextChange')} disabled={!now || index === regions.length - 1} onClick={() => show(index + 1)}>↓</button>
        <span className="muted">{now ? t('changeOf', index + 1, regions.length) : ''}</span>
        <button disabled={!open} onClick={() => {
          const next = regions.findIndex((r, n) => n > index && isOpen(r))
          show(next < 0 ? regions.findIndex(isOpen) : next)
        }}>{t('nextConflict')}</button>
        <span className="grow" />
        <button onClick={() => { editors.current[1].focus(); editors.current[1].trigger('merge', 'undo', null) }}>{t('undo')}</button>
        {now?.kind === 'conflict' && (
          <>
            <button onClick={() => choose(index, true, false)}>{t('takeLeft')} →</button>
            <button onClick={() => choose(index, true, true)}>{t('takeBoth')}</button>
            <button onClick={() => choose(index, false, true)}>← {t('takeRight')}</button>
          </>
        )}
      </div>
      <div className="merge">
        {pane(0, ours)}{strip('ours')}{pane(1, t('mergeResult'))}{strip('theirs')}{pane(2, theirs)}
      </div>
    </Modal>
  )
}
