import { baseName } from './store'

type Dir = { dirs: Map<string, Dir>; files: string[]; sorted: boolean }
export type Row = { path: string; name: string; depth: number; dir: boolean; open: boolean }

const newDir = (): Dir => ({ dirs: new Map(), files: [], sorted: false })
const order = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare

export function buildTree(files: string[]): Dir {
  const root = newDir()
  for (const f of files) {
    let d = root
    const parts = f.split('/')
    for (let i = 0; i < parts.length - 1; i++) {
      let next = d.dirs.get(parts[i])
      if (!next) d.dirs.set(parts[i], (next = newDir()))
      d = next
    }
    // A folder that is listed without its contents ends with a slash.
    if (parts[parts.length - 1]) d.files.push(parts[parts.length - 1])
  }
  return root
}

/** The rows that are visible with the folders in `open` unfolded. Only those are sorted. */
export function treeRows(root: Dir, open: Set<string>): Row[] {
  const rows: Row[] = []
  const walk = (d: Dir, prefix: string, depth: number) => {
    if (!d.sorted) {
      d.dirs = new Map([...d.dirs].sort(([a], [b]) => order(a, b)))
      d.files.sort(order)
      d.sorted = true
    }
    for (const [name, sub] of d.dirs) {
      const path = prefix + name
      const isOpen = open.has(path)
      rows.push({ path, name, depth, dir: true, open: isOpen })
      if (isOpen) walk(sub, `${path}/`, depth + 1)
    }
    for (const name of d.files) rows.push({ path: prefix + name, name, depth, dir: false, open: false })
  }
  walk(root, '', 0)
  return rows
}

export function parents(path: string) {
  const out: string[] = []
  for (let i = path.indexOf('/'); i > 0; i = path.indexOf('/', i + 1)) out.push(path.slice(0, i))
  return out
}

/** Settings files are hidden by .gitignore nearly always, and still have to be edited by hand. */
export const isEnv = (path: string) => baseName(path).startsWith('.env')

const FUZZY = 1000

function score(path: string, name: string, word: string) {
  const at = name.indexOf(word)
  if (at === 0) return name.length === word.length ? 0 : 1
  if (at > 0) return /[^a-z0-9]/.test(name[at - 1]) ? 2 : 3
  if (path.includes(word)) return 4
  // The letters in order, `gacs` finds game/actions.scss.
  let i = 0
  for (const c of path) if (c === word[i] && ++i === word.length) return FUZZY
  return -1
}

/** The best matches for the words in `query`, best first. */
export function findFiles(files: string[], query: string, limit: number): string[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const found: { path: string; score: number }[] = []
  for (const path of files) {
    const low = path.toLowerCase()
    const name = baseName(low)
    let total = 0
    for (const w of words) {
      const s = score(low, name, w)
      if (s < 0) { total = -1; break }
      total += s
    }
    if (total >= 0) found.push({ path, score: total })
  }
  // Guesses only help when nothing really matches.
  const exact = found.filter(f => f.score < FUZZY)
  return (exact.length ? exact : found).sort((a, b) => a.score - b.score || a.path.length - b.path.length || order(a.path, b.path)).slice(0, limit).map(f => f.path)
}
