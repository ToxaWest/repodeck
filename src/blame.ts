import type { Blame, Origin } from './api'
import { locale, t } from './i18n'

export const isLocal = (o: Origin) => /^0+$/.test(o.hash)
const escape = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

/** Text for the editor's line number column: date, author, number. */
export function gutter(b: Blame) {
  const date = new Intl.DateTimeFormat(locale(), { day: '2-digit', month: '2-digit', year: '2-digit' })
  const labels = b.commits.map(o => {
    const who = isLocal(o) ? cut(t('notCommitted'), 21) : `${date.format(o.time * 1000)} ${cut(o.author, 12)}`
    return who
  })
  const width = Math.max(0, ...labels.map(l => l.length))
  const digits = String(b.lines.length).length
  return {
    lineNumbersMinChars: width + digits + 2,
    lineNumbers: (n: number) => {
      const i = b.lines[n - 1]
      // The editor puts this into the page as HTML, and an author can have any name.
      return i === undefined ? String(n) : `<span class="blame">${escape(labels[i])}</span>${String(n).padStart(digits)}`
    },
  }
}
