import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import type { Change } from './api'
import { t } from './i18n'
import { baseName, COLORS, dirName, initials } from './store'

const paths = {
  branch: 'M5 3v7M5 13a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM11 6a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm0 0c0 3-6 2-6 4.5',
  refresh: 'M13 8a5 5 0 1 1-1.5-3.5M13 2v3h-3',
  settings: 'M2 4.5h7M12 4.5h2M2 11.5h2M7 11.5h7M10.5 6a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM5.5 13a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z',
  up: 'M8 13V3M4 7l4-4 4 4',
  down: 'M8 3v10M4 9l4 4 4-4',
  fetch: 'M8 2v7M5 6.5l3 3 3-3M3 13h10',
  undo: 'M3 6h7a3.5 3.5 0 0 1 0 7H6M6 3 3 6l3 3',
  folder: 'M2 4.5h4l1.5 1.5H14v7H2z',
  close: 'M4 4l8 8M12 4l-8 8',
  plus: 'M8 3v10M3 8h10',
  history: 'M8 4.5V8l2.5 1.5M3 8a5 5 0 1 0 1.5-3.5M3 2.5V5h2.5',
  chevron: 'M4 6.5l4 4 4-4',
  user: 'M8 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM3 13.5c0-2.5 2-4 5-4s5 1.5 5 4',
  copy: 'M5.5 5.5h8v8h-8zM10.5 5.5V2.5h-8v8h3',
  eye: 'M1.5 8s2.5-4 6.5-4 6.5 4 6.5 4-2.5 4-6.5 4-6.5-4-6.5-4ZM8 9.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z',
  panel: 'M2.5 3h11v10h-11zM6 3v10',
  split: 'M2.5 3h11v10h-11zM8 3v10',
  star: 'M8 2l1.85 3.75 4.15.6-3 2.9.7 4.1L8 11.4l-3.7 1.95.7-4.1-3-2.9 4.15-.6z',
}
/** The project's letters on its color. The name is always next to it or in a label. */
export const Chip = ({ name, color }: { name: string; color: number }) => (
  <span className="chip" style={{ background: COLORS[color] }} aria-hidden="true">{initials(name)}</span>
)

export const Icon = ({ name }: { name: keyof typeof paths }) => (
  <svg className="icon" viewBox="0 0 16 16" aria-hidden="true"><path d={paths[name]} /></svg>
)

export function IconButton(p: { icon: keyof typeof paths; label: string; onClick: () => void; disabled?: boolean; active?: boolean; spin?: boolean }) {
  return (
    <button className={`icon-btn${p.active ? ' active' : ''}${p.spin ? ' spin' : ''}`} title={p.label} aria-label={p.label} aria-pressed={p.active} disabled={p.disabled} onClick={p.onClick}>
      <Icon name={p.icon} />
    </button>
  )
}

export function Modal({ title, onClose, children, footer, wide }: { wide?: boolean; title: string; onClose: () => void; children: ReactNode; footer: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => ref.current?.showModal(), [])
  return (
    <dialog ref={ref} className={wide ? 'wide' : undefined} aria-label={title} onCancel={e => { e.preventDefault(); onClose() }}>
      <h2>{title}</h2>
      <div className="modal-body">{children}</div>
      <footer>{footer}</footer>
    </dialog>
  )
}

/** The end of a long name stays visible: there the files of a series differ. */
const TAIL = 14

