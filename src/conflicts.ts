/** One conflict in a file with markers. Line numbers count from 1 and include the marker lines. */
export type Block = { start: number; end: number; middle: number; ours: string[]; theirs: string[] }

export function findBlocks(lines: string[]): Block[] {
  const blocks: Block[] = []
  let b: (Block & { part: 'ours' | 'base' | 'theirs' }) | null = null
  lines.forEach((line, i) => {
    if (/^<{7}( |$)/.test(line)) b = { start: i + 1, end: 0, middle: 0, ours: [], theirs: [], part: 'ours' }
    else if (!b) return
    else if (b.part === 'ours' && /^\|{7}( |$)/.test(line)) b.part = 'base'
    else if (b.part !== 'theirs' && /^={7}$/.test(line)) { b.part = 'theirs'; b.middle = i + 1 }
    else if (b.part === 'theirs' && /^>{7}( |$)/.test(line)) {
      const { part: _, ...done } = b
      blocks.push({ ...done, end: i + 1 })
      b = null
    } else if (b.part !== 'base') b[b.part].push(line)
  })
  return blocks
}

/** The line, from 1, where `part` begins in `lines`, or 0. */
export function locate(lines: string[], part: string[]) {
  if (!part.length) return 0
  return lines.findIndex((_, i) => part.every((p, n) => lines[i + n] === p)) + 1
}
