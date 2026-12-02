import React, { useEffect, useMemo, useRef, useState, type JSX, type PointerEvent } from 'react'
import {
  PRIORITY_RANK, catById, dayKey, dayPct, earliestWeekOffset, habitStreak, insight, streak, tasksOn, weekAverage, weekDots, weekStartOf,
  type AppState, type HabitFields, type Task,
} from '../lib/core'
import { Icon } from './Icons'
import { LiveClock } from './DigitalClock'
import { RingArc, RingValue } from './RingProgress'
import { isTouchDevice } from '../lib/device'
import { DEFAULT_WALL } from '../lib/wallpaper'
import { useShell } from '../lib/shell'
import HeroSettingsModal, { type CustomTab } from './HeroSettingsModal'
import LiveScene from './LiveScene'
import WallpaperModal from './WallpaperModal'
import type { SceneSettings, Wallpaper } from '../lib/wallpaper'
import { DEFAULT_RING_LABEL, useHeroPrefs } from '../lib/heroPrefs'
import { FOCUS_EVENT, NOTES_EVENT, QUICK_EVENT, focusRequest } from './QuickActions'
import Switch from './Switch'
import WeekNav, { SlideText, useWeekNav, weekRangeLabel } from './WeekNav'
import TopBar from './TopBar'
import HabitModal from './HabitModal'
import type { Tab } from './Sidebar'

interface Props {
  state: AppState
  wall: Wallpaper | null
  /** The app wallpaper (same one behind every page). The hero shows it too; null = use the live scene. */
  heroMedia: Wallpaper | null
  scene: SceneSettings
  onSetScene: (patch: Partial<SceneSettings>) => void
  onSetWallFile: (f: File) => Promise<string | null>
  onClearWall: () => void
  onToggle: (id: string) => void
  onAdd: (fields: HabitFields) => void
  onRemove: (id: string) => void
  onUpdate: (id: string, fields: HabitFields) => void
  onSetName: (name: string) => void
  onNavigate: (tab: Tab) => void
}
type Status = 'done' | 'active' | 'due' | 'upcoming' | 'todo'
type ModalKind = 'wall' | 'custom'
interface Session { taskId: string; endsAt: number; total: number }
interface Note { id: string; text: string; at: number }

const RING_R = 118
const CIRC = 2 * Math.PI * RING_R
const IMG_KEY = 'evolveRingImage', FOCUS_KEY = 'evolveFocus', NOTES_KEY = 'evolveNotes'
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const LABEL: Record<Status, string> = { done: 'Complete', active: 'In progress', due: 'Due', upcoming: 'Upcoming', todo: 'To do' }
const QUOTES = [
  'Small steps every day lead to big results.',
  'Discipline today, freedom tomorrow.',
  'Better choices, bigger tomorrow.',
  'A little progress each day adds up.',
  "Keep going. You're closer than you think.",
]
const pad = (n: number) => String(n).padStart(2, '0')
const toMin = (t?: string) => (t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : null)
const mmss = (ms: number) => { const s = Math.ceil(ms / 1000); return `${pad(Math.floor(s / 60))}:${pad(s % 60)}` }
const read = <T,>(key: string, fallback: T): T => {
  try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : fallback } catch { return fallback }
}
const write = (key: string, v: unknown) => {
  try { if (v == null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(v)) } catch { /* storage blocked or full */ }
}
const eyebrow = 'text-[11px] font-medium uppercase tracking-[0.18em]'

