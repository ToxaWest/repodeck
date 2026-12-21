import 'monaco-editor/features/register.all.js'
import * as monaco from 'monaco-editor/editor/editor.api.js'
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker'
import { useEffect, useRef } from 'react'
import type { FilePair } from './api'

// Syntax colours only. The full language services would add several megabytes of workers.
import.meta.glob('/node_modules/monaco-editor/esm/vs/languages/definitions/*/register.js', { eager: true })
const byExtension: Record<string, string> = { json: 'javascript', jsonc: 'javascript', vue: 'html', svelte: 'html', astro: 'html' }

self.MonacoEnvironment = { getWorker: () => new EditorWorker() }

monaco.editor.defineTheme('repodeck', {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: 'keyword', foreground: 'CF8E6D' },
    { token: 'string', foreground: '6AAB73' },
    { token: 'number', foreground: '2AACB8' },
    { token: 'comment', foreground: '7A7E85' },
    { token: 'type', foreground: 'BCBEC4' },
    { token: 'identifier', foreground: 'BCBEC4' },
    { token: 'delimiter', foreground: 'BCBEC4' },
  ],
  colors: {
    'editor.background': '#1E1F22',
    'editor.foreground': '#BCBEC4',
    'editorLineNumber.foreground': '#4B5059',
    'diffEditor.insertedLineBackground': '#29443699',
    'diffEditor.insertedTextBackground': '#3C6B4F88',
    'diffEditor.removedLineBackground': '#45302B99',
    'diffEditor.removedTextBackground': '#74433A88',
    'diffEditor.unchangedRegionBackground': '#2B2D30',
  },
})

let seq = 0

export default function Diff({ pair, path, sideBySide }: { pair: FilePair; path: string; sideBySide: boolean }) {
  const host = useRef<HTMLDivElement>(null)
  const editor = useRef<monaco.editor.IStandaloneDiffEditor>(null)
  const shown = useRef('')

  useEffect(() => {
    const e = monaco.editor.createDiffEditor(host.current!, {
      theme: 'repodeck',
      readOnly: true,
      bracketPairColorization: { enabled: false },
      automaticLayout: true,
      fontSize: 13,
      fontFamily: '"JetBrains Mono", Menlo, "DejaVu Sans Mono", monospace',
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      renderOverviewRuler: true,
      hideUnchangedRegions: { enabled: true },
      useInlineViewWhenSpaceIsLimited: false,
    })
    editor.current = e
    return () => {
      const m = e.getModel()
      e.dispose()
      m?.original.dispose()
      m?.modified.dispose()
      shown.current = ''
    }
  }, [])

  useEffect(() => {
    editor.current?.updateOptions({ renderSideBySide: sideBySide })
  }, [sideBySide])

  useEffect(() => {
    const e = editor.current!
    const old = e.getModel()
    if (old && shown.current === path) {
      // The same file changed on disk: keep the scroll position.
      if (old.original.getValue() !== pair.original) old.original.setValue(pair.original)
      if (old.modified.getValue() !== pair.modified) old.modified.setValue(pair.modified)
      return
    }
    const id = ++seq
    // The language is detected from the file name in the URI.
    const model = (side: string, text: string) =>
      monaco.editor.createModel(text, byExtension[path.slice(path.lastIndexOf('.') + 1)], monaco.Uri.from({ scheme: 'repodeck', authority: `${side}${id}`, path: `/${path}` }))
    e.setModel({ original: model('a', pair.original), modified: model('b', pair.modified) })
    shown.current = path
    old?.original.dispose()
    old?.modified.dispose()
  }, [pair, path])

  return <div className="diff-host" ref={host} />
}
