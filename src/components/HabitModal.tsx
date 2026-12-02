import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { ALL_DAYS, CATS, type CatId, type HabitFields, type Priority, type Task, type WeekDay } from '../lib/core'
import { Icon } from './Icons'
import Modal from './Modal'
import TimePicker from './TimePicker'
import DatePicker from './DatePicker'
import { startOfDay } from '../lib/core'

const field = 'w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm placeholder:text-muted/60 focus:border-teal/50'

const DAY_CHIPS: { d: WeekDay; label: string }[] = [
  { d: 1, label: 'M' }, { d: 2, label: 'T' }, { d: 3, label: 'W' }, { d: 4, label: 'T' },
  { d: 5, label: 'F' }, { d: 6, label: 'S' }, { d: 0, label: 'S' },
]

interface Props {
  initial?: Task
  oneOff?: boolean
  onSubmit: (fields: HabitFields) => void
  onClose: () => void
}

const pad2 = (n: number) => String(n).padStart(2, '0')
const isoOf = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}` }
const isoToTime = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).getTime() }

type Kind = 'habit' | 'task'
/** A one-time task is stored as an item that expires at the end of the day it was made. */
const isOneDay = (t: Task) => t.deletedAt !== null && t.deletedAt - t.createdAt <= 86400000
const KINDS: { id: Kind; label: string; hint: string; placeholder: string }[] = [
  { id: 'habit', label: 'Habit', hint: 'Repeats on the days you choose, builds streaks.', placeholder: 'e.g. Morning workout' },
  { id: 'task', label: 'Task', hint: 'One time, just for today. It will not repeat.', placeholder: 'e.g. Call the bank' },
]

/** Habit / Task switch. A glass pill glides between the two and squashes a little as it lands (no snapping). */
function KindSwitch({ value, onChange }: { value: Kind; onChange: (k: Kind) => void }) {
  const pill = useRef<HTMLSpanElement>(null)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    pill.current?.animate([{ scale: '1 1' }, { scale: '1.14 0.9', offset: 0.45 }, { scale: '0.98 1.03', offset: 0.75 }, { scale: '1 1' }],
      { duration: 420, easing: 'ease-out' })
  }, [value])
  const idx = KINDS.findIndex(k => k.id === value)
  const key = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); onChange(KINDS[(idx + 1) % 2].id) }
  }
  return (
    <div role="radiogroup" aria-label="Add as" onKeyDown={key} className="kind-switch relative grid grid-cols-2 rounded-full p-1">
      <span ref={pill} aria-hidden="true" className="kind-pill" style={{ transform: `translate3d(${idx * 100}%, 0, 0)` }} />
      {KINDS.map(k => (
        <button key={k.id} type="button" role="radio" aria-checked={value === k.id} tabIndex={value === k.id ? 0 : -1}
          onClick={() => onChange(k.id)}
          className={`relative z-10 rounded-full px-4 py-1.5 text-sm font-medium transition-colors duration-300 ${value === k.id ? 'text-ink' : 'text-ink/55 hover:text-ink/80'}`}>
          {k.label}
        </button>
      ))}
    </div>
  )
}

export default function HabitModal({ initial, oneOff, onSubmit, onClose }: Props) {
  // New items can switch between habit and task; editing keeps what it is.
  const [kind, setKind] = useState<Kind>(initial ? (isOneDay(initial) ? 'task' : 'habit') : oneOff ? 'task' : 'habit')
  const isTask = kind === 'task'
  const noun = kind
  const meta = KINDS.find(k => k.id === kind)!
  const [time, setTime] = useState(initial?.time ?? '')
  const [text, setText] = useState(initial?.text ?? '')
  const [catId, setCatId] = useState<CatId>(initial?.catId ?? 'health')
  const [duration, setDuration] = useState(initial?.duration ? String(initial.duration) : '')
  const [days, setDays] = useState<WeekDay[]>(initial?.days ?? ALL_DAYS)
  const [priority, setPriority] = useState<Priority>(initial?.priority ?? 'medium')
  // Start day: new items pick any day from today on; an existing one can only move while it has not started yet.
  const todayStart = startOfDay(new Date())
  const canPickDate = !initial || initial.createdAt > todayStart
  const [startIso, setStartIso] = useState(() => isoOf(initial ? Math.max(initial.createdAt, todayStart) : todayStart))

  const toggleDay = (d: WeekDay) =>
    setDays(cur => (cur.includes(d) ? cur.filter(x => x !== d) : [...cur, d].sort() as WeekDay[]))

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const trimmed = text.trim()
    if (!trimmed) return
    const mins = parseInt(duration, 10)
    onSubmit({
      text: trimmed.slice(0, 80),
      catId,
      priority,
      time: time || undefined,
      oneOff: (!initial && isTask) || undefined,
      startsOn: canPickDate && startIso ? isoToTime(startIso) : undefined,
      duration: Number.isFinite(mins) && mins > 0 ? mins : undefined,
      days: days.length === 7 ? undefined : days,
    })
    onClose()
  }

  return (
    <Modal label={initial ? `Edit ${noun}` : `Add ${noun}`} onClose={onClose}>
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">
          {initial ? 'Edit ' : 'New '}
          <span className="kind-word inline-grid">
            {KINDS.map(k => <span key={k.id} data-on={k.id === kind || undefined} aria-hidden={k.id !== kind}>{k.id}</span>)}
          </span>
        </h2>
        {!initial && <KindSwitch value={kind} onChange={setKind} />}
      </div>
      <p className="kind-hint mb-5 inline-grid text-xs text-muted">
        {KINDS.map(k => <span key={k.id} data-on={k.id === kind || undefined} aria-hidden={k.id !== kind}>{k.hint}</span>)}
      </p>
      <form onSubmit={submit} className="space-y-4">
        <input
          autoFocus
          value={text}
          onChange={e => setText(e.target.value)}
          maxLength={80}
          placeholder={meta.placeholder}
          aria-label={`${noun[0].toUpperCase()}${noun.slice(1)} name`}
          className={field}
        />

        <div>
          <span className="mb-1.5 block text-xs text-muted">Category</span>
          <div className="grid grid-cols-5 gap-1.5">
            {CATS.map(c => (
              <button
                type="button"
                key={c.id}
                onClick={() => setCatId(c.id)}
                aria-pressed={catId === c.id}
                className={`flex flex-col items-center gap-1.5 rounded-lg border py-2.5 transition-colors ${
                  catId === c.id
                    ? 'border-teal/50 bg-teal/[0.08] text-ink'
                    : 'border-white/10 text-muted hover:border-white/25 hover:text-ink'
                }`}
              >
                <Icon name={c.icon} className="size-4" style={{ color: c.color }} />
                <span className="text-[9.5px] leading-none">{c.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="habit-duration" className="mb-1.5 block text-xs text-muted">
              Duration (mins, optional)
            </label>
            <input
              id="habit-duration"
              type="number"
              min="0"
              max="600"
              value={duration}
              onChange={e => setDuration(e.target.value)}
              placeholder="30"
              className={field}
            />
          </div>
          <div>
            <label htmlFor="habit-priority" className="mb-1.5 block text-xs text-muted">
              Priority
            </label>
            <select
              id="habit-priority"
              value={priority}
              onChange={e => setPriority(e.target.value as Priority)}
              className={field}
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </div>
        </div>

        <div className={`grid gap-3 ${canPickDate ? 'grid-cols-2' : ''}`}>
          <div className="min-w-0">
            <label htmlFor="habit-time" className="mb-1.5 block text-xs text-muted">Time (optional)</label>
            <TimePicker id="habit-time" label="Time" optional placeholder="Anytime" value={time} onChange={setTime} />
          </div>
          {canPickDate && (
            <div className="min-w-0">
              <label htmlFor="habit-start" className="mb-1.5 block text-xs text-muted">
                <span className="kind-word inline-grid">
                  <span data-on={!isTask || undefined} aria-hidden={isTask}>Start tracking on</span>
                  <span data-on={isTask || undefined} aria-hidden={!isTask}>Do it on</span>
                </span>
              </label>
              <DatePicker variant="field" id="habit-start" label={isTask ? 'Task date' : 'Start date'} value={startIso}
                onChange={d => setStartIso(d || isoOf(todayStart))} min={isoOf(todayStart)}
                max={isoOf(new Date().setFullYear(new Date().getFullYear() + 2))} clearable={false} />
            </div>
          )}
        </div>
        {canPickDate && startIso !== isoOf(todayStart) && (
          <p className="-mt-2 text-xs text-teal/90">
            {isTask ? 'Shows up on ' : 'Tracking starts '}{new Date(isoToTime(startIso)).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })}.{!isTask && ' It will not count against you before then.'}
          </p>
        )}

        <div className="kind-collapse" data-open={!isTask || undefined} inert={isTask}>
        <div className="min-h-0">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-xs text-muted">Repeat</span>
            <button
              type="button"
              onClick={() => setDays(ALL_DAYS)}
              className={`text-[11px] hover:text-teal ${days.length === 7 ? 'text-teal' : 'text-muted/70'}`}
            >
              Daily
            </button>
          </div>
          <div className="flex gap-1.5">
            {DAY_CHIPS.map(({ d, label }) => {
              const on = days.includes(d)
              return (
                <button
                  type="button"
                  key={d}
                  onClick={() => toggleDay(d)}
                  aria-pressed={on}
                  className={`day-chip grid h-10 min-w-0 flex-1 place-items-center rounded-lg border text-xs transition-colors ${
                    on ? 'border-teal/50 bg-teal/10 text-teal' : 'border-white/10 text-muted hover:border-white/25'
                  }`}
                >
                  {label}
                </button>
              )
            })}
          </div>
        </div>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm text-muted hover:text-ink">
            Cancel
          </button>
          <button
            type="submit"
            className="rounded-lg bg-teal px-5 py-2 text-sm font-medium text-bg transition-colors hover:bg-teal/85"
          >
            {initial ? 'Save changes' : isTask ? 'Add task' : 'Add habit'}
          </button>
        </div>
      </form>
    </Modal>
  )
}