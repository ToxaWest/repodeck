import 'monaco-editor/features/register.all.js'
import * as monaco from 'monaco-editor/editor/editor.api.js'
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker'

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
/** A model whose language is detected from the file name in the URI. */
export function createModel(text: string, path: string) {
  const uri = monaco.Uri.from({ scheme: 'repodeck', authority: `f${++seq}`, path: `/${path}` })
  return monaco.editor.createModel(text, byExtension[path.slice(path.lastIndexOf('.') + 1)], uri)
}

export const editorOptions = {
  theme: 'repodeck',
  automaticLayout: true,
  fontSize: 13,
  fontFamily: '"JetBrains Mono", Menlo, "DejaVu Sans Mono", monospace',
  minimap: { enabled: false },
  scrollBeyondLastLine: false,
  bracketPairColorization: { enabled: false },
  // This is for reviewing, not for writing code: no popups while typing.
  quickSuggestions: false,
  suggestOnTriggerCharacters: false,
  wordBasedSuggestions: 'off' as const,
}

/** Replaces `len` lines from `at`, as one step for undo. */
export function replaceLines(e: monaco.editor.ICodeEditor, at: number, len: number, lines: string[]) {
  const model = e.getModel()!
  const eol = model.getEOL()
  const count = model.getLineCount()
  let range: monaco.Range
  let text: string
  if (at === 1 && (len >= count || model.getValueLength() === 0)) {
    range = model.getFullModelRange()
    text = lines.join(eol)
  } else if (at + len > count) {
    // Up to the end of the file: the line break before goes with the lines.
    range = new monaco.Range(at - 1, model.getLineMaxColumn(at - 1), count, model.getLineMaxColumn(count))
    text = lines.map(l => eol + l).join('')
  } else {
    range = new monaco.Range(at, 1, at + len, 1)
    text = lines.map(l => l + eol).join('')
  }
  e.pushUndoStop()
  e.executeEdits('repodeck', [{ range, text }])
  e.pushUndoStop()
}

export { monaco }
