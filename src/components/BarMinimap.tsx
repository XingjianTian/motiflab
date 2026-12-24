import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useMessages } from '../i18n'

type Props = {
  totalBars: number
  /** 0-based */
  currentBar: number
  /** Notes starting in each bar (drawn as a small density bar) */
  density: number[]
  /** Sung passages as [firstBar, lastBar] */
  vocalRuns: [number, number][]
  /** Looped bars [first, last] */
  loopBars: [number, number] | null
  onJump: (bar: number) => void
  onLoopBars: (first: number, last: number) => void
}

/**
 * Whole-piece overview under the ribbon: one column per bar, sung passages
 * shaded, the loop and the current bar marked. Click to jump, drag to loop.
 */
export function BarMinimap({ totalBars, currentBar, density, vocalRuns, loopBars, onJump, onLoopBars }: Props) {
  const m = useMessages()
  const trackRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ from: number; to: number; pointer: number } | null>(null)
  const [preview, setPreview] = useState<[number, number] | null>(null)
  const peak = Math.max(1, ...density)
  const percent = (bar: number) => `${(bar / Math.max(1, totalBars)) * 100}%`

  const barAt = (clientX: number) => {
    const rect = trackRef.current!.getBoundingClientRect()
    return Math.max(0, Math.min(totalBars - 1, Math.floor(((clientX - rect.left) / rect.width) * totalBars)))
  }
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !totalBars) return
    const bar = barAt(event.clientX)
    drag.current = { from: bar, to: bar, pointer: event.pointerId }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current
    if (!current || current.pointer !== event.pointerId) return
    const bar = barAt(event.clientX)
    if (bar === current.to) return
    current.to = bar
    setPreview(current.from <= bar ? [current.from, bar] : [bar, current.from])
  }
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current
    drag.current = null
    setPreview(null)
    if (!current || current.pointer !== event.pointerId) return
    if (current.from === current.to) onJump(current.from)
    else onLoopBars(Math.min(current.from, current.to), Math.max(current.from, current.to))
  }
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : event.key === 'PageDown' ? 8 : event.key === 'PageUp' ? -8 : 0
    if (event.key === 'Home') onJump(0)
    else if (event.key === 'End') onJump(totalBars - 1)
    else if (step) onJump(Math.max(0, Math.min(totalBars - 1, currentBar + step)))
    else return
    event.preventDefault()
  }
  const shownLoop = preview ?? loopBars

  return (
    <div
      className="bar-minimap"
      ref={trackRef}
      role="slider"
      tabIndex={0}
      aria-label={m.minimap.label}
      aria-valuemin={1}
      aria-valuemax={Math.max(1, totalBars)}
      aria-valuenow={currentBar + 1}
      aria-valuetext={m.minimap.value(currentBar + 1, totalBars)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => { drag.current = null; setPreview(null) }}
      onKeyDown={onKeyDown}
      title={m.minimap.title}
    >
      {vocalRuns.map(([first, last]) => (
        <span key={first} className="minimap-vocal" style={{ left: percent(first), width: percent(last - first + 1) }} />
      ))}
      <span className="minimap-density" aria-hidden="true">
        {density.map((count, bar) => <i key={bar} style={{ height: `${count ? 25 + (count / peak) * 75 : 0}%` }} />)}
      </span>
      {shownLoop && <span className={`minimap-loop ${preview ? 'preview' : ''}`} style={{ left: percent(shownLoop[0]), width: percent(shownLoop[1] - shownLoop[0] + 1) }} />}
      <span className="minimap-current" style={{ left: percent(currentBar), width: `max(2px, ${percent(1)})` }} />
    </div>
  )
}

/** "Bar [12] / 65" with a field to type a bar number. */
export function BarCounter({ currentBar, totalBars, onJump }: { currentBar: number; totalBars: number; onJump: (bar: number) => void }) {
  const m = useMessages()
  // a typed number belongs to the bar it was typed at; moving on discards it
  const [typed, setTyped] = useState<{ bar: number; text: string } | null>(null)
  const draft = typed && typed.bar === currentBar ? typed.text : null
  const setDraft = (text: string | null) => setTyped(text === null ? null : { bar: currentBar, text })
  const commit = () => {
    const value = Number(draft)
    if (draft !== null && draft !== '' && Number.isFinite(value) && value >= 1) onJump(Math.min(totalBars, Math.round(value)) - 1)
    setDraft(null)
  }
  return (
    <label className="bar-counter" title={m.minimap.counterTitle}>
      {m.minimap.counterBefore}
      <input
        inputMode="numeric"
        aria-label={m.minimap.counterLabel(totalBars)}
        value={draft ?? String(currentBar + 1)}
        onChange={(event) => setDraft(event.target.value.replace(/\D/g, ''))}
        onFocus={(event) => event.target.select()}
        onBlur={commit}
        onKeyDown={(event) => { if (event.key === 'Enter') { commit(); (event.target as HTMLInputElement).blur() } if (event.key === 'Escape') setDraft(null) }}
        style={{ width: `${Math.max(2, String(totalBars).length) + 1.2}ch` }}
      />
      {m.minimap.counterAfter(totalBars)}
    </label>
  )
}