export function FileRow({ file, active, onSelect, check, onDiscard, hideDir, onMenu }: {
  file: Change
  active: boolean
  onSelect: () => void
  check?: { on: boolean; set: (on: boolean) => void }
  onDiscard?: () => void
  hideDir?: boolean
  onMenu?: (e: MouseEvent) => void
}) {
  const name = baseName(file.path)
  return (
    <div className={`row file${active ? ' active' : ''}`} onContextMenu={onMenu}>
      {check && <input type="checkbox" aria-label={t('includeFile', file.path)} checked={check.on} onChange={e => check.set(e.target.checked)} />}
      <button className="row-main" onClick={onSelect} title={file.orig ? `${file.orig} → ${file.path}` : file.path}>
        <span className={`fname k-${file.kind}`}>{name.length > 24 ? <><span>{name.slice(0, -TAIL)}</span><span>{name.slice(-TAIL)}</span></> : name}</span>
        {!hideDir && <span className="muted ellipsis dir-name">{dirName(file.path)}</span>}
      </button>
      {onDiscard && file.kind !== 'conflict' && <IconButton icon="undo" label={t('revertFile', name)} onClick={onDiscard} />}
    </div>
  )
}

/** Drag handle for the width of the panel on its left, or on its right. */
export function Splitter({ width, setWidth, right }: { width: number; setWidth: (w: number) => void; right?: boolean }) {
  const start = useRef<{ x: number; w: number } | null>(null)
  return (
    <div
      className="splitter"
      onPointerDown={(e: PointerEvent<HTMLDivElement>) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        start.current = { x: e.clientX, w: width }
      }}
      onPointerMove={e => start.current && setWidth(Math.min(600, Math.max(220, start.current.w + (e.clientX - start.current.x) * (right ? -1 : 1))))}
      onPointerUp={() => (start.current = null)}
    />
  )
}

export type MenuItem = { label: string; run: () => void; disabled?: boolean } | { color: number; pick: (color: number) => void } | 'line'
export type MenuAt = { x: number; y: number; items: MenuItem[] }

export function ContextMenu({ at, onClose }: { at: MenuAt; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ left: at.x, top: at.y })
  useLayoutEffect(() => {
    const r = ref.current!.getBoundingClientRect()
    setPos({ left: Math.max(4, Math.min(at.x, innerWidth - r.width - 8)), top: Math.max(4, Math.min(at.y, innerHeight - r.height - 8)) })
    ref.current!.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
  }, [at])
  return (
    <div className="menu-back" onMouseDown={onClose} onContextMenu={e => { e.preventDefault(); onClose() }}>
      <div
        className="menu context" role="menu" ref={ref} style={pos} onMouseDown={e => e.stopPropagation()}
        onKeyDown={e => {
          if (e.key === 'Escape') return onClose()
          const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0
          if (!step) return
          e.preventDefault()
          const all = [...ref.current!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
          all[(all.indexOf(document.activeElement as HTMLButtonElement) + step + all.length) % all.length]?.focus()
        }}
      >
        {at.items.map((m, i) => m === 'line' ? <hr key={i} /> : 'pick' in m ? (
          <div key={i} className="swatches" role="group" aria-label={t('color')}>
            {COLORS.map((c, n) => (
              <button key={c} role="menuitemradio" aria-checked={n === m.color} aria-label={`${t('color')} ${n + 1}`} style={{ background: c }} onClick={() => { onClose(); m.pick(n) }} />
            ))}
          </div>
        ) : (
          <button key={i} role="menuitem" className="row" disabled={m.disabled} onClick={() => { onClose(); m.run() }}>{m.label}</button>
        ))}
      </div>
    </div>
  )
}

export function Prompt({ title, label, initial, action, cancel, onSubmit, onClose }: {
  title: string; label: string; initial: string; action: string; cancel: string; onSubmit: (v: string) => void; onClose: () => void
}) {
  const [v, setV] = useState(initial)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => input.current?.select(), [])
  const submit = () => v.trim() && v.trim() !== initial && onSubmit(v.trim())
  return (
    <Modal title={title} onClose={onClose} footer={<><button onClick={onClose}>{cancel}</button><button className="primary" disabled={!v.trim() || v.trim() === initial} onClick={submit}>{action}</button></>}>
      <label className="field">{label}<input ref={input} value={v} onChange={e => setV(e.target.value)} onKeyDown={e => e.key === 'Enter' && submit()} /></label>
    </Modal>
  )
}
