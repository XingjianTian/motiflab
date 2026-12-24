import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react'
import { useMessages } from '../i18n'
import { stepLabel } from '../i18n/display'
import type { LoopRange } from '../lib/loop'
import type { PracticeStep, ScoreNote } from '../types'
import {
  keySignatureOf, keySignatureSteps, noteValue, spell, staffFor, STAFF_BOTTOM,
  type KeySignature, type Staff,
} from '../lib/notation'
import {
  breakLines, easeInOutCubic, layoutRibbon, lineOf, lineRowHeight, lineStretch, pageStart, smoothDamp, smoothXAtBeat, unitFor, xAtBeat,
  type AdvanceMode, type RibbonLayout,
} from '../lib/ribbonLayout'
import { useMediaQuery } from '../hooks/useMediaQuery'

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
  /** How the ribbon follows the music: page turns (default), smooth scroll or two lines */
  advance?: AdvanceMode
  /** Continuous playback position in beats while a timed run plays, otherwise null */
  playhead?: number | null
  /** The run is holding at the target (wait for me) */
  waiting?: boolean
  /** Step-by-step demo: steps advance on a timer at this tempo, so the view can flow between them */
  flowBpm?: number | null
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


type StepProps = {
  step: PracticeStep
  index: number
  notes: StaffNote[]
  current: boolean
  passed: boolean
  accompaniment: boolean
  /** a bar starts here (bar line drawn on the left) */
  barStart: boolean
  /** bar number (or step number for untimed steps) printed at the top left */
  marker: string | null
  /** the marker is a bar number (timed scores) rather than a step number */
  barMarker: boolean
  looped: boolean
  anchor: boolean
  signature: KeySignature
  g: Geometry
  width: number
  onSelect: (index: number) => void
}

const RibbonStep = memo(function RibbonStep({ step, index, notes, current, passed, accompaniment, barStart, marker, barMarker, looped, anchor, signature, g, width, onSelect }: StepProps) {
  const m = useMessages()
  const shown = stepLabel(m, step.label)
  return (
    <button
      type="button"
      data-index={index}
      className={`score-step ${width < 52 ? 'narrow' : ''} ${current ? 'current' : ''} ${passed ? 'passed' : ''} ${step.chord ? 'chord-change' : ''} ${accompaniment ? 'accompaniment' : ''} ${looped ? 'looped' : ''} ${anchor ? 'loop-anchor' : ''} ${barStart ? 'bar-start' : ''}`}
      style={{ width }}
      onClick={() => onSelect(index)}
      title={shown}
      aria-label={m.ribbon.step(index + 1, shown)}
      aria-current={current ? 'step' : undefined}
    >
      {marker !== null && <span className={`bar-number ${barMarker ? 'at-bar' : ''}`}>{marker}</span>}
      {step.chord && <span className="step-chord">{step.chord}</span>}
      <svg className="step-staff" width="100%" height={g.height} aria-hidden="true">
        <StaffLines g={g} />
        {barStart && <line className="barline" x1="0.5" x2="0.5" y1={g.top} y2={g.bassBottom} />}
        <svg x="50%" overflow="visible">
          <StaffNotes notes={notes.filter((note) => note.staff === 'treble')} staff="treble" signature={signature} g={g} />
          <StaffNotes notes={notes.filter((note) => note.staff === 'bass')} staff="bass" signature={signature} g={g} />
        </svg>
      </svg>
      <strong>{step.numeral}</strong>
      <small>{shown}</small>
    </button>
  )
})

/** Where the fixed playhead sits in smooth-scroll mode (share of the window from the left). */
const PLAYHEAD = 0.27
/** Length of an eased page turn. */
const TURN_MS = 520

type Glide = { from: number; to: number; t0: number; duration: number }

