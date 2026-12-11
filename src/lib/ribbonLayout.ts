/**
 * Geometry for the practice score ribbon: step widths proportional to note
 * length, bars, page turns, smooth-scroll positions and two-line breaking.
 * Everything here is pure so it can be tested without a browser.
 */

/** How the ribbon follows the music. */
export type AdvanceMode = 'page' | 'scroll' | 'lines'
/** The stored choice; `auto` picks a mode from the rhythm and what is playing. */
export type AdvanceChoice = 'auto' | AdvanceMode

export const ADVANCE_CHOICES: readonly AdvanceChoice[] = ['auto', 'page', 'scroll', 'lines']
export const ADVANCE_LABELS: Record<AdvanceChoice, string> = { auto: '自动', page: '翻页', scroll: '匀速滚动', lines: '两行' }
export const ADVANCE_TITLES: Record<AdvanceChoice, string> = {
  auto: '等我弹、一步一步时翻页；听示范、跟节拍时匀速滚动',
  page: '谱面不动，光标走过 3–4 小节，到三分之二处翻到下一句',
  scroll: '播放线固定在左侧，谱面随时间匀速流过',
  lines: '当前一行在上、下一行在下，像读谱一样换行',
}

/**
 * Mode in effect. 自动 turns pages while you play at your own pace (等我弹,
 * 一步一步) and scrolls smoothly when time drives the score (跟节拍, 听示范).
 * With reduced motion, 自动 always turns pages.
 */
export function resolveAdvance(choice: AdvanceChoice, context: { rhythm: 'wait' | 'rhythm' | 'step'; listening: boolean; reducedMotion?: boolean }): AdvanceMode {
  if (choice !== 'auto') return choice
  if (context.reducedMotion) return 'page'
  return context.listening || context.rhythm === 'rhythm' ? 'scroll' : 'page'
}

export type WidthOptions = {
  /** pixels per beat (a quarter note) */
  unit: number
  /** narrowest step, so the staff and jianpu stay legible */
  min: number
  /** widest step, so a long held note does not fill the window */
  max: number
}

/** Pixels per beat for a ribbon window, aiming at about `bars` bars of quarter notes in view. */
export function unitFor(viewWidth: number, meter: number, bars = 3.5, range: [number, number] = [34, 84]) {
  if (!(viewWidth > 0)) return range[1]
  return Math.min(range[1], Math.max(range[0], viewWidth / (bars * Math.max(1, meter))))
}

export type RibbonBar = {
  /** bar number shown to the player (1-based) */
  number: number
  /** first step of the bar */
  start: number
  /** one past the last step of the bar */
  end: number
  x: number
  width: number
}

export type RibbonLayout = {
  /** onset of each step in beats (index order when the steps have no timing) */
  beats: number[]
  /** length in beats each step occupies on the timeline (until the next onset) */
  spans: number[]
  widths: number[]
  /** left edge of each step */
  xs: number[]
  total: number
  bars: RibbonBar[]
  /** bar index of each step */
  barOf: number[]
  /** whether the steps carry real beat positions */
  timed: boolean
  /** time-to-position knots: each step's centre at its onset, then the end; `area` is the running integral */
  knots: { beats: number[]; xs: number[]; area: number[] }
}

type LayoutStep = { beat?: number; duration?: number }

/**
 * Lay the steps out left to right. A step is as wide as the time until the next
 * onset (its written length for the last one), clamped to [min, max]. Steps
 * without timing get one beat each and every step is its own "bar".
 */
export function layoutRibbon(steps: LayoutStep[], meter: number, options: WidthOptions): RibbonLayout {
  const timed = steps.length > 0 && steps.every((step) => step.beat !== undefined)
  let running = 0
  const beats = steps.map((step) => {
    const beat = timed ? step.beat! : running
    running = beat + Math.max(0.25, step.duration ?? 1)
    return beat
  })
  const spans = beats.map((beat, index) => {
    const next = beats[index + 1]
    const own = Math.max(0.25, steps[index].duration ?? 1)
    return next !== undefined && next > beat ? next - beat : own
  })
  const widths = spans.map((span) => Math.round(Math.min(options.max, Math.max(options.min, span * options.unit))))
  const xs: number[] = []
  let x = 0
  widths.forEach((width) => { xs.push(x); x += width })
  const total = x

  const barLength = Math.max(1, meter)
  const barOf: number[] = []
  const bars: RibbonBar[] = []
  beats.forEach((beat, index) => {
    const number = timed ? Math.floor((beat + 1e-6) / barLength) + 1 : index + 1
    const last = bars[bars.length - 1]
    if (!last || last.number !== number) bars.push({ number, start: index, end: index + 1, x: xs[index], width: widths[index] })
    else { last.end = index + 1; last.width += widths[index] }
    barOf.push(bars.length - 1)
  })
  const knots = { beats: [] as number[], xs: [] as number[], area: [] as number[] }
  beats.forEach((beat, index) => { knots.beats.push(beat); knots.xs.push(xs[index] + widths[index] / 2) })
  if (beats.length) { knots.beats.push(beats[beats.length - 1] + spans[spans.length - 1]); knots.xs.push(total) }
  knots.beats.forEach((beat, index) => {
    knots.area.push(index === 0 ? 0 : knots.area[index - 1] + (beat - knots.beats[index - 1]) * (knots.xs[index] + knots.xs[index - 1]) / 2)
  })
  return { beats, spans, widths, xs, total, bars, barOf, timed, knots }
}

/** Last knot at or before `beat` (knots sorted by beat). */
function knotAt(knots: RibbonLayout['knots'], beat: number) {
  let low = 0
  let high = knots.beats.length - 1
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (knots.beats[middle] <= beat + 1e-9) low = middle
    else high = middle - 1
  }
  return low
}