export default function Home({ state, wall, heroMedia, scene, onSetScene, onSetWallFile, onClearWall, onToggle, onRemove, onUpdate, onSetName, onNavigate }: Props) {
  const [now, setNow] = useState(() => new Date())
  const { clock: clockPrefs, ring, setClock, setRing, resetClock, resetRing } = useHeroPrefs()
  const [stored, setStored] = useState<Session | null>(() => read<Session | null>(FOCUS_KEY, null))
  // In Minimal visuals the page only re-renders every second when seconds or a focus countdown are on screen.
  const minimal = useShell()?.prefs.visuals === 'minimal'
  // The clock ticks on its own (<LiveClock>), so the whole page only needs a 1s heartbeat while a focus countdown runs.
  // On phones that is the only time it ticks every second; otherwise every 15s keeps the dial and lists fresh.
  const lazyTick = minimal || isTouchDevice()
  const tickMs = !lazyTick || stored ? 1000 : 15000
  useEffect(() => { const i = setInterval(() => setNow(new Date()), tickMs); return () => clearInterval(i) }, [tickMs])
  // Analog hands: angles keep growing from where the real clock was on mount, so they glide past 12 instead of rewinding.
  const [dial0] = useState(() => {
    const d = new Date()
    return { t: d.getTime(), min: (d.getMinutes() + d.getSeconds() / 60) * 6, hr: ((d.getHours() % 12) + d.getMinutes() / 60) * 30 }
  })
  const minDeg = dial0.min + ((now.getTime() - dial0.t) / 60000) * 6
  const hrDeg = dial0.hr + ((now.getTime() - dial0.t) / 3600000) * 30

  const tasks = tasksOn(state, now)
  const done = state.completions[dayKey(now)] ?? {}
  const isDone = (t: Task) => !!done[t.id]
  const doneCount = tasks.filter(isDone).length
  const pct = dayPct(state, now)
  const nowMin = now.getHours() * 60 + now.getMinutes()

  const [modal, setModal] = useState<ModalKind | null>(null)
  const [customTab, setCustomTab] = useState<CustomTab>('clock')
  const [menu, setMenu] = useState(false)
  const pillRef = useRef<HTMLDivElement>(null)
  const [allNotes, setAllNotes] = useState(false)
  const heroRef = useRef<HTMLElement>(null)
  const [pinned, setPinned] = useState<string | null>(null)
  const [flipping, setFlipping] = useState<string | null>(null)
  const [notes, setNotes] = useState<Note[]>(() => read<Note[]>(NOTES_KEY, []))
  const session = stored && tasks.some(t => t.id === stored.taskId) ? stored : null
  const finished = useRef(false)
  const saveSession = (s: Session | null) => {
    setStored(s); write(FOCUS_KEY, s)
    window.dispatchEvent(new CustomEvent('evolve:focus', { detail: s ? s.endsAt : 0 })) // the pet goes quiet while you focus
  }
  const saveNotes = (n: Note[]) => { setNotes(n); write(NOTES_KEY, n) }

  // The wallpaper pill opens a small menu; it closes on an outside press or Escape.
  useEffect(() => {
    if (!menu) return
    const away = (e: globalThis.PointerEvent) => { if (!pillRef.current?.contains(e.target as Node)) setMenu(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false) }
    document.addEventListener('pointerdown', away)
    window.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', away); window.removeEventListener('keydown', esc) }
  }, [menu])

  // A finished focus session completes its habit.
  useEffect(() => {
    if (session && now.getTime() >= session.endsAt && !finished.current) {
      finished.current = true
      if (!done[session.taskId]) onToggle(session.taskId)
      saveSession(null)
    }
  })

  // The ring and percentage ease to their value inside <RingArc>/<RingValue> (no page re-render per frame).

  // Custom picture inside the ring: resized to 640px and kept in this browser only.
  const [ringImg, setRingImg] = useState<string | null>(() => { try { return localStorage.getItem(IMG_KEY) } catch { return null } })
  const fileRef = useRef<HTMLInputElement>(null)
  const pickImage = (file?: File) => {
    if (!file || !file.type.startsWith('image/')) return
    const url = URL.createObjectURL(file), img = new Image()
    img.onload = () => {
      const S = 640, c = document.createElement('canvas')
      c.width = c.height = S
      const k = Math.max(S / img.width, S / img.height), w = img.width * k, h = img.height * k
      c.getContext('2d')!.drawImage(img, (S - w) / 2, (S - h) / 2, w, h)
      URL.revokeObjectURL(url)
      const data = c.toDataURL('image/jpeg', 0.82)
      try { localStorage.setItem(IMG_KEY, data); setRingImg(data) } catch { alert('That image could not be saved. Try a different one.') }
    }
    img.src = url
  }
  const resetImage = () => { try { localStorage.removeItem(IMG_KEY) } catch { /* ignore */ } setRingImg(null) }

  // Timeline order, status, and the single focus task.
  const status = (t: Task): Status => {
    const m = toMin(t.time)
    return isDone(t) ? 'done' : session?.taskId === t.id ? 'active' : m === null ? 'todo' : m <= nowMin ? 'due' : 'upcoming'
  }
  const sorted = [...tasks].sort((a, b) => (toMin(a.time) ?? 1e4) - (toMin(b.time) ?? 1e4) || PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority])
  const remaining = sorted.filter(t => !isDone(t))
  const highLeft = remaining.filter(t => t.priority === 'high').length
  const focusTask = (session && tasks.find(t => t.id === session.taskId)) ||
    remaining.find(t => t.id === pinned) ||
    [...remaining].sort((a, b) =>
      Number(status(b) === 'due') - Number(status(a) === 'due') ||
      PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
      (toMin(a.time) ?? 1e4) - (toMin(b.time) ?? 1e4))[0]
  // Light the orb first, then let the task leave the focus card once the animation has played.
  const flip = (t: Task) => {
    if (flipping) return
    if (t.id !== focusTask?.id || isDone(t)) { onToggle(t.id); return }
    setFlipping(t.id)
    window.setTimeout(() => { onToggle(t.id); setFlipping(null) }, 950)
  }
  const on = (t: Task) => isDone(t) || flipping === t.id
  // Tapping a row makes it the "Next up" task; the play button on a row starts a focus session on it straight away.
  const choose = (id: string) => { if (!session && !done[id]) setPinned(id) }
  const focusOn = (t: Task) => {
    const total = (t.duration ?? 25) * 60000
    finished.current = false
    setPinned(t.id)
    saveSession({ taskId: t.id, endsAt: Date.now() + total, total })
  }
  const startFocus = () => {
    if (!focusTask) { window.dispatchEvent(new CustomEvent(QUICK_EVENT, { detail: 'habit' })); return }
    focusOn(focusTask)
  }
  // Opens the add form as a habit (the core of the app); the Habit / Task switch at the top changes it.
  const addTask = () => window.dispatchEvent(new CustomEvent(QUICK_EVENT, { detail: 'habit' }))

  // The hero's own scene / video only runs while the hero is on screen (big saving on phones once you scroll to your list).
  const [offscreen, setOffscreen] = useState(false)
  const heroVideo = useRef<HTMLVideoElement>(null)
  // Same file as the page backdrop (phones get the smaller -mobile.mp4, like the backdrop does).
  const heroUrl = heroMedia?.url ?? ''
  const pickSrc = (u: string) => isTouchDevice() && /\.mp4$/.test(u) && !u.startsWith('blob:') ? u.replace(/\.mp4$/, '-mobile.mp4') : u
  const [heroSrc, setHeroSrc] = useState(() => pickSrc(heroUrl))
  useEffect(() => { setHeroSrc(pickSrc(heroUrl)) }, [heroUrl])
  // The card stays crisp up to the default blur (only the page around it is blurred, so the card stands out).
  // Past that it gets a light share (a third of the extra, max 8px), so pushing the slider visibly softens it too.
  const heroBlur = Math.min(8, Math.round(Math.max(0, scene.blur - DEFAULT_WALL.blur) / 3))
  const heroFilter = heroBlur > 0 ? { filter: `blur(${heroBlur}px)` } : undefined
  useEffect(() => {
    const el = heroRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => setOffscreen(!e.isIntersecting), { rootMargin: '0px 0px -10% 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  useEffect(() => {
    const v = heroVideo.current
    if (!v) return
    if (offscreen) v.pause(); else v.play().catch(() => { /* autoplay may need a gesture */ })
  }, [offscreen, heroMedia])
  const left = session ? Math.max(0, session.endsAt - now.getTime()) : 0
  // The global quick-action button asks for focus (from any page) and adds notes; Home just reacts.
  const startRef = useRef(startFocus)
  startRef.current = startFocus
  useEffect(() => {
    if (focusRequest.pending) { focusRequest.pending = false; startRef.current() }
    const onFocus = () => startRef.current()
    const onNotes = () => setNotes(read<Note[]>(NOTES_KEY, []))
    window.addEventListener(FOCUS_EVENT, onFocus)
    window.addEventListener(NOTES_EVENT, onNotes)
    return () => { window.removeEventListener(FOCUS_EVENT, onFocus); window.removeEventListener(NOTES_EVENT, onNotes) }
  }, [])

  // Momentum and the one insight, both computed from real completions.
  // These look back over 4 weeks of days, so they are computed once per change to your data (or a new day), not on every tick or re-render.
  const today = dayKey(now)
  const nav = useWeekNav(earliestWeekOffset(state, now))
  const off = nav.offset
  const { week, days, cur, delta, insightText } = useMemo(() => {
    const week = weekDots(state, now, off)
    const days = streak(state)
    const avg = (back: number) => {
      let sum = 0, n = 0
      for (let i = back; i < back + 7; i++) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)
        if (tasksOn(state, d).length) { sum += dayPct(state, d); n++ }
      }
      return n ? sum / n : null
    }
    // This week keeps its rolling 7-day comparison; any other week is compared with the calendar week before it.
    const cur = off === 0 ? avg(0) : weekAverage(state, now, off)
    const prev = off === 0 ? avg(7) : weekAverage(state, now, off - 1)
    const delta = cur !== null && prev !== null ? Math.round(cur - prev) : null
    const byDay = DAYS.map(() => ({ s: 0, n: 0 }))
    for (let i = 0; i < 28; i++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)
      if (tasksOn(state, d).length) { byDay[d.getDay()].s += dayPct(state, d); byDay[d.getDay()].n++ }
    }
    const best = byDay.map((x, k) => ({ k, v: x.n >= 2 ? x.s / x.n : -1 })).sort((a, b) => b.v - a.v)[0]
    const insightText = best.v >= 50 ? `Your strongest day lately is ${DAYS[best.k]}, averaging ${Math.round(best.v)}% completion.` : insight(state, now)
    return { week, days, cur, delta, insightText }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, today, off])

  const hour = now.getHours()
  const statement = !tasks.length ? 'Nothing scheduled yet today.'
    : pct === 100 ? 'Everything is done. Well earned.'
    : highLeft ? `${highLeft} priorit${highLeft > 1 ? 'ies' : 'y'} left today.`
    : pct >= 50 ? "You're building momentum."
    : pct > 0 ? 'Good start. Keep the pace.'
    : 'A clean slate. Start with your focus.'
  const askName = () => {
    const n = window.prompt('What should I call you?', state.name)
    if (n && n.trim()) onSetName(n.trim().slice(0, 40))
  }
  const ago = (at: number) => {
    const m = Math.floor((now.getTime() - at) / 60000)
    return m < 1 ? 'just now' : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.floor(m / 60)}h ago` : `${Math.floor(m / 1440)}d ago`
  }
  // Parallax follows the pointer at most once per frame, .
  const nudgeFrame = useRef(0)
  const nudge = (e: PointerEvent<HTMLElement>) => {
    if (e.pointerType === 'touch' || isTouchDevice()) return
    const el = heroRef.current
    if (!el || nudgeFrame.current) return
    const { clientX, clientY } = e
    nudgeFrame.current = requestAnimationFrame(() => {
      nudgeFrame.current = 0
      const r = el.getBoundingClientRect()
      el.style.setProperty('--px', String(((clientX - r.left) / r.width - 0.5) * 2))
      el.style.setProperty('--py', String(((clientY - r.top) / r.height - 0.5) * 2))
    })
  }
  const settle = () => { heroRef.current?.style.setProperty('--px', '0'); heroRef.current?.style.setProperty('--py', '0') }
  const delay = (n: number) => ({ animationDelay: `${n * 90}ms` })
  const btn = 'rounded-full border border-white/15 px-3.5 py-1.5 text-sm transition-colors hover:border-teal/40 hover:text-teal'

  const date = now.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
  const quote = QUOTES[Math.floor(now.getTime() / 86400000) % QUOTES.length]
  const tile = (t: Task, size = 'size-9') => {
    const cat = catById(t.catId)
    return (
      <span className={`grid ${size} shrink-0 place-items-center rounded-xl`} style={{ backgroundColor: `${cat.color}1F`, color: cat.color }}>
        <Icon name={cat.icon} className="size-4" />
      </span>
    )
  }
  const sub = (t: Task) => `${catById(t.catId).label}${t.time ? ` · ${t.time}` : ''}${t.duration ? ` · ${t.duration} min` : ''}`

  // ── Select mode: long-press (or right-click) a task to select it, then tap others to add them. ──
  const [selected, setSelected] = useState<Set<string> | null>(null)
  const [editing, setEditing] = useState<Task | null>(null)
  const selecting = selected !== null
  const press = useRef<{ timer: number; x: number; y: number }>({ timer: 0, x: 0, y: 0 })
  const buzz = () => { try { navigator.vibrate?.(15) } catch { /* unsupported */ } }
  const startSelect = (id: string) => { buzz(); setSelected(new Set([id])) }
  const toggleSel = (id: string) => setSelected(cur => {
    const n = new Set(cur ?? [])
    if (n.has(id)) n.delete(id); else n.add(id)
    return n.size ? n : null
  })
  const exitSelect = () => setSelected(null)
  const anyTimed = sorted.some(t => !!t.time)
  const allSelected = selecting && sorted.length > 0 && sorted.every(t => selected!.has(t.id))
  const selectAll = () => setSelected(allSelected ? null : new Set(sorted.map(t => t.id)))
  const deleteSelected = () => {
    if (!selected?.size) return
    const n = selected.size
    if (!confirm(n === 1 ? 'Delete this task from today onward?' : `Delete these ${n} tasks from today onward?`)) return
    selected.forEach(id => onRemove(id))
    exitSelect()
  }
  const editSelected = () => {
    const id = selected && [...selected][0]
    const t = id ? tasks.find(x => x.id === id) : null
    if (t) { setEditing(t); exitSelect() }
  }
  // Drop ids that no longer exist (deleted elsewhere / a new day), and leave select mode with Escape.
  useEffect(() => {
    if (!selected) return
    const live = new Set(sorted.map(t => t.id))
    if ([...selected].some(id => !live.has(id))) {
      const n = new Set([...selected].filter(id => live.has(id)))
      setSelected(n.size ? n : null)
    }
  })
  useEffect(() => {
    if (!selecting) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setSelected(null) }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [selecting])
  // The finger that finished a long-press must not also "tap" whatever ends up under it. Phones only sometimes send
  // that click, so: ignore one click that lands right as that finger lifts, and forget about it on the next touch.
  const swallowLiftClick = () => {
    let upAt = 0
    const up = () => { upAt = Date.now(); window.addEventListener('pointerdown', done, true) }
    const click = (e: MouseEvent) => { if (upAt && Date.now() - upAt < 300) { e.stopPropagation(); e.preventDefault() } done() }
    const done = () => {
      window.removeEventListener('pointerup', up, true); window.removeEventListener('click', click, true)
      window.removeEventListener('pointerdown', done, true); window.clearTimeout(t)
    }
    window.addEventListener('pointerup', up, true)
    window.addEventListener('click', click, true)
    const t = window.setTimeout(done, 2000)
  }
  const pressHandlers = (id: string) => ({
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      const p = press.current
      if (e.button !== 0 || selecting) return
      p.x = e.clientX; p.y = e.clientY
      window.clearTimeout(p.timer)
      p.timer = window.setTimeout(() => { p.timer = 0; swallowLiftClick(); startSelect(id) }, 450)
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const p = press.current
      if (p.timer && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8) { window.clearTimeout(p.timer); p.timer = 0 }
    },
    onPointerUp: () => { window.clearTimeout(press.current.timer); press.current.timer = 0 },
    onPointerCancel: () => { window.clearTimeout(press.current.timer); press.current.timer = 0 },
    onContextMenu: (e: React.MouseEvent) => { e.preventDefault(); if (!selecting) startSelect(id) },
  })
  // While selecting, the orb and pet step aside so the action bar has the bottom of the screen to itself.
  useEffect(() => {
    document.documentElement.toggleAttribute('data-selecting', selecting)
    return () => document.documentElement.removeAttribute('data-selecting')
  }, [selecting])

  const customize: { label: string; icon: JSX.Element; run: () => void }[] = [
    { label: 'Wallpaper', icon: <Icon name="image" className="size-4 text-teal" />, run: () => setModal('wall') },
    { label: 'Clock', icon: <Icon name="clock" className="size-4 text-teal" />, run: () => { setCustomTab('clock'); setModal('custom') } },
    { label: 'Ring text', icon: <Icon name="edit" className="size-4 text-teal" />, run: () => { setCustomTab('ring'); setModal('custom') } },
    { label: 'Ring image', icon: <Icon name="goal" className="size-4 text-teal" />, run: () => fileRef.current?.click() },
    ...(ringImg ? [{ label: 'Remove ring image', icon: <Icon name="close" className="size-4 text-teal" />, run: resetImage }] : []),
  ]
  const customizeMenu = (
    <div ref={pillRef} className="relative">
      <button onClick={() => setMenu(o => !o)} aria-haspopup="menu" aria-expanded={menu} aria-label="Customize home" title="Customize home"
        className="grid size-10 place-items-center rounded-full text-ink/75 transition-colors hover:bg-white/[0.08] hover:text-ink">
        <Icon name="sliders" className="size-[19px]" />
      </button>
      <ul role="menu" aria-label="Customize home" inert={!menu}
        className={`glass absolute right-0 top-full z-40 mt-2 w-48 origin-top-right rounded-2xl p-1.5 transition-[opacity,transform] duration-200 ease-out ${menu ? 'scale-100 opacity-100' : 'pointer-events-none scale-95 opacity-0'}`}>
        {customize.map(m => (
          <li key={m.label} role="none">
            <button role="menuitem" onClick={() => { setMenu(false); m.run() }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm transition-colors hover:bg-white/10 hover:text-teal">
              {m.icon}{m.label}
            </button>
          </li>
        ))}
      </ul>
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={e => { pickImage(e.target.files?.[0]); e.target.value = '' }} />
    </div>
  )

  return (
    <div className="home">
      {/* ── Hero: clock, greeting and the progress dial sit straight on the scene (no card around them) ── */}
      <section ref={heroRef} onPointerMove={nudge} onPointerLeave={settle} data-offscreen={offscreen || undefined}
        className="home-hero relative isolate -mt-6 lg:mt-0 lg:overflow-hidden lg:rounded-3xl lg:border lg:border-white/10">
        <div aria-hidden="true" className="home-hero-media absolute inset-0 -z-10 overflow-hidden">
          {heroMedia ? (
            heroMedia.kind === 'video'
              ? <video ref={heroVideo} key={heroSrc} src={heroSrc} autoPlay muted loop playsInline disablePictureInPicture
                  onError={() => { if (heroSrc !== heroMedia.url) setHeroSrc(heroMedia.url) }}
                  className="absolute inset-0 size-full scale-105 object-cover" style={heroFilter} preload={minimal ? 'metadata' : 'auto'} />
              : <img src={heroMedia.url} alt="" className="wall-zoom absolute inset-0 size-full object-cover" style={heroFilter} />
          ) : <LiveScene theme={scene.theme} hero />}
          <div className="absolute inset-0" style={{ backgroundColor: `rgba(3, 9, 14, ${scene.dim})` }} />
          <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-transparent to-black/20" />
        </div>

        <div className="relative px-4 pb-8 pt-6 sm:px-8 lg:pb-8 lg:pt-8">
          <TopBar name={state.name} actions={customizeMenu} center>
            <div className="hero-text">
              {clockPrefs.date && <p className="mb-1 text-sm text-ink/70">{date}</p>}
              <LiveClock prefs={clockPrefs} />
              <p className="mt-3 text-xl font-semibold">
                Good {hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'},{' '}
                <button onClick={askName} title="Change name" className="hover:text-teal">{state.name || 'there'}</button>
              </p>
              <p className="mx-auto mt-1 max-w-xs text-sm text-ink/75 md:mx-0">{quote}</p>
            </div>
          </TopBar>

          <div className="grid items-center gap-6 md:grid-cols-[auto_minmax(0,1fr)] md:gap-10">
            <div className="flex flex-col items-center text-center">
              <div className="relative size-[200px] sm:size-[230px]">
                <div aria-hidden="true" className="absolute -inset-5 rounded-full bg-[radial-gradient(circle,rgba(61,220,151,0.14),transparent_70%)]" />
                <div className="ring-face absolute inset-[7.5%] overflow-hidden rounded-full bg-white/[0.07] shadow-[inset_0_0_36px_rgba(255,255,255,0.16)] ring-1 ring-white/25">
                  {ringImg && <img src={ringImg} alt="" className="h-full w-full object-cover" />}
                  <div className={`absolute inset-0 ${ringImg ? 'bg-[radial-gradient(circle,rgba(3,9,14,0.7),rgba(3,9,14,0.1)_85%)]' : ''}`} />
                </div>
                <svg viewBox="0 0 260 260" className="absolute inset-0 size-full -rotate-90" role="img" aria-label={`${pct}% complete`}>
                  <defs>
                    <linearGradient id="ring-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#3ddc97" /><stop offset="50%" stopColor="#2fd0c4" /><stop offset="100%" stopColor="#3b8cff" />
                    </linearGradient>
                  </defs>
                  <circle cx="130" cy="130" r={RING_R} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="12" />
                  <RingArc pct={pct} r={RING_R} circ={CIRC} />
                </svg>
                <div aria-hidden="true" className="dial-hand hour" style={{ transform: `rotate(${hrDeg}deg)` }}><i /></div>
                <div aria-hidden="true" className="dial-hand minute" style={{ transform: `rotate(${minDeg}deg)` }}><i /></div>
                <div className="absolute inset-0 grid place-content-center [text-shadow:0_1px_12px_rgba(0,0,0,0.5)]">
                  <div className="font-display text-5xl font-medium tabular-nums tracking-tight"><RingValue pct={pct} /><span className="text-2xl text-ink/80">%</span></div>
                  <div className="mx-auto mt-1 max-w-[9rem] text-balance break-words text-center text-xs leading-tight text-ink/85">{ring.label.trim() || DEFAULT_RING_LABEL}</div>
                  {ring.count && <div className="mt-0.5 text-[11px] tabular-nums text-ink/70">{doneCount} / {tasks.length} completed</div>}
                </div>
              </div>
              <p className="mt-4 text-sm text-ink/80 [text-shadow:0_1px_10px_rgba(0,0,0,0.5)]">{statement}</p>
            </div>

            {/* Up next: the one action card on the hero (start a focus session, or tick it off) */}
            <div className="glass up-next min-w-0 overflow-hidden rounded-2xl p-4">
              {session && focusTask ? (
                <div>
                  <div className="flex items-center gap-3">
                    {tile(focusTask, 'size-10')}
                    <div className="min-w-0 flex-1">
                      <p className={`${eyebrow} text-teal`}>Focusing</p>
                      <p className="truncate font-semibold">{focusTask.text}</p>
                    </div>
                    <button onClick={() => saveSession(null)} className={`${btn} text-ink/75`}>Stop</button>
                  </div>
                  <div className="mt-3 flex items-end justify-between">
                    <span className="font-display text-4xl font-light tabular-nums">{mmss(left)}</span>
                    <span className="text-xs text-ink/60">{focusTask.duration ?? 25} min session</span>
                  </div>
                  <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/15">
                    <div className="h-full rounded-full bg-gradient-to-r from-mint to-blue transition-[width] duration-1000 ease-linear" style={{ width: `${100 - (left / session.total) * 100}%` }} />
                  </div>
                </div>
              ) : focusTask ? (
                <div className="flex items-center gap-3">
                  <span key={`next-${focusTask.id}`} className="swap flex min-w-0 flex-1 items-center gap-3">
                    {tile(focusTask, 'size-10')}
                    <span className="min-w-0">
                      <span className={`${eyebrow} block text-teal`}>Up next</span>
                      <span className="block truncate font-semibold leading-snug">{focusTask.text}</span>
                      <span className="block truncate text-xs text-ink/65">
                        {focusTask.duration ?? 25} min{habitStreak(state, focusTask, now) > 0 && ` · ${habitStreak(state, focusTask, now)}-day streak`}
                      </span>
                    </span>
                  </span>
                  <button onClick={startFocus} aria-label={`Start focus on ${focusTask.text}`}
                    className="flex shrink-0 items-center gap-1.5 rounded-full bg-teal px-3.5 py-2 text-sm font-semibold text-bg transition-opacity hover:opacity-90">
                    <Icon name="play" className="size-3.5" />Focus
                  </button>
                  <Switch key={`done-${focusTask.id}`} checked={on(focusTask)} onChange={() => flip(focusTask)} label={`Mark ${focusTask.text} done`} />
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold">{tasks.length ? 'All done for today' : 'Nothing planned yet'}</p>
                    <p className="text-sm text-ink/65">{tasks.length ? 'Rest well. Tomorrow starts fresh.' : 'Add a task or habit to get going.'}</p>
                  </div>
                  {!tasks.length && <button onClick={addTask} className={btn}>Add</button>}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ── Content: plain sections, no glass. Glass is kept for things you tap that float (nav, menus, the Up next card). ── */}
      <div className="mt-2 grid grid-cols-[minmax(0,1fr)] items-start gap-x-6 gap-y-7 lg:mt-8 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <section aria-labelledby="home-today" className="fade-up min-w-0" style={delay(1)}>
          {selecting ? (
            <div className="section-head sel-head">
              <button onClick={exitSelect} className="flex items-center gap-1.5 rounded-full px-2 py-1.5 text-sm text-ink/80 hover:text-ink" aria-label="Cancel selection">
                <Icon name="close" className="size-4" />Cancel
              </button>
              <span className="text-sm font-semibold tabular-nums">{selected!.size} selected</span>
              <button onClick={selectAll} className="rounded-full px-2 py-1.5 text-sm font-medium text-teal">{allSelected ? 'Deselect all' : 'Select all'}</button>
            </div>
          ) : (
            <div className="section-head">
              <h2 id="home-today" className="section-title">Today</h2>
              <span className="flex items-center gap-3">
                <span className="text-xs tabular-nums text-ink/60">{doneCount} of {tasks.length} done</span>
                <button onClick={addTask} aria-label="Add a habit or task" className="grid size-8 place-items-center rounded-full bg-white/[0.08] text-ink/80 transition-colors hover:bg-teal/20 hover:text-teal">
                  <Icon name="plus" className="size-4" />
                </button>
              </span>
            </div>
          )}
          <div className="surface overflow-hidden rounded-2xl" data-selecting={selecting || undefined}>
            {sorted.length === 0 ? (
              <div className="px-4 py-6 text-center">
                <p className="text-sm text-ink/65">Nothing scheduled today.</p>
                <button onClick={addTask} className={`${btn} mt-3`}>Add your first habit</button>
              </div>
            ) : (
              <ul className="divide-y divide-white/[0.07]">
                {sorted.map(t => {
                  const st = status(t)
                  const isNext = !session && !selecting && t.id === focusTask?.id
                  const picked = !!selected?.has(t.id)
                  // Time column only exists when some task today has a time; untimed rows just leave the space empty.
                  const timeCol = anyTimed && (
                    <span className="w-11 shrink-0 text-left">
                      {t.time && <span className={`block text-sm font-semibold tabular-nums ${on(t) ? 'text-ink/40' : st === 'due' ? 'text-lifestyle' : 'text-ink/90'}`}>{t.time}</span>}
                    </span>
                  )
                  const body = (
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate text-[15px] transition-colors duration-300 ${on(t) ? 'text-ink/40 line-through' : ''}`}>{t.text}</span>
                      <span className="block truncate text-xs text-ink/55">
                        {catById(t.catId).label}{t.duration ? ` · ${t.duration} min` : ''}
                        {!on(t) && (st === 'due' || st === 'active') && <span className={st === 'due' ? 'text-lifestyle' : 'text-blue'}> · {LABEL[st]}</span>}
                        {on(t) && <span className="text-teal/80"> · Done</span>}
                      </span>
                    </span>
                  )
                  return (
                    <li key={t.id} data-next={isNext || undefined} data-picked={picked || undefined} {...pressHandlers(t.id)}
                      className="today-row flex items-center gap-3 px-3 py-2.5 sm:px-4">
                      {selecting ? (
                        <button onClick={() => toggleSel(t.id)} role="checkbox" aria-checked={picked} aria-label={`Select ${t.text}`}
                          className="flex min-w-0 flex-1 items-center gap-3 text-left">
                          <span className={`sel-box grid size-6 shrink-0 place-items-center rounded-full border-2 ${picked ? 'border-teal bg-teal text-bg' : 'border-white/30'}`}>
                            {picked && <Icon name="check" className="size-3.5" />}
                          </span>
                          {timeCol}
                          {tile(t)}
                          {body}
                        </button>
                      ) : (
                        <>
                          <button onClick={() => choose(t.id)} disabled={!!session}
                            title={on(t) ? 'Hold to edit or delete' : 'Tap to make it next · hold to edit or delete'}
                            className="flex min-w-0 flex-1 items-center gap-3 text-left disabled:cursor-default">
                            {timeCol}
                            {tile(t)}
                            {body}
                          </button>
                          {!on(t) && !session && (
                            <button onClick={() => focusOn(t)} aria-label={`Start focus on ${t.text}`} title="Start focus"
                              className="grid size-9 shrink-0 place-items-center rounded-full text-ink/55 transition-colors hover:bg-teal/15 hover:text-teal">
                              <Icon name="play" className="size-3.5" />
                            </button>
                          )}
                          <Switch checked={on(t)} onChange={() => flip(t)} label={`Mark ${t.text} done`} />
                        </>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
            <button onClick={() => onNavigate('Habits')}
              className="flex w-full items-center justify-between border-t border-white/[0.07] px-4 py-3 text-sm text-teal transition-colors hover:bg-white/[0.04]">
              <span>View all habits</span>
              <span className="flex items-center gap-1 text-xs text-ink/55">Edit, history &amp; streaks<Icon name="chevron" className="size-4 text-teal" /></span>
            </button>
          </div>
          {sorted.length > 0 && !selecting && <p className="mt-2 px-1 text-[11px] text-ink/45">Tap a task to make it next. Hold a task to edit, delete or select several.</p>}
        </section>

        <div className="space-y-7">
          <section aria-labelledby="home-week" className="fade-up" style={delay(2)}>
            <div className="section-head">
              <h2 id="home-week" className="section-title">This week</h2>
              <span className="flex items-center gap-1 text-xs text-ink/65"><Icon name="flame" className="size-3.5 text-orange-400" />{days} day streak</span>
            </div>
            <div className="surface rounded-2xl p-4">
              <WeekNav showReset className="mb-3" offset={off} dir={nav.dir} label={weekRangeLabel(weekStartOf(now, off))}
                canPrev={nav.canPrev} canNext={nav.canNext} onPrev={nav.prev} onNext={nav.next} onReset={nav.reset} />
              <div className="grid grid-cols-7 gap-1.5 text-center">
                {week.map((d, i) => {
                  const fill = d.future || !d.hasTasks ? 0 : d.pct > 0 ? Math.max(d.pct, 12) : 0
                  return (
                    <div key={i} className="flex flex-col items-center gap-1.5">
                      <div title={d.future || !d.hasTasks ? '' : `${d.pct}%`}
                        className={`relative h-14 w-full max-w-6 overflow-hidden rounded-full bg-white/[0.07] ${d.isToday ? 'ring-1 ring-teal/70' : ''} ${d.future || !d.hasTasks ? 'border border-dashed border-white/15' : ''}`}>
                        <span className="bar-grow bar-fill absolute inset-x-0 bottom-0 rounded-full bg-gradient-to-t from-mint to-blue"
                          style={{ height: `${fill}%`, ['--i' as string]: i }} />
                      </div>
                      <span className={`text-[11px] ${d.isToday ? 'font-semibold text-ink' : 'text-ink/55'}`}>{d.label}</span>
                    </div>
                  )
                })}
              </div>
              <p className="mt-3 text-xs text-ink/60">
                {cur === null && off !== 0
                  ? 'Nothing was scheduled this week.'
                  : (delta !== null || cur !== null) && (
                    <SlideText dir={nav.dir} text={off === 0
                      ? (delta !== null ? `${delta > 0 ? '+' : ''}${delta}% vs last week` : `${Math.round(cur!)}% average this week`)
                      : `${Math.round(cur ?? 0)}% average${delta !== null ? ` · ${delta > 0 ? '+' : ''}${delta}% vs the week before` : ''}`} />
                  )}
              </p>
              <p className="mt-3 flex gap-2.5 border-t border-white/[0.07] pt-3 text-sm leading-relaxed text-ink/75">
                <Icon name="bulb" className="mt-0.5 size-4 shrink-0 text-lifestyle" />{insightText}
              </p>
            </div>
          </section>

          {notes.length > 0 && (
            <section aria-labelledby="home-notes" className="note-in">
              <div className="section-head">
                <h2 id="home-notes" className="section-title">Quick notes</h2>
                <span className="text-xs text-ink/60">{notes.length} saved</span>
              </div>
              <div className="surface rounded-2xl p-2">
                <ul>
                  {notes.slice(0, allNotes ? 30 : 3).map(n => (
                    <li key={n.id} className="note-in flex items-start gap-2 rounded-xl pl-3 hover:bg-white/[0.04]">
                      <span className="min-w-0 flex-1 py-2.5">
                        <span className="line-clamp-3 break-words text-sm text-ink/90">{n.text}</span>
                        <span className="text-[11px] text-ink/50">{ago(n.at)}</span>
                      </span>
                      <button onClick={() => saveNotes(notes.filter(x => x.id !== n.id))} aria-label="Delete note"
                        className="grid size-11 shrink-0 place-items-center rounded-xl text-ink/50 transition-colors hover:bg-red-400/15 hover:text-red-400">
                        <Icon name="close" className="size-[18px]" />
                      </button>
                    </li>
                  ))}
                </ul>
                {notes.length > 3 && (
                  <button onClick={() => setAllNotes(v => !v)} className="rounded-lg px-3 py-2 text-xs text-ink/65 hover:text-teal">
                    {allNotes ? 'Show fewer' : `Show ${Math.min(notes.length, 30) - 3} more`}
                  </button>
                )}
              </div>
            </section>
          )}
        </div>
      </div>

          {selecting && (
        <div className="sel-actions glass fixed inset-x-3 z-40 flex gap-2 rounded-2xl p-2 lg:left-auto lg:right-8 lg:w-96">
          {selected!.size === 1 && (
            <button onClick={editSelected} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-white/[0.08] py-2.5 text-sm font-medium transition-colors hover:bg-white/[0.12]">
              <Icon name="edit" className="size-4" />Edit
            </button>
          )}
          <button onClick={deleteSelected} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-red-500/15 py-2.5 text-sm font-medium text-red-300 transition-colors hover:bg-red-500/25">
            <Icon name="trash" className="size-4" />Delete{selected!.size > 1 ? ` ${selected!.size}` : ''}
          </button>
        </div>
      )}
      {editing && <HabitModal initial={editing} onSubmit={f => onUpdate(editing.id, f)} onClose={() => setEditing(null)} />}
      {modal === 'custom' && (
        <HeroSettingsModal tab={customTab} onTab={setCustomTab} now={now} clock={clockPrefs} ring={ring} pct={Math.round(pct)} done={doneCount} total={tasks.length}
          onClock={setClock} onRing={setRing} onResetClock={resetClock} onResetRing={resetRing} onClose={() => setModal(null)} />
      )}
      {modal === 'wall' && (
        <WallpaperModal current={scene.live ? 'live' : scene.bg === 'custom' && wall ? 'custom' : scene.bg === 'evolve' ? 'evolve' : 'default'}
          theme={scene.theme} dim={scene.dim} blur={scene.blur} shade={scene.shade} custom={wall?.kind ?? null}
          onScene={onSetScene} onFile={onSetWallFile} onClear={onClearWall} onClose={() => setModal(null)} />
      )}
    </div>
  )
}