export function ScoreRibbon({
  steps, currentIndex, onSelect, compact = false, keyLabel = '1 = C', keyName, meter = 4, score, loop, loopAnchor, onLoopSelect, label,
  advance = 'page', playhead = null, waiting = false, flowBpm = null,
}: Props) {
  const m = useMessages()
  const viewportRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const cursorRef = useRef<HTMLDivElement>(null)
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const [view, setView] = useState(0)
  useLayoutEffect(() => {
    const element = viewportRef.current
    if (!element) return
    const measure = () => setView(element.clientWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // mouse drag across steps: a preview range while dragging, a loop on release
  const drag = useRef<{ from: number; to: number; moved: boolean } | null>(null)
  const suppressClick = useRef(false)
  const [dragRange, setDragRange] = useState<LoopRange | null>(null)
  const stepAt = (x: number, y: number) => {
    const element = document.elementFromPoint(x, y)?.closest<HTMLElement>('.score-step')
    const index = Number(element?.dataset.index)
    return element && viewportRef.current?.contains(element) && Number.isFinite(index) ? index : null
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
  const twoLines = advance === 'lines' && !compact
  const mode: AdvanceMode = twoLines ? 'lines' : advance === 'lines' ? 'page' : advance
  const g = useMemo(() => geometry(compact ? 4.5 : twoLines ? 5 : 6), [compact, twoLines])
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

  // widths follow note length; the beat unit is sized so about 3–4 bars fill the window
  const layout = useMemo(() => {
    const unit = unitFor(view, meter, compact ? 4 : 3.5, compact ? [26, 64] : [34, 84])
    // the narrowest step still fits a chord with accidentals and a jianpu digit
    const min = compact ? 32 : Math.round(Math.min(44, Math.max(34, view / 30)))
    return layoutRibbon(steps, meter, { unit, min, max: Math.round(unit * 2.6) })
  }, [steps, meter, view, compact])

  // bar numbers at bar lines; untimed steps (free play) keep their running number
  const markers = useMemo(() => steps.map((_, index) => {
    if (!layout.timed) return { barStart: false, marker: String(index + 1).padStart(2, '0') }
    const bar = layout.bars[layout.barOf[index]]
    return bar.start === index ? { barStart: index > 0, marker: String(bar.number) } : { barStart: false, marker: null }
  }), [steps, layout])

  const rows = useMemo(() => (twoLines ? breakLines(layout, Math.max(1, view)) : []), [twoLines, layout, view])
  const row = twoLines ? lineOf(rows, Math.max(0, currentIndex)) : 0
  const lineScale = rows[row] ? lineStretch(rows[row], view) : 1
  // a fixed row height: each line is as tall as its staff and labels, never more
  const rowHeight = lineRowHeight(g.height)

  // a stable click handler keeps unchanged steps from re-rendering while playback moves
  const selectRef = useRef(onSelect)
  useEffect(() => { selectRef.current = onSelect })
  const select = useCallback((index: number) => {
    if (!suppressClick.current) selectRef.current?.(index)
  }, [])

  // ---- motion: one animation loop moves the track (page / scroll) or the cursor (lines) ----
  const live = useRef({ mode, layout, view, currentIndex, playhead, waiting, flowBpm, reducedMotion, rows, row, lineScale })
  const anim = useRef({ offset: 0, velocity: 0, page: Number.NaN, glide: null as Glide | null, frame: 0, last: 0, stepIndex: -2, stepAt: 0, browse: 0, layout: null as RibbonLayout | null, mode: '' })
  const runRef = useRef<(now: number) => void>(() => undefined)
  // installed as a layout effect so it exists before the first positioning pass below
  useLayoutEffect(() => {
    const a = anim.current
    const run = (now: number) => {
      a.frame = 0
      const L = live.current
      const track = trackRef.current
      const cursor = cursorRef.current
      const dt = a.last ? Math.min(0.05, Math.max(0, (now - a.last) / 1000)) : 1 / 60
      a.last = now
      const { layout: lay, view: width, currentIndex: index } = L
      const fresh = a.layout !== lay || a.mode !== L.mode
      if (fresh) { a.layout = lay; a.mode = L.mode; a.page = Number.NaN; a.glide = null; a.browse = 0 }
      if (index !== a.stepIndex) { a.stepIndex = index; a.stepAt = now; a.browse = 0 }
      const valid = index >= 0 && index < lay.xs.length
      let beat: number | null = null
      if (valid && L.playhead !== null) beat = L.playhead
      else if (valid && L.flowBpm) beat = lay.beats[index] + Math.min(lay.spans[index] * 0.999, (now - a.stepAt) / 1000 * L.flowBpm / 60)
      const center = valid ? lay.xs[index] + lay.widths[index] / 2 : 0
      const cursorX = beat !== null ? xAtBeat(lay, beat) : center
      let busy = beat !== null

      if (L.mode === 'lines') {
        // the lines slide with CSS; only the cursor moves here
        const line = L.rows[L.row]
        if (cursor) {
          cursor.style.opacity = beat !== null && line ? '1' : '0'
          if (beat !== null && line) cursor.style.transform = `translate3d(${(cursorX - line.x) * L.lineScale}px,0,0)`
        }
      } else if (track && width > 0) {
        if (L.mode === 'page') {
          const page = valid ? pageStart(lay, { cursorStep: index, cursorX, start: Number.isNaN(a.page) ? -1e9 : a.page, view: width }) : 0
          if (page !== a.page) {
            const instant = fresh || Number.isNaN(a.page) || L.reducedMotion
            a.glide = instant ? null : { from: a.offset, to: page, t0: now, duration: TURN_MS }
            a.page = page
            a.browse = 0
          }
          if (a.glide) {
            const t = Math.min(1, (now - a.glide.t0) / a.glide.duration)
            a.offset = a.glide.from + (a.glide.to - a.glide.from) * easeInOutCubic(t)
            if (t < 1) busy = true
            else a.glide = null
          } else {
            const target = Math.max(0, Math.min(Math.max(0, lay.total - width), a.page + a.browse))
            a.browse = target - a.page
            a.offset = target
          }
          a.velocity = 0
        } else {
          // smooth scroll: the score flows past a fixed playhead at a speed tied to playback time;
          // while waiting the target note settles exactly on the playhead
          const anchor = beat === null ? center : L.waiting ? xAtBeat(lay, beat) : smoothXAtBeat(lay, beat)
          const low = -width * PLAYHEAD
          const target = Math.max(low, Math.min(lay.total + low, anchor - width * PLAYHEAD + a.browse))
          if (beat === null) a.browse = target - (anchor - width * PLAYHEAD)
          if (fresh || L.reducedMotion) { a.offset = target; a.velocity = 0 }
          else {
            const next = smoothDamp(a.offset, target, a.velocity, beat !== null ? 0.14 : 0.3, dt)
            a.offset = next.value
            a.velocity = next.velocity
            if (Math.abs(target - a.offset) > 0.2 || Math.abs(a.velocity) > 2) busy = true
            else { a.offset = target; a.velocity = 0 }
          }
        }
        track.style.transform = `translate3d(${-a.offset}px,0,0)`
        if (cursor) {
          // page mode: a thin cursor walks across the still notes while the music plays
          const show = L.mode === 'page' && beat !== null
          cursor.style.opacity = show ? '1' : '0'
          if (show) cursor.style.transform = `translate3d(${cursorX}px,0,0)`
        }
      }
      if (busy) a.frame = window.requestAnimationFrame(run)
    }
    runRef.current = run
    return () => { window.cancelAnimationFrame(a.frame); a.frame = 0 }
  }, [])
  useLayoutEffect(() => {
    live.current = { mode, layout, view, currentIndex, playhead, waiting, flowBpm, reducedMotion, rows, row, lineScale }
    // run now (before paint) unless a frame is already on its way
    if (!anim.current.frame) runRef.current(performance.now())
  })

  // idle browsing: a horizontal wheel or trackpad swipe looks ahead or back; the next note brings the view back
  const onWheel = (event: ReactWheelEvent) => {
    if (mode === 'lines' || playhead !== null || flowBpm) return
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.shiftKey ? event.deltaY : 0
    if (!delta) return
    const a = anim.current
    a.browse += delta
    a.glide = null
    if (!a.frame) runRef.current(performance.now())
  }

  const renderStep = (index: number, scale = 1) => (
    <RibbonStep
      key={steps[index].id}
      step={steps[index]}
      index={index}
      notes={staffNotes[index]}
      current={index === currentIndex}
      passed={index < currentIndex}
      accompaniment={hasMelody && !steps[index].melody}
      barStart={markers[index].barStart}
      marker={markers[index].marker}
      barMarker={layout.timed}
      looped={Boolean(shownLoop && index >= shownLoop.start && index <= shownLoop.end)}
      anchor={loopAnchor === index}
      signature={signature}
      g={g}
      width={scale === 1 ? layout.widths[index] : Math.round(layout.widths[index] * scale * 100) / 100}
      onSelect={select}
    />
  )

  return (
    <div className={`score-ribbon advance-${mode} ${compact ? 'compact' : ''} ${dragRange ? 'is-dragging' : ''}`} aria-label={label ?? m.ribbon.label}>
      <div className="score-key">
        {mode === 'lines'
          ? [0, 1].map((slot) => (
            <div key={slot} className="score-key-row" style={{ height: rowHeight }}>
              <StaffHeader signature={signature} meter={meter} g={g} />
              {slot === 0 && <span>{keyLabel}</span>}
            </div>
          ))
          : <><StaffHeader signature={signature} meter={meter} g={g} /><span>{keyLabel}</span></>}
      </div>
      <div className="score-steps" ref={viewportRef} onWheel={onWheel} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerLeave={() => { if (drag.current && !drag.current.moved) drag.current = null }}>
        {mode === 'lines' ? (
          // keyed so React never reuses the page/scroll track's element (and the transform the motion loop wrote on it)
          <div key="lines" className="score-lines" style={{ height: rowHeight * 2, '--row-height': `${rowHeight}px` } as CSSProperties}>
            {[-1, 0, 1, 2].map((slot) => {
              const line = rows[row + slot]
              if (!line) return null
              const scale = lineStretch(line, view)
              return (
                <div key={row + slot} className={`score-line ${slot === 0 ? 'is-current' : slot === 1 ? 'is-next' : 'is-off'}`}
                  style={{ transform: `translateY(${slot * rowHeight}px)` } as CSSProperties} inert={slot < 0 || slot > 1}>
                  {Array.from({ length: line.end - line.start }, (_, offset) => renderStep(line.start + offset, scale))}
                  {slot === 0 && <div className="score-cursor" ref={cursorRef} aria-hidden="true" />}
                </div>
              )
            })}
          </div>
        ) : (
          <>
            <div key="track" className="score-track" ref={trackRef}>
              {steps.map((_, index) => renderStep(index))}
              <div className="score-cursor" ref={cursorRef} aria-hidden="true" />
            </div>
            {mode === 'scroll' && <div className="score-playhead" style={{ left: `${PLAYHEAD * 100}%` }} aria-hidden="true" />}
          </>
        )}
      </div>
    </div>
  )
}
