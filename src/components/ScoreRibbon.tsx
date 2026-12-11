import { memo, useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { LoopRange } from '../lib/loop'
import type { PracticeStep, ScoreNote } from '../types'
import {
  keySignatureOf, keySignatureSteps, noteValue, spell, staffFor, STAFF_BOTTOM,
  type KeySignature, type Staff,
} from '../lib/notation'

type Props = {
  steps: PracticeStep[]
  currentIndex: number
  onSelect?: (index: number) => void
  compact?: boolean
  keyLabel?: string
  /** Key name such as "G 大调"; used when the jianpu label does not name a key */
  keyName?: string
  meter?: number
  /** Timed score: gives each step's notes their hand, written length and melody flag */
  score?: ScoreNote[]
  /** A-B loop to highlight (step indices) */
  loop?: LoopRange | null
  /** Step marked as loop start with the L key, waiting for the end */
  loopAnchor?: number | null
  /** Dragging across steps with the mouse selects a loop */
  onLoopSelect?: (loop: LoopRange) => void
  /** Accessible name of the ribbon */
  label?: string
}

/** One note of a step as it is written on the grand staff. */
type StaffNote = { midi: number; staff: Staff; duration: number; melody: boolean }

/** Staff geometry for a line spacing of `s` pixels. */
function geometry(s: number) {
  const top = 3.5 * s
  const trebleBottom = top + 4 * s
  const bassTop = trebleBottom + 3 * s
  const bassBottom = bassTop + 4 * s
  return {
    s, top, trebleBottom, bassTop, bassBottom,
    height: bassBottom + 2.5 * s,
    /** Head half-width */
    rx: 0.62 * s,
    y: (step: number, staff: Staff) => (staff === 'treble' ? trebleBottom : bassBottom) - (step - STAFF_BOTTOM[staff]) * s / 2,
  }
}
type Geometry = ReturnType<typeof geometry>

const beatKey = (beat: number) => Math.round(beat * 1000)

function StaffLines({ g }: { g: Geometry }) {
  return (
    <g className="staff-lines">
      {[0, 1, 2, 3, 4].flatMap((line) => [
        <line key={`t${line}`} x1="0" x2="100%" y1={g.top + line * g.s} y2={g.top + line * g.s} />,
        <line key={`b${line}`} x1="0" x2="100%" y1={g.bassTop + line * g.s} y2={g.bassTop + line * g.s} />,
      ])}
    </g>
  )
}

/** Notes of one voice on one staff: heads, ledger lines, accidentals, stem, flags, dots. */
function Voice({ notes, staff, stemUp, shift, signature, g, className }: {
  notes: StaffNote[]; staff: Staff; stemUp: boolean; shift: number; signature: KeySignature; g: Geometry; className: string
}) {
  const { s, rx } = g
  const spelled = notes.map((note) => ({ ...note, ...spell(note.midi, signature) })).sort((a, b) => a.step - b.step)
  const { value, dots } = noteValue(Math.min(...notes.map((note) => note.duration)))
  // a second in a chord puts one head on the other side of the stem
  const offsets = new Map<number, number>()
  const ordered = stemUp ? spelled : [...spelled].reverse()
  let previous: { step: number; moved: boolean } | null = null
  for (const note of ordered) {
    const moved: boolean = previous !== null && Math.abs(note.step - previous.step) === 1 && !previous.moved
    offsets.set(note.step, moved ? (stemUp ? 2 * rx : -2 * rx) : 0)
    previous = { step: note.step, moved }
  }
  const headX = (step: number) => shift + (offsets.get(step) ?? 0)
  const xs = spelled.map((note) => headX(note.step))
  const left = Math.min(...xs) - rx
  const right = Math.max(...xs) + rx

  const bottomLine = STAFF_BOTTOM[staff]
  const topLine = bottomLine + 8
  const low = spelled[0].step
  const high = spelled[spelled.length - 1].step
  const ledgers: number[] = []
  for (let step = topLine + 2; step <= high; step += 2) ledgers.push(step)
  for (let step = bottomLine - 2; step >= low; step -= 2) ledgers.push(step)

  // accidentals stack leftwards when they would collide
  const columns: { step: number; column: number }[] = []
  const accidentals = [...spelled].reverse().filter((note) => note.accidental).map((note) => {
    let column = 0
    while (columns.some((placed) => placed.column === column && Math.abs(placed.step - note.step) < 6)) column += 1
    columns.push({ step: note.step, column })
    return { note, x: left - 0.55 * s - column * 0.95 * s }
  })

  const hollow = value === 'w' || value === 'h'
  const stemX = shift + (stemUp ? rx * 0.92 : -rx * 0.92)
  const stemFrom = g.y(stemUp ? low : high, staff)
  const stemTo = stemUp ? g.y(high, staff) - 3.4 * s : g.y(low, staff) + 3.4 * s
  const flags = value === '8' ? 1 : value === '16' ? 2 : value === '32' ? 3 : 0

  return (
    <g className={className}>
      {ledgers.map((step) => (
        <line key={`l${step}`} className="ledger" x1={left - 0.35 * s} x2={right + 0.35 * s} y1={g.y(step, staff)} y2={g.y(step, staff)} />
      ))}
      {spelled.map((note) => {
        const x = headX(note.step)
        const y = g.y(note.step, staff)
        const tone = note.melody ? 'melody' : 'accompaniment'
        return value === 'w'
          ? <ellipse key={note.midi} className={`head hollow ${tone}`} cx={x} cy={y} rx={rx * 1.08} ry={s * 0.42} strokeWidth={s * 0.3} />
          : <ellipse key={note.midi} className={`head ${hollow ? 'hollow' : ''} ${tone}`} cx={x} cy={y} rx={rx} ry={s * 0.43} transform={`rotate(-20 ${x} ${y})`} strokeWidth={hollow ? s * 0.22 : 0} />
      })}
      {accidentals.map(({ note, x }) => (
        <text key={`a${note.midi}`} className="accidental" x={x} y={g.y(note.step, staff)} fontSize={s * 2.1}>{note.accidental}</text>
      ))}
      {value !== 'w' && <line className="stem" x1={stemX} x2={stemX} y1={stemFrom} y2={stemTo} strokeWidth={Math.max(0.9, s * 0.17)} />}
      {Array.from({ length: flags }, (_, flag) => {
        const y0 = stemTo + (stemUp ? 1 : -1) * flag * 0.8 * s
        const dir = stemUp ? 1 : -1
        return <path key={`f${flag}`} className="flag" d={`M${stemX} ${y0} C${stemX + 0.15 * s} ${y0 + dir * 0.9 * s} ${stemX + 1.15 * s} ${y0 + dir * 1.15 * s} ${stemX + 0.85 * s} ${y0 + dir * 2.4 * s}`} strokeWidth={s * 0.24} />
      })}
      {dots > 0 && spelled.map((note) => {
        const onLine = (note.step - bottomLine) % 2 === 0
        return <circle key={`d${note.midi}`} className="dot" cx={right + 0.5 * s} cy={g.y(note.step, staff) - (onLine ? s / 2 : 0)} r={s * 0.19} />
      })}
    </g>
  )
}

/** Notes of one staff: the sung melody gets its own stem-up voice above the accompaniment. */
function StaffNotes({ notes, staff, signature, g }: { notes: StaffNote[]; staff: Staff; signature: KeySignature; g: Geometry }) {
  if (!notes.length) return null
  const melody = notes.filter((note) => note.melody)
  const rest = notes.filter((note) => !note.melody)
  if (melody.length && rest.length) {
    const melodyLow = Math.min(...melody.map((note) => spell(note.midi, signature).step))
    const restHigh = Math.max(...rest.map((note) => spell(note.midi, signature).step))
    // voices a second apart or crossing would overprint; the upper voice steps right
    const shift = melodyLow - restHigh <= 1 ? 2.1 * g.rx : 0
    return <>
      <Voice notes={rest} staff={staff} stemUp={false} shift={0} signature={signature} g={g} className="voice" />
      <Voice notes={melody} staff={staff} stemUp shift={shift} signature={signature} g={g} className="voice" />
    </>
  }
  const middle = STAFF_BOTTOM[staff] + 4
  const average = notes.reduce((sum, note) => sum + spell(note.midi, signature).step, 0) / notes.length
  return <Voice notes={notes} staff={staff} stemUp={average < middle} shift={0} signature={signature} g={g} className="voice" />
}

type StepProps = {
  step: PracticeStep
  index: number
  notes: StaffNote[]
  current: boolean
  passed: boolean
  accompaniment: boolean
  barline: boolean
  looped: boolean
  anchor: boolean
  signature: KeySignature
  g: Geometry
  onSelect: (index: number) => void
}

const RibbonStep = memo(function RibbonStep({ step, index, notes, current, passed, accompaniment, barline, looped, anchor, signature, g, onSelect }: StepProps) {
  return (
    <button
      type="button"
      data-index={index}
      className={`score-step ${current ? 'current' : ''} ${passed ? 'passed' : ''} ${step.chord ? 'chord-change' : ''} ${accompaniment ? 'accompaniment' : ''} ${looped ? 'looped' : ''} ${anchor ? 'loop-anchor' : ''}`}
      onClick={() => onSelect(index)}
      aria-label={`第 ${index + 1} 个练习位置，${step.label}`}
      aria-current={current ? 'step' : undefined}
    >
      <span className="bar-number">{String(index + 1).padStart(2, '0')}</span>
      {step.chord && <span className="step-chord">{step.chord}</span>}
      <svg className="step-staff" width="100%" height={g.height} aria-hidden="true">
        <StaffLines g={g} />
        {barline && <line className="barline" x1="0.5" x2="0.5" y1={g.top} y2={g.bassBottom} />}
        <svg x="50%" overflow="visible">
          <StaffNotes notes={notes.filter((note) => note.staff === 'treble')} staff="treble" signature={signature} g={g} />
          <StaffNotes notes={notes.filter((note) => note.staff === 'bass')} staff="bass" signature={signature} g={g} />
        </svg>
      </svg>
      <strong>{step.numeral}</strong>
      <small>{step.label}</small>
    </button>
  )
})

/** Clefs, key signature and time signature at the left edge of the ribbon. */
function StaffHeader({ signature, meter, g }: { signature: KeySignature; meter: number; g: Geometry }) {
  const { s } = g
  const keyStart = 4.6 * s
  const keyWidth = signature.count * 0.95 * s
  const timeX = keyStart + keyWidth + 1.2 * s
  const width = timeX + 1.4 * s
  const glyph = signature.type === 'flat' ? '♭' : '♯'
  return (
    <svg className="staff-header" width={width} height={g.height} aria-hidden="true">
      <StaffLines g={g} />
      <line className="barline" x1="1" x2="1" y1={g.top} y2={g.bassBottom} />
      <text className="clef" x={0.9 * s} y={g.y(32, 'treble')} fontSize={s * 9.6}>𝄞</text>
      <text className="clef" x={0.9 * s} y={g.y(24, 'bass')} fontSize={s * 6.4}>𝄢</text>
      {(['treble', 'bass'] as const).map((staff) => (
        <g key={staff}>
          {keySignatureSteps(signature, staff).map((step, index) => (
            <text key={index} className="accidental key" x={keyStart + index * 0.95 * s} y={g.y(step, staff)} fontSize={s * 2.1}>{glyph}</text>
          ))}
          {[meter, 4].map((digit, row) => (
            <text key={row} className="time" x={timeX} y={(staff === 'treble' ? g.top : g.bassTop) + (row ? 3 : 1) * s} fontSize={s * 2.3}>{digit}</text>
          ))}
        </g>
      ))}
    </svg>
  )
}

export function ScoreRibbon({ steps, currentIndex, onSelect, compact = false, keyLabel = '1 = C', keyName, meter = 4, score, loop, loopAnchor, onLoopSelect, label = '练习曲谱' }: Props) {
  const stepsRef = useRef<HTMLDivElement>(null)
  // mouse drag across steps: a preview range while dragging, a loop on release
  const drag = useRef<{ from: number; to: number; moved: boolean } | null>(null)
  const suppressClick = useRef(false)
  const [dragRange, setDragRange] = useState<LoopRange | null>(null)
  const stepAt = (x: number, y: number) => {
    const element = document.elementFromPoint(x, y)?.closest<HTMLElement>('.score-step')
    const index = Number(element?.dataset.index)
    return element && stepsRef.current?.contains(element) && Number.isFinite(index) ? index : null
  }
  const onPointerDown = (event: ReactPointerEvent) => {
    if (!onLoopSelect || event.pointerType !== 'mouse' || event.button !== 0) return
    const index = stepAt(event.clientX, event.clientY)
    if (index !== null) drag.current = { from: index, to: index, moved: false }
  }
  const onPointerMove = (event: ReactPointerEvent) => {
    const current = drag.current
    if (!current) return
    const index = stepAt(event.clientX, event.clientY)
    if (index === null || index === current.to) return
    current.to = index
    current.moved = true
    setDragRange(current.from <= index ? { start: current.from, end: index } : { start: index, end: current.from })
  }
  const endDrag = () => {
    const current = drag.current
    drag.current = null
    setDragRange(null)
    if (!current?.moved || !onLoopSelect) return
    suppressClick.current = true
    window.setTimeout(() => { suppressClick.current = false }, 0)
    onLoopSelect(current.from <= current.to ? { start: current.from, end: current.to } : { start: current.to, end: current.from })
  }
  const shownLoop = dragRange ?? loop ?? null
  const g = useMemo(() => geometry(compact ? 4.5 : 6), [compact])
  const signature = useMemo(() => keySignatureOf(keyLabel, keyName), [keyLabel, keyName])
  // transcribed piano scores mark melody steps; the rest is accompaniment and is drawn lighter
  const hasMelody = steps.some((step) => step.melody)

  const staffNotes = useMemo(() => {
    const byBeat = new Map<number, ScoreNote[]>()
    score?.forEach((note) => {
      const key = beatKey(note.beat)
      byBeat.set(key, [...(byBeat.get(key) ?? []), note])
    })
    return steps.map((step) => {
      const written = step.beat === undefined ? [] : byBeat.get(beatKey(step.beat)) ?? []
      return Array.from(new Set(step.notes)).map((midi): StaffNote => {
        const match = written.find((note) => note.midi === midi)
        return match
          ? { midi, staff: staffFor(midi, match.hand), duration: match.duration, melody: match.melody === true }
          : { midi, staff: staffFor(midi), duration: Math.max(0.25, step.duration ?? 1), melody: !hasMelody }
      })
    })
  }, [steps, score, hasMelody])

  // a bar line where a step starts a measure
  const barlines = useMemo(() => steps.map((step, index) => index > 0 && step.beat !== undefined
    && Math.abs(step.beat / meter - Math.round(step.beat / meter)) < 1e-3), [steps, meter])

  // a stable click handler keeps unchanged steps from re-rendering while playback moves
  const selectRef = useRef(onSelect)
  useEffect(() => { selectRef.current = onSelect })
  const select = useCallback((index: number) => {
    if (!suppressClick.current) selectRef.current?.(index)
  }, [])

  // Follow the current position continuously: every step change glides the
  // ribbon a little so the current note stays about a third from the left,
  // instead of jumping a whole page once the note leaves the view.
  const glide = useRef(0)
  useEffect(() => {
    const container = stepsRef.current
    const current = container?.children[currentIndex] as HTMLElement | undefined
    if (!container || !current) return
    const max = container.scrollWidth - container.clientWidth
    const target = Math.max(0, Math.min(max, current.offsetLeft - container.offsetLeft - container.clientWidth / 3 + current.offsetWidth / 2))
    const start = container.scrollLeft
    const distance = target - start
    window.cancelAnimationFrame(glide.current)
    if (Math.abs(distance) < 1) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { container.scrollLeft = target; return }
    // one step moves gently; a long jump (clicking the minimap) still glides, just a bit longer
    const duration = Math.min(700, 260 + Math.abs(distance) * 0.25)
    const began = performance.now()
    const tick = (now: number) => {
      const t = Math.min(1, (now - began) / duration)
      const eased = 1 - (1 - t) ** 3
      container.scrollLeft = start + distance * eased
      if (t < 1) glide.current = window.requestAnimationFrame(tick)
    }
    glide.current = window.requestAnimationFrame(tick)
  }, [currentIndex])
  useEffect(() => () => window.cancelAnimationFrame(glide.current), [])

  return (
    <div className={`score-ribbon ${compact ? 'compact' : ''} ${dragRange ? 'is-dragging' : ''}`} aria-label={label}>
      <div className="score-key">
        <StaffHeader signature={signature} meter={meter} g={g} />
        <span>{keyLabel}</span>
      </div>
      <div className="score-steps" ref={stepsRef} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerLeave={() => { if (drag.current && !drag.current.moved) drag.current = null }}>
        {steps.map((step, index) => (
          <RibbonStep
            key={step.id}
            step={step}
            index={index}
            notes={staffNotes[index]}
            current={index === currentIndex}
            passed={index < currentIndex}
            accompaniment={hasMelody && !step.melody}
            barline={barlines[index]}
            looped={Boolean(shownLoop && index >= shownLoop.start && index <= shownLoop.end)}
            anchor={loopAnchor === index}
            signature={signature}
            g={g}
            onSelect={select}
          />
        ))}
      </div>
    </div>
  )
}
