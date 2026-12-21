import type { LogEntry } from './api'

type Line = { from: number; to: number; color: number }
export type Row = { col: number; color: number; top: Line[]; bottom: Line[]; width: number }

/**
 * Places commits in lanes. A lane is reserved for the commit it waits for, so a line stays in its
 * column until that commit appears. Expects children before their parents.
 */
export function layout(commits: Pick<LogEntry, 'hash' | 'parents'>[]): Row[] {
  let lanes: ({ hash: string; color: number } | null)[] = []
  let colors = 0
  const free = () => {
    const i = lanes.indexOf(null)
    return i < 0 ? lanes.length : i
  }
  return commits.map(c => {
    const before = lanes
    lanes = [...lanes]
    let col = lanes.findIndex(l => l?.hash === c.hash)
    if (col < 0) {
      col = free()
      lanes[col] = { hash: c.hash, color: colors++ }
    }
    const color = lanes[col]!.color
    // Every line that waited for this commit ends in it.
    const top = before.flatMap((l, i) => (l?.hash === c.hash ? [{ from: i, to: col, color: l.color }] : []))
    const through = before.flatMap((l, i) => (l && l.hash !== c.hash ? [{ from: i, to: i, color: l.color }] : []))
    lanes = lanes.map(l => (l?.hash === c.hash ? null : l))
    const down = c.parents.map((p, n) => {
      let i = lanes.findIndex(l => l?.hash === p)
      // The first parent keeps the leftmost lane, even if another lane waits for it already.
      if (i < 0 || (n === 0 && i > col)) {
        i = n === 0 ? col : free()
        lanes[i] = { hash: p, color: n === 0 ? color : colors++ }
      }
      return { from: col, to: i, color: n === 0 ? color : lanes[i]!.color }
    })
    const width = Math.max(before.length, lanes.length, col + 1)
    while (lanes.length && !lanes[lanes.length - 1]) lanes.pop()
    return { col, color, top: [...top, ...through], bottom: [...down, ...through], width }
  })
}
