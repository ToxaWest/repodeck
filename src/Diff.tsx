import { useEffect, useRef, type RefObject } from 'react'
import type { Blame, FilePair } from './api'
import { gutter } from './blame'
import { t } from './i18n'
import { createModel, editorOptions, monaco, replaceLines } from './monaco'

export type Edit = {
  /** Called on every change, so that a read already under way is not shown over it. */
  touch: () => void
  save: (before: string, text: string) => Promise<boolean>
}

type Change = { o: number; olen: number; m: number; mlen: number }
/** The editor reports an empty side as the line before it, with 0 for its end. */
const read = (e: monaco.editor.IStandaloneDiffEditor): Change[] => (e.getLineChanges() ?? []).map(c => ({
  o: c.originalEndLineNumber ? c.originalStartLineNumber : c.originalStartLineNumber + 1,
  olen: c.originalEndLineNumber ? c.originalEndLineNumber - c.originalStartLineNumber + 1 : 0,
  m: c.modifiedEndLineNumber ? c.modifiedStartLineNumber : c.modifiedStartLineNumber + 1,
  mlen: c.modifiedEndLineNumber ? c.modifiedEndLineNumber - c.modifiedStartLineNumber + 1 : 0,
}))
/** Where the arrow of a change is. Removed lines have it on the line that follows. */
const arrowLine = (c: Change, count: number) => Math.min(c.m, count)

/** Mounted once per file. With `edit`, the right side can be changed and is saved by itself. */
export default function Diff({ pair, path, sideBySide, edit, blame, go }: {
  pair: FilePair
  path: string
  sideBySide: boolean
  edit?: Edit
  /** Shown next to the left side. */
  blame?: Blame | null
  go: RefObject<((to: 'next' | 'previous') => void) | null>
}) {
  const host = useRef<HTMLDivElement>(null)
  const editor = useRef<monaco.editor.IStandaloneDiffEditor>(null)
  const latest = useRef(edit)
  latest.current = edit
  /** What is on disk, as far as this editor knows. */
  const disk = useRef(pair.modified)
  const drawArrows = useRef(() => {})
  const editable = !!edit && pair.editable

  useEffect(() => {
    const e = monaco.editor.createDiffEditor(host.current!, {
      ...editorOptions,
      originalEditable: false,
      renderOverviewRuler: true,
      renderMarginRevertIcon: false,
      renderGutterMenu: false,
      // Changed spaces are changes too.
      ignoreTrimWhitespace: false,
      hideUnchangedRegions: { enabled: true },
      useInlineViewWhenSpaceIsLimited: false,
    })
    const model = { original: createModel(pair.original, path), modified: createModel(pair.modified, path) }
    e.setModel(model)
    editor.current = e
    go.current = to => e.goToDiff(to)

    const right = e.getModifiedEditor()
    const arrows = right.createDecorationsCollection()
    const canRevert = () => !right.getOption(monaco.editor.EditorOption.readOnly) && model.original.getValueLength() > 0
    const draw = () => arrows.set(!canRevert() ? [] : read(e).map(c => {
      const line = arrowLine(c, model.modified.getLineCount())
      return { range: new monaco.Range(line, 1, line, 1), options: { glyphMarginClassName: 'revert-arrow', glyphMarginHoverMessage: { value: t('revertChange') } } }
    }))
    drawArrows.current = draw
    const revert = (c: Change, from = c.m, to = c.m + c.mlen - 1) => {
      const old = model.original.getLinesContent().slice(c.o - 1, c.o - 1 + c.olen)
      if (from <= c.m && to >= c.m + c.mlen - 1) return replaceLines(right, c.m, c.mlen, old)
      // Part of a change: old and new lines are matched in order, the last new line answers for what is left.
      const first = Math.max(from, c.m) - c.m
      const last = Math.min(to, c.m + c.mlen - 1) - c.m
      replaceLines(right, c.m + first, last - first + 1, old.slice(first, last === c.mlen - 1 ? undefined : last + 1))
    }
    const click = right.onMouseDown(ev => {
      if (ev.target.type !== monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN || !ev.event.leftButton || !canRevert()) return
      const line = ev.target.position.lineNumber
      const c = read(e).find(x => arrowLine(x, model.modified.getLineCount()) === line)
      if (c) revert(c)
    })
    right.addAction({
      id: 'repodeck.revert', label: t('revertLines'), contextMenuGroupId: '1_modification', contextMenuOrder: 0, precondition: '!editorReadonly',
      keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyMod.Alt | monaco.KeyCode.KeyZ],
      run: () => {
        const s = right.getSelection()
        if (!s || !canRevert()) return
        // A selection that stops at the start of a line does not include that line.
        const to = s.endLineNumber > s.startLineNumber && s.endColumn === 1 ? s.endLineNumber - 1 : s.endLineNumber
        const one = s.isEmpty()
        // From the bottom, so that the lines above keep their numbers.
        for (const c of read(e).reverse()) {
          const [from, end] = c.mlen ? [c.m, c.m + c.mlen - 1] : [arrowLine(c, model.modified.getLineCount()), arrowLine(c, model.modified.getLineCount())]
          if (from > to || end < s.startLineNumber) continue
          if (one || !c.mlen) revert(c)
          else revert(c, s.startLineNumber, to)
        }
      },
    })
    const drawn = e.onDidUpdateDiff(draw)

    let timer: ReturnType<typeof setTimeout> | undefined
    let saving = Promise.resolve()
    const save = () => {
      timer = undefined
      const text = model.modified.getValue(undefined, true)
      saving = saving.then(async () => {
        if (text === disk.current || !latest.current) return
        const before = disk.current
        disk.current = text
        // After a refusal the next read brings in what is really there.
        if (!(await latest.current.save(before, text))) disk.current = ''
      })
    }
    const sub = model.modified.onDidChangeContent(c => {
      if (c.isFlush) return
      latest.current?.touch()
      clearTimeout(timer)
      timer = setTimeout(save, 500)
    })
    return () => {
      if (timer) { clearTimeout(timer); save() }
      sub.dispose()
      drawn.dispose()
      click.dispose()
      go.current = null
      e.dispose()
      model.original.dispose()
      model.modified.dispose()
    }
  }, []) // eslint-disable-line

  useEffect(() => {
    editor.current?.updateOptions({ renderSideBySide: sideBySide, readOnly: !editable })
    editor.current?.getModifiedEditor().updateOptions({ glyphMargin: editable })
    drawArrows.current()
  }, [sideBySide, editable])

  useEffect(() => {
    editor.current?.getOriginalEditor().updateOptions(blame ? gutter(blame) : { lineNumbers: 'on', lineNumbersMinChars: 5 })
  }, [blame, sideBySide, editable])

  // The file changed on disk: show it and keep the scroll position.
  useEffect(() => {
    const m = editor.current?.getModel()
    if (!m) return
    if (m.original.getValue(undefined, true) !== pair.original) m.original.setValue(pair.original)
    if (m.modified.getValue(undefined, true) !== pair.modified) m.modified.setValue(pair.modified)
    disk.current = pair.modified
  }, [pair])

  return <div className="diff-host" ref={host} />
}
