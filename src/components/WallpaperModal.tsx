import { useRef, useState } from 'react'
import { THEMES } from './LiveScene'
import { DEFAULT_WALL, SOFT_WALL, WALL_LIMITS, type SceneSettings } from '../lib/wallpaper'
import { Icon } from './Icons'
import Modal from './Modal'

/* One wallpaper for the whole app. Whatever is picked here shows on the Home hero AND behind every page.
   The page copy is blurred and darkened by the sliders; the hero copy stays sharper so the ring card stands out. */

export type WallSource = 'default' | 'custom' | 'live' | 'evolve'

interface Props {
  current: WallSource
  theme: string
  dim: number
  blur: number
  shade: number
  custom: 'image' | 'video' | null
  onScene: (patch: Partial<SceneSettings>) => void
  onFile: (f: File) => Promise<string | null>
  onClear: () => void
  onClose: () => void
}

export default function WallpaperModal({ current, theme, dim, blur, shade, custom, onScene, onFile, onClear, onClose }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const pick = async (f?: File) => {
    if (!f) return
    setBusy(true); setError(null)
    const err = await onFile(f)
    setBusy(false)
    if (err) setError(err)
    else onScene({ live: false, bg: 'custom' })
  }

  const tile = (active: boolean) =>
    `group rounded-xl p-1.5 text-center transition-all ${active ? 'bg-teal/15 ring-1 ring-teal/60' : 'hover:bg-white/[0.05]'}`
  const label = (active: boolean) => `mt-1.5 block truncate text-xs ${active ? 'text-teal' : 'text-muted group-hover:text-ink'}`

  return (
    <Modal label="Wallpaper" onClose={onClose}>
      <h2 className="text-lg font-semibold">Wallpaper</h2>
      <p className="mt-1 text-sm text-muted">One wallpaper for the whole app: it shows on this card and behind every page.</p>

      <div className="mt-5 grid grid-cols-3 gap-3">
        <button onClick={() => onScene({ live: false, bg: 'default' })} aria-pressed={current === 'default'} className={tile(current === 'default')}>
          <span className="grid h-16 place-items-center rounded-lg bg-[linear-gradient(160deg,#1b3b5a,#0d2233_55%,#3a2a1a)]"><Icon name="play" className="size-4 text-ink/80" /></span>
          <span className={label(current === 'default')}>Default</span>
        </button>
        {custom && (
          <button onClick={() => onScene({ live: false, bg: 'custom' })} aria-pressed={current === 'custom'} className={tile(current === 'custom')}>
            <span className="grid h-16 place-items-center rounded-lg bg-white/[0.06]"><Icon name="image" className="size-4 text-ink/80" /></span>
            <span className={label(current === 'custom')}>My {custom}</span>
          </button>
        )}
        {THEMES.map(t => {
          const active = current === 'live' && theme === t.id
          return (
            <button key={t.id} onClick={() => onScene({ theme: t.id, live: true })} aria-pressed={active} className={tile(active)}>
              <span className="block h-16 rounded-lg" style={{ background: `linear-gradient(180deg, ${t.v['--sky1']}, ${t.v['--sky2']} 55%, ${t.v['--sky3']})` }} />
              <span className={label(active)}>{t.label}</span>
            </button>
          )
        })}
      </div>

      <button onClick={() => input.current?.click()} disabled={busy}
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 py-4 text-sm text-muted transition-colors hover:border-teal/50 hover:text-teal disabled:opacity-60">
        <Icon name="image" className="size-4" />
        {busy ? 'Saving…' : custom ? `Replace my ${custom}` : 'Upload image, GIF or video'}
      </button>
      <input ref={input} type="file" accept="image/*,video/*" hidden onChange={e => { pick(e.target.files?.[0]); e.target.value = '' }} />
      <p className="mt-2 text-xs text-muted/80">Videos play muted on a loop (max 40 MB). Everything stays in this browser.</p>
      {error && <p role="alert" className="mt-2 text-sm text-red-400">{error}</p>}
      {custom && (
        <button onClick={() => { onClear(); if (current === 'custom') onScene({ bg: 'default' }) }} className="mt-3 rounded-lg px-2 py-2 text-sm text-muted hover:text-red-400">Remove my {custom}</button>
      )}

      <div className="mt-5 rounded-xl bg-white/[0.04] p-3.5">
        <div className="flex items-center justify-between">
          <p className="text-sm">Look</p>
          <div className="flex gap-1.5">
            <button type="button" onClick={() => onScene({ blur: 0, shade: 0 })}
              className="rounded-lg border border-white/10 px-2.5 py-1 text-xs transition-colors hover:border-teal/40 hover:text-teal">Clear</button>
            <button type="button" onClick={() => onScene({ blur: DEFAULT_WALL.blur, shade: DEFAULT_WALL.shade, dim: 0.25 })}
              className="rounded-lg border border-white/10 px-2.5 py-1 text-xs transition-colors hover:border-teal/40 hover:text-teal">Default</button>
            <button type="button" onClick={() => onScene({ blur: SOFT_WALL.blur, shade: 0.475 })}
              className="rounded-lg border border-white/10 px-2.5 py-1 text-xs transition-colors hover:border-teal/40 hover:text-teal">Soft</button>
          </div>
        </div>
        <label className="mt-3 block text-sm">
          <span className="flex justify-between text-muted"><span>Blur</span><span className="tabular-nums">{blur === 0 ? 'Off' : `${blur} px`}</span></span>
          <input type="range" min={0} max={WALL_LIMITS.blur} value={blur} onChange={e => onScene({ blur: Number(e.target.value) })} className="mt-2 h-6 w-full cursor-pointer accent-teal" aria-label="Wallpaper blur" />
        </label>
        <label className="mt-2 block text-sm">
          <span className="flex justify-between text-muted"><span>Page darkness</span><span className="tabular-nums">{Math.round(shade * 100)}%</span></span>
          <input type="range" min={0} max={Math.round(WALL_LIMITS.shade * 100)} value={Math.round(shade * 100)} onChange={e => onScene({ shade: Number(e.target.value) / 100 })} className="mt-2 h-6 w-full cursor-pointer accent-teal" aria-label="Darkness of the wallpaper behind pages" />
        </label>
        <label className="mt-2 block text-sm">
          <span className="flex justify-between text-muted"><span>Card darkness (text readability)</span><span className="tabular-nums">{Math.round(dim * 100)}%</span></span>
          <input type="range" min={0} max={70} value={Math.round(dim * 100)} onChange={e => onScene({ dim: Number(e.target.value) / 100 })}
            className="mt-2 h-6 w-full cursor-pointer accent-teal" aria-label="Darkness of the wallpaper on the progress card" />
        </label>
        <p className="mt-1 text-xs text-muted/80">Blur softens the page around this card. Past the default it lightly softens the card too.</p>
      </div>

      <button onClick={onClose} className="mt-5 w-full rounded-lg border border-white/10 px-3.5 py-2 text-sm transition-colors hover:border-teal/40 hover:text-teal">Done</button>
    </Modal>
  )
}
