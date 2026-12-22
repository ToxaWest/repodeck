import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'

export const ROW = 24

/** A long list that draws only the rows on screen. */
export function Rows({ count, current, render, role, label, onKeyDown }: {
  count: number
  /** Kept in view when it changes, -1 for none. */
  current: number
  render: (i: number) => ReactNode
  role: 'tree' | 'listbox'
  label: string
  onKeyDown?: (e: KeyboardEvent) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const [view, setView] = useState({ top: 0, height: 0 })
  useEffect(() => {
    const el = box.current!
    const watch = new ResizeObserver(() => setView({ top: el.scrollTop, height: el.clientHeight }))
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  useLayoutEffect(() => {
    const el = box.current!
    if (current < 0 || !view.height) return
    if (current * ROW < el.scrollTop) el.scrollTop = current * ROW
    else if ((current + 1) * ROW > el.scrollTop + el.clientHeight) el.scrollTop = (current + 1) * ROW - el.clientHeight
  }, [current, view.height > 0]) // eslint-disable-line
  const first = Math.max(0, Math.floor(view.top / ROW) - 5)
  const last = Math.min(count, Math.ceil((view.top + view.height) / ROW) + 5)
  return (
    <div className="rows" ref={box} tabIndex={0} role={role} aria-label={label} onKeyDown={onKeyDown} onScroll={e => setView({ top: e.currentTarget.scrollTop, height: e.currentTarget.clientHeight })}>
      <div style={{ height: count * ROW }} />
      {Array.from({ length: Math.max(0, last - first) }, (_, n) => (
        <div key={first + n} className="rows-row" style={{ top: (first + n) * ROW }}>{render(first + n)}</div>
      ))}
    </div>
  )
}
