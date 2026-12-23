import type { Profile } from './api'
import type { Lang } from './i18n'
import { useCallback, useState } from 'react'

export type Config = { roots: string[]; excluded: string[]; repos: string[]; autoFetch: boolean; lang: Lang; profiles: Profile[] }
export const emptyConfig: Config = { roots: [], excluded: [], repos: [], autoFetch: false, lang: 'auto', profiles: [] }

function read<T>(key: string, fallback: T): T {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? 'null')
    return v === null ? fallback : typeof fallback === 'object' && !Array.isArray(fallback) ? { ...fallback, ...v } : v
  } catch {
    return fallback
  }
}

/** useState that survives restarts. */
export function useStored<T>(key: string, fallback: T) {
  const [value, setValue] = useState<T>(() => read(key, fallback))
  const set = useCallback(
    (next: T | ((prev: T) => T)) =>
      setValue(prev => {
        const v = typeof next === 'function' ? (next as (p: T) => T)(prev) : next
        localStorage.setItem(key, JSON.stringify(v))
        return v
      }),
    [key],
  )
  return [value, set] as const
}

export const baseName = (p: string) => p.slice(p.lastIndexOf('/') + 1) || p
export const dirName = (p: string) => p.slice(0, Math.max(0, p.lastIndexOf('/')))

/** Runs `fn` over the items, a few at a time. */
export async function pool<T>(items: T[], size: number, fn: (item: T) => Promise<unknown>) {
  const queue = [...items]
  await Promise.all(
    Array.from({ length: Math.min(size, queue.length) }, async () => {
      for (let i = queue.shift(); i !== undefined; i = queue.shift()) await fn(i)
    }),
  )
}

/** Two letters for a project: `west-play` gives WP, `shop` gives SH. */
export function initials(name: string) {
  const words = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  const letters = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? name).slice(0, 2)
  return letters.toUpperCase()
}

/** Muted, readable under white letters, and unlike the blue, green and red that mark changes, pushes and errors. */
export const COLORS = ['#8b5fa8', '#35807f', '#a1633a', '#6b66b8', '#8c7330', '#a3578a', '#5f7585', '#74793a', '#96606a', '#7f6d5c']

/** The folder name decides, so a project has the same color after a restart and on another computer. */
export function autoColor(name: string) {
  let h = 2166136261
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619)
  return (h >>> 0) % COLORS.length
}

/** Favorites first, the order inside both parts stays. */
export function favoritesFirst(repos: string[], favorites: string[]) {
  const fav = new Set(favorites)
  return [...repos.filter(p => fav.has(p)), ...repos.filter(p => !fav.has(p))]
}
