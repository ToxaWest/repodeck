/** `alen` lines from `a` were replaced by `blen` lines from `b`. Counted from 0. */
export type Hunk = { a: number; alen: number; b: number; blen: number }

const LIMIT = 2000

/** Line diff (Myers). With more than LIMIT differences the whole middle becomes one hunk. */
export function diffLines(a: string[], b: string[]): Hunk[] {
  let head = 0
  while (head < a.length && head < b.length && a[head] === b[head]) head++
  let tail = 0
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++
  const n = a.length - head - tail
  const m = b.length - head - tail
  if (!n && !m) return []
  const whole = [{ a: head, alen: n, b: head, blen: m }]
  if (!n || !m) return whole

  const max = Math.min(n + m, LIMIT)
  const v = new Int32Array(2 * max + 3)
  const mid = max + 1
  const trace: Int32Array[] = []
  let found = -1
  for (let d = 0; d <= max && found < 0; d++) {
    trace.push(v.slice(mid - d - 1, mid + d + 2))
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[mid + k - 1] < v[mid + k + 1]) ? v[mid + k + 1] : v[mid + k - 1] + 1
      while (x < n && x - k < m && a[head + x] === b[head + x - k]) x++
      v[mid + k] = x
      if (x >= n && x - k >= m) { found = d; break }
    }
  }
  if (found < 0) return whole

  const hunks: Hunk[] = []
  let x = n
  let y = m
  for (let d = found; d > 0; d--) {
    const t = trace[d]
    const at = (k: number) => t[k + d + 1]
    const k = x - y
    const down = k === -d || (k !== d && at(k - 1) < at(k + 1))
    const px = at(down ? k + 1 : k - 1)
    const py = px - (down ? k + 1 : k - 1)
    // One edit: a line added at (px, py) or removed there.
    const last = hunks[0]
    const [ax, by] = [head + px, head + py]
    const [al, bl] = down ? [0, 1] : [1, 0]
    if (last && last.a === ax + al && last.b === by + bl) {
      last.a = ax; last.b = by; last.alen += al; last.blen += bl
    } else hunks.unshift({ a: ax, b: by, alen: al, blen: bl })
    x = px
    y = py
  }
  return hunks
}

/** A place in one pane: first line, counted from 1, and how many lines. */
export type Span = { at: number; len: number }

/** A place where a side differs from the common ancestor. */
export type Region = {
  kind: 'ours' | 'theirs' | 'same' | 'conflict'
  base: string[]
  ours: Span
  theirs: Span
  result: Span
  /** null: not decided yet, conflicts only. */
  takeOurs: boolean | null
  takeTheirs: boolean | null
  /** Changed by hand in the result. */
  edited: boolean
}

export const splitLines = (s: string) => s.split(/\r?\n/)
export const part = (lines: string[], s: Span) => lines.slice(s.at - 1, s.at - 1 + s.len)
export const isOpen = (r: Region) =>
  r.kind === 'conflict' && !r.edited && !r.takeOurs && !r.takeTheirs && (r.takeOurs === null || r.takeTheirs === null)

export function regionLines(r: Region, ours: string[], theirs: string[]) {
  if (!r.takeOurs && !r.takeTheirs) return r.base
  return [...(r.takeOurs ? part(ours, r.ours) : []), ...(r.takeTheirs ? part(theirs, r.theirs) : [])]
}

/** `base` is null when both sides added the file. */
export function merge3(base: string[] | null, ours: string[], theirs: string[]): { regions: Region[]; lines: string[] } {
  let left: Hunk[]
  let right: Hunk[]
  if (base) {
    left = diffLines(base, ours)
    right = diffLines(base, theirs)
  } else {
    // What both have in common stands in for the ancestor. Every difference is a conflict.
    left = []
    right = []
    base = []
    let from = 0
    for (const h of diffLines(ours, theirs)) {
      base.push(...ours.slice(from, h.a))
      left.push({ a: base.length, alen: 0, b: h.a, blen: h.alen })
      right.push({ a: base.length, alen: 0, b: h.b, blen: h.blen })
      from = h.a + h.alen
    }
    base.push(...ours.slice(from))
  }

  const regions: Region[] = []
  const lines: string[] = []
  let i = 0
  let j = 0
  let done = 0
  let shiftL = 0
  let shiftR = 0
  while (i < left.length || j < right.length) {
    const lo = Math.min(left[i]?.a ?? Infinity, right[j]?.a ?? Infinity)
    let hi = lo
    let dl = 0
    let dr = 0
    const [i0, j0] = [i, j]
    // Changes that overlap or touch belong together, as in Git.
    for (;;) {
      if (i < left.length && left[i].a <= hi) { const h = left[i++]; hi = Math.max(hi, h.a + h.alen); dl += h.blen - h.alen }
      else if (j < right.length && right[j].a <= hi) { const h = right[j++]; hi = Math.max(hi, h.a + h.alen); dr += h.blen - h.alen }
      else break
    }
    const o = { at: lo + shiftL + 1, len: hi - lo + dl }
    const t = { at: lo + shiftR + 1, len: hi - lo + dr }
    shiftL += dl
    shiftR += dr
    const same = o.len === t.len && part(ours, o).every((l, n) => l === theirs[t.at - 1 + n])
    const kind = i === i0 ? 'theirs' : j === j0 ? 'ours' : same ? 'same' : 'conflict'
    lines.push(...base.slice(done, lo))
    done = hi
    const undecided = kind === 'conflict' ? null : false
    const r: Region = {
      kind, base: base.slice(lo, hi), ours: o, theirs: t, result: { at: lines.length + 1, len: 0 }, edited: false,
      takeOurs: kind === 'ours' || kind === 'same' ? true : undecided, takeTheirs: kind === 'theirs' ? true : undecided,
    }
    const text = regionLines(r, ours, theirs)
    r.result.len = text.length
    lines.push(...text)
    regions.push(r)
  }
  lines.push(...base.slice(done))
  return { regions, lines }
}

/** Lines `s`..`e` of the result became `count` lines through typing: moves the regions along. */
export function shiftRegions(regions: Region[], s: number, e: number, count: number): Region[] {
  const delta = count - (e - s + 1)
  return regions.map(r => {
    const { at, len } = r.result
    if (e < at) return delta ? { ...r, result: { at: at + delta, len } } : r
    if (s >= at + len) return r
    const from = Math.min(at, s)
    const to = Math.max(at + len, e + 1) + delta
    return { ...r, edited: true, result: { at: from, len: Math.max(0, to - from) } }
  })
}

/** The line of pane `q` next to line `line` of pane `p`; both may be fractions. */
export function mapLine(regions: Region[], p: 'ours' | 'theirs' | 'result', q: 'ours' | 'theirs' | 'result', line: number) {
  let out = line
  for (const r of regions) {
    if (r[p].at > line) break
    const inside = line - r[p].at
    out = inside < r[p].len ? r[q].at + Math.min(inside, r[q].len) : r[q].at + r[q].len + inside - r[p].len
  }
  return out
}
