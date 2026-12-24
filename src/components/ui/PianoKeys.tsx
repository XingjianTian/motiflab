import { useEffect, useMemo, useRef } from 'react'
import { useMessages } from '../../i18n'
import { noteName } from '../../types'

const BLACK = new Set([1, 3, 6, 8, 10])

/**
 * Flat 2D keyboard: used on phones (practice), in theory and in the device
 * monitor. Scrolls horizontally when wider than its box and keeps targets in view.
 */
export function PianoKeys({ low, high, active = [], target = [], marked = [], onNote, labels = 'c', keyWidth = 34, height = 120, velocities, className = '' }: {
  low: number
  high: number
  active?: number[]
  target?: number[]
  /** notes to outline (e.g. chord tones in theory) */
  marked?: number[]
  onNote?: (note: number) => void
  /** which keys show a name: every C, every white key, or none */
  labels?: 'c' | 'white' | 'none'
  keyWidth?: number
  height?: number
  /** velocity (1–127) per active note, drawn as a bar */
  velocities?: Record<number, number>
  className?: string
}) {
  const m = useMessages()
  const scroller = useRef<HTMLDivElement>(null)
  const keys = useMemo(() => {
    const list: { midi: number; black: boolean; x: number }[] = []
    let white = 0
    for (let midi = low; midi <= high; midi += 1) {
      const black = BLACK.has(midi % 12)
      list.push({ midi, black, x: black ? white * keyWidth - keyWidth * 0.3 : white * keyWidth })
      if (!black) white += 1
    }
    return { list, width: white * keyWidth }
  }, [low, high, keyWidth])
  const activeSet = new Set(active)
  const targetSet = new Set(target)
  const markedSet = new Set(marked)

  // keep the first target (or held note) visible on narrow screens
  const focus = target[0] ?? active[0]
  useEffect(() => {
    const box = scroller.current
    const key = keys.list.find((item) => item.midi === focus)
    if (!box || !key || keys.width <= box.clientWidth) return
    if (key.x < box.scrollLeft + 20 || key.x > box.scrollLeft + box.clientWidth - 40) {
      box.scrollTo({ left: Math.max(0, key.x - box.clientWidth / 2), behavior: 'smooth' })
    }
  }, [focus, keys])

  return (
    <div className={`piano-keys ${className}`} ref={scroller} role="group" aria-label={m.stage.keyboard(noteName(low), noteName(high))}>
      <div className="piano-keys-inner" style={{ width: keys.width, height }}>
        {keys.list.map(({ midi, black, x }) => {
          const state = `${activeSet.has(midi) ? 'active' : ''} ${targetSet.has(midi) ? 'target' : ''} ${markedSet.has(midi) ? 'marked' : ''}`
          const name = noteName(midi)
          const showLabel = !black && (labels === 'white' || (labels === 'c' && midi % 12 === 0))
          return (
            <button
              key={midi}
              type="button"
              className={`piano-key ${black ? 'black' : 'white'} ${state}`}
              style={{ left: x, width: black ? keyWidth * 0.6 : keyWidth, height: black ? height * 0.62 : height }}
              aria-label={m.stage.keyState(name, targetSet.has(midi), activeSet.has(midi))}
              aria-pressed={activeSet.has(midi)}
              tabIndex={onNote ? 0 : -1}
              onPointerDown={onNote ? (event) => { event.preventDefault(); onNote(midi) } : undefined}
              onKeyDown={onNote ? (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onNote(midi) } } : undefined}
            >
              {velocities?.[midi] !== undefined && <i className="velocity-bar" style={{ height: `${(velocities[midi] / 127) * 100}%` }} />}
              {showLabel && <span>{name}</span>}
            </button>
          )
        })}
      </div>
    </div>
  )
}
