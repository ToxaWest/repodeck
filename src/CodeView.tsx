import { useEffect, useRef } from 'react'
import { autosave, type Edit } from './autosave'
import { createModel, editorOptions, monaco } from './monaco'

/** `length` selects the match, 0 only puts the cursor there. A new object each time. */
export type Place = { line: number; column: number; length: number }

/** One file. Mounted once per file. With `edit` it can be changed and is saved by itself. */
export default function CodeView({ text, path, place, edit }: { text: string; path: string; place: Place | null; edit?: Edit }) {
  const host = useRef<HTMLDivElement>(null)
  const editor = useRef<monaco.editor.IStandaloneCodeEditor>(null)
  const saver = useRef<ReturnType<typeof autosave>>(null)
  const latest = useRef(edit)
  latest.current = edit
  useEffect(() => {
    const model = createModel(text, path)
    const e = monaco.editor.create(host.current!, { ...editorOptions, model, lineNumbersMinChars: 4 })
    editor.current = e
    // Longer than in the diff: programs that watch their settings should not see half a line.
    saver.current = autosave(e, text, () => latest.current, 1000)
    return () => { saver.current!.dispose(); e.dispose(); model.dispose() }
  }, []) // eslint-disable-line
  useEffect(() => editor.current!.updateOptions({ readOnly: !edit }), [!edit]) // eslint-disable-line
  useEffect(() => saver.current!.show(text), [text])
  useEffect(() => {
    if (!place) return
    const range = new monaco.Range(place.line, place.column, place.line, place.column + place.length)
    editor.current!.setSelection(range)
    editor.current!.revealRangeInCenter(range)
  }, [place])
  return <div className="diff-host" ref={host} />
}