/**
 * Exact x of a beat. A step's centre (where its notehead is drawn) is reached
 * at its onset; between onsets the position moves linearly to the next centre.
 */
export function xAtBeat(layout: RibbonLayout, beat: number) {
  const { knots } = layout
  const count = knots.beats.length
  if (!count) return 0
  if (beat <= knots.beats[0]) return knots.xs[0]
  if (beat >= knots.beats[count - 1]) return knots.xs[count - 1]
  const index = knotAt(knots, beat)
  const length = knots.beats[index + 1] - knots.beats[index]
  const into = length > 0 ? (beat - knots.beats[index]) / length : 1
  return knots.xs[index] + (knots.xs[index + 1] - knots.xs[index]) * into
}

/** Integral of xAtBeat from the first knot to `beat` (negative before it). */
function integralTo(layout: RibbonLayout, beat: number) {
  const { knots } = layout
  const count = knots.beats.length
  if (!count) return 0
  if (beat <= knots.beats[0]) return knots.xs[0] * (beat - knots.beats[0])
  if (beat >= knots.beats[count - 1]) return knots.area[count - 1] + knots.xs[count - 1] * (beat - knots.beats[count - 1])
  const index = knotAt(knots, beat)
  const into = beat - knots.beats[index]
  const length = knots.beats[index + 1] - knots.beats[index]
  const slope = length > 0 ? (knots.xs[index + 1] - knots.xs[index]) / length : 0
  return knots.area[index] + knots.xs[index] * into + slope * into * into / 2
}

/**
 * Smooth-scroll position of a beat: the average of the exact position over
 * ±`half` beats. Speed then changes gradually between dense and sparse
 * passages instead of jumping at every note, and stays within a fraction of a
 * step of the exact position.
 */
export function smoothXAtBeat(layout: RibbonLayout, beat: number, half = 1) {
  if (!layout.beats.length) return 0
  if (half <= 0) return xAtBeat(layout, beat)
  return (integralTo(layout, beat + half) - integralTo(layout, beat - half)) / (2 * half)
}

/**
 * Page turn. Returns where the window should start (pixels) given where it
 * starts now and which step is current. The notes stay still while the cursor
 * walks across them; the view turns only when a new bar begins past
 * `threshold` of the window (or a bar would not fit), and then the new bar
 * starts the window so the bars after it are in view. Pages turn on bar lines
 * and always start at one, except inside a bar wider than the window, where
 * the view follows the steps (`cursorX` keeps the moving cursor in view there).
 */
export function pageStart(layout: RibbonLayout, args: { cursorStep: number; cursorX?: number; start: number; view: number; threshold?: number }) {
  const { cursorStep, start, view } = args
  const threshold = args.threshold ?? 2 / 3
  if (!layout.bars.length || view <= 0) return 0
  const step = Math.max(0, Math.min(cursorStep, layout.xs.length - 1))
  const bar = layout.bars[layout.barOf[step]]
  const maxStart = Math.max(0, layout.total - view)

  if (bar.width > view) {
    // a bar wider than the window: move within it only when the current step (or cursor) nears the edge
    const left = layout.xs[step]
    const right = left + layout.widths[step]
    const cursorX = args.cursorX ?? (left + right) / 2
    if (left >= start && right <= start + view && cursorX <= start + view * 0.85) return start
    return Math.max(0, Math.min(maxStart, Math.max(bar.x, left - view * 0.1)))
  }

  const fits = bar.x >= start - 0.5 && bar.x + bar.width <= start + view + 0.5
  if (fits && bar.x <= start + view * threshold) return start
  // turn: near the end go straight to the last page rather than nudging once more later
  return maxStart - bar.x < view / 3 ? maxStart : Math.min(bar.x, maxStart)
}

export type RibbonLine = { start: number; end: number; x: number; width: number }

/** Break bars into lines no wider than `width` (each line holds at least one bar). */
export function breakLines(layout: RibbonLayout, width: number): RibbonLine[] {
  const lines: RibbonLine[] = []
  for (const bar of layout.bars) {
    const last = lines[lines.length - 1]
    if (last && last.width + bar.width <= width + 0.5) { last.end = bar.end; last.width += bar.width }
    else lines.push({ start: bar.start, end: bar.end, x: bar.x, width: bar.width })
  }
  return lines
}

/** Line holding a step. */
export function lineOf(lines: RibbonLine[], step: number) {
  const found = lines.findIndex((line) => step >= line.start && step < line.end)
  return found === -1 ? (step < 0 ? 0 : Math.max(0, lines.length - 1)) : found
}

/**
 * Height of one two-line row: top padding and chord marks (15), the grand
 * staff, the jianpu digit (23), the note names (18) and bottom padding (8).
 * Fixed, so a row never grows with the space around it or with its content.
 */
export function lineRowHeight(staffHeight: number) {
  return Math.ceil(15 + staffHeight + 23 + 18 + 8)
}

/** How much a line is stretched to fill the width; the last, short line is not blown up. */
export function lineStretch(line: RibbonLine, width: number, maxStretch = 1.5) {
  if (line.width <= 0) return 1
  return Math.max(1, Math.min(maxStretch, width / line.width))
}

/**
 * Critically damped spring toward `target` (as in game cameras): continuous
 * speed, no overshoot. Returns the new position and velocity.
 */
export function smoothDamp(current: number, target: number, velocity: number, smoothTime: number, dt: number) {
  const omega = 2 / Math.max(1e-4, smoothTime)
  const x = omega * dt
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x)
  const change = current - target
  const temp = (velocity + omega * change) * dt
  const nextVelocity = (velocity - omega * temp) * exp
  const next = target + (change + temp) * exp
  return { value: next, velocity: nextVelocity }
}

/** Ease for page turns. */
export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
