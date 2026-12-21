import { useEffect, useRef, type RefObject } from 'react'
import type { Blame, FilePair } from './api'
import { gutter } from './blame'
import { createModel, editorOptions, monaco } from './monaco'

export type Edit = {
  /** Called on every change, so that a read already under way is not shown over it. */
  touch: () => void
  save: (before: string, text: string) => Promise<boolean>
}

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
  const editable = !!edit && pair.editable

  useEffect(() => {
    const e = monaco.editor.createDiffEditor(host.current!, {
      ...editorOptions,
      originalEditable: false,
      renderOverviewRuler: true,
      renderMarginRevertIcon: true,
      hideUnchangedRegions: { enabled: true },
      useInlineViewWhenSpaceIsLimited: false,
    })
    const model = { original: createModel(pair.original, path), modified: createModel(pair.modified, path) }
    e.setModel(model)
    editor.current = e
    go.current = to => e.goToDiff(to)

    let timer: ReturnType<typeof setTimeout> | undefined
    let saving = Promise.resolve()
    const save = () => {
      timer = undefined
      const text = model.modified.getValue()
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
      go.current = null
      e.dispose()
      model.original.dispose()
      model.modified.dispose()
    }
  }, []) // eslint-disable-line

  useEffect(() => {
    editor.current?.updateOptions({ renderSideBySide: sideBySide, readOnly: !editable })
  }, [sideBySide, editable])

  useEffect(() => {
    editor.current?.getOriginalEditor().updateOptions(blame ? gutter(blame) : { lineNumbers: 'on', lineNumbersMinChars: 5 })
  }, [blame, sideBySide, editable])

  // The file changed on disk: show it and keep the scroll position.
  useEffect(() => {
    const m = editor.current?.getModel()
    if (!m) return
    if (m.original.getValue() !== pair.original) m.original.setValue(pair.original)
    if (m.modified.getValue() !== pair.modified) m.modified.setValue(pair.modified)
    disk.current = pair.modified
  }, [pair])

  return <div className="diff-host" ref={host} />
}
