import { t } from './i18n'
import { monaco } from './monaco'

export type Edit = {
  /** Called on every change, so that a read already under way is not shown over it. */
  touch: () => void
  save: (before: string, text: string) => Promise<boolean>
}

/** Saves what is typed after a pause, and shows what other programs write without losing what is not saved yet. */
export function autosave(editor: monaco.editor.ICodeEditor, start: string, edit: () => Edit | undefined, delay: number) {
  const model = editor.getModel()!
  /** What is on disk, as far as this editor knows, and what was last read from there. */
  let disk = start
  let seen = start
  let timer: ReturnType<typeof setTimeout> | undefined
  let saving = 0
  let queue = Promise.resolve()
  let gone = false
  const settle = () => {
    if (timer || saving || gone) return
    disk = seen
    if (model.getValue(undefined, true) === seen) return
    const view = editor.saveViewState()
    model.setValue(seen)
    editor.restoreViewState(view)
  }
  const flush = () => {
    if (!timer) return
    clearTimeout(timer)
    timer = undefined
    const text = model.getValue(undefined, true)
    const target = edit()
    if (!target) return
    saving++
    queue = queue.then(async () => {
      const before = disk
      if (text !== before && (await target.save(before, text))) {
        disk = text
        if (seen === before) seen = text
      }
      saving--
      // After a refusal this brings in what is really there, or the next read does.
      if (seen !== disk) settle()
    })
  }
  const subs = [
    model.onDidChangeContent(c => {
      if (c.isFlush) return
      edit()?.touch()
      clearTimeout(timer)
      timer = setTimeout(flush, delay)
    }),
    editor.onDidBlurEditorText(flush),
    (editor as monaco.editor.IStandaloneCodeEditor).addAction({ id: 'repodeck.save', label: t('save'), keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS], run: flush }),
  ]
  window.addEventListener('blur', flush)
  return {
    /** The file was read again. */
    show: (text: string) => { seen = text; settle() },
    dispose: () => {
      flush()
      gone = true
      window.removeEventListener('blur', flush)
      subs.forEach(s => s.dispose())
    },
  }
}
