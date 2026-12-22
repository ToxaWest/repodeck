import { useEffect, useState } from 'react'
import { api } from './api'
import { errorText, locale, t } from './i18n'

const TYPES: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', jfif: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif',
  bmp: 'image/bmp', ico: 'image/x-icon', svg: 'image/svg+xml', apng: 'image/apng', heic: 'image/heic', tif: 'image/tiff', tiff: 'image/tiff',
}
const typeOf = (path: string) => TYPES[path.slice(path.lastIndexOf('.') + 1).toLowerCase()]
export const isImage = (path: string) => !!typeOf(path)
export const isSvg = (path: string) => typeOf(path) === TYPES.svg

/** Where to read a side from. `rev` is null for the working file. */
export type ImageAt = { rev: string | null; path: string }
export type ImagePair = { repo: string; before: ImageAt | null; after: ImageAt }

const size = (n: number) => {
  const [v, unit] = n < 1024 ? [n, 'B'] : n < 1024 * 1024 ? [n / 1024, 'KB'] : [n / 1024 / 1024, 'MB']
  return `${v.toLocaleString(locale(), { maximumFractionDigits: v < 10 ? 1 : 0 })} ${unit}`
}

type Side = { url: string; bytes: number } | null

/** `version` changes when the file on disk does. */
export function ImageDiff({ repo, before, after, version }: ImagePair & { version: unknown }) {
  const [sides, setSides] = useState<[Side, Side] | null>(null)
  const [error, setError] = useState('')
  const key = JSON.stringify([repo, before, after])
  useEffect(() => {
    let stale = false
    const urls: string[] = []
    const read = async (at: ImageAt | null): Promise<Side> => {
      const data = at && (await api.image(repo, at.rev, at.path))
      if (!data?.byteLength || stale) return null
      const url = URL.createObjectURL(new Blob([data], { type: typeOf(at!.path) }))
      urls.push(url)
      return { url, bytes: data.byteLength }
    }
    setError('')
    Promise.all([read(before), read(after)]).then(s => !stale && setSides(s), e => !stale && setError(errorText(e)))
    return () => { stale = true; urls.forEach(u => URL.revokeObjectURL(u)) }
  }, [key, version]) // eslint-disable-line

  if (error) return <p className="empty">{error}</p>
  if (!sides) return null
  const [a, b] = sides
  if (!a && !b) return <p className="empty">{t('e_binary')}</p>
  return (
    <div className="images">
      {a && <Picture key={a.url} side={a} title={b ? t('before') : t('deletedImage')} />}
      {b && <Picture key={b.url} side={b} title={a ? t('after') : ''} />}
    </div>
  )
}

function Picture({ side, title }: { side: NonNullable<Side>; title: string }) {
  const [dim, setDim] = useState('')
  const [bad, setBad] = useState(false)
  const [full, setFull] = useState(false)
  return (
    <figure>
      <figcaption>{title && <strong>{title}</strong>} <span className="muted">{[dim, size(side.bytes)].filter(Boolean).join(' · ')}</span></figcaption>
      {bad ? <p className="empty">{t('badImage')}</p> : (
        <div className={full ? 'full' : ''}>
          <img src={side.url} alt={title} title={full ? t('fitImage') : t('fullImage')} onClick={() => setFull(f => !f)}
            onLoad={e => setDim(`${e.currentTarget.naturalWidth}×${e.currentTarget.naturalHeight}`)} onError={() => setBad(true)} />
        </div>
      )}
    </figure>
  )
}
