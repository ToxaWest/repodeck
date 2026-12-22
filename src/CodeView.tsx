import { useEffect, useRef } from 'react'
import { createModel, editorOptions, monaco } from './monaco'

/** `length` selects the match, 0 only puts the cursor there. A new object each time. */
export type Place = { line: number; column: number; length: number }

/** One file, for reading. Mounted once per file. */
export default function CodeView({ text, path, place }: { text: string; path: string; place: Place | null }) {
  const host = useRef<HTMLDivElement>(null)
  const editor = useRef<monaco.editor.IStandaloneCodeEditor>(null)
  useEffect(() => {
    const model = createModel(text, path)
    const e = monaco.editor.create(host.current!, { ...editorOptions, model, readOnly: true, lineNumbersMinChars: 4 })
    editor.current = e
    return () => { e.dispose(); model.dispose() }
  }, []) // eslint-disable-line
  useEffect(() => {
    const m = editor.current!.getModel()!
    if (m.getValue() === text) return
    const state = editor.current!.saveViewState()
    m.setValue(text)
    editor.current!.restoreViewState(state)
  }, [text])
  useEffect(() => {
    if (!place) return
    const range = new monaco.Range(place.line, place.column, place.line, place.column + place.length)
    editor.current!.setSelection(range)
    editor.current!.revealRangeInCenter(range)
  }, [place])
  return <div className="diff-host" ref={host} />
}
