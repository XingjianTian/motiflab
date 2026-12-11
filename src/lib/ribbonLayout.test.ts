import { describe, expect, it } from 'vitest'
import {
  breakLines, layoutRibbon, lineOf, lineRowHeight, lineStretch, pageStart, resolveAdvance, smoothDamp, smoothXAtBeat, unitFor, xAtBeat,
} from './ribbonLayout'

const options = { unit: 80, min: 44, max: 200 }
/** steps at the given onsets (4/4), each lasting until the next */
const timed = (...beats: number[]) => beats.map((beat, index) => ({ beat, duration: (beats[index + 1] ?? beat + 1) - beat }))
/** `bars` bars of four quarter notes */
const quarters = (bars: number) => timed(...Array.from({ length: bars * 4 }, (_, index) => index))

describe('layoutRibbon widths', () => {
  it('makes widths proportional to duration', () => {
    const layout = layoutRibbon(timed(0, 1, 3, 3.5), 4, options)
    expect(layout.widths).toEqual([80, 160, 44, 80])
    expect(layout.xs).toEqual([0, 80, 240, 284])
    expect(layout.total).toBe(364)
  })
  it('keeps sixteenths at the legible minimum and caps long notes', () => {
    const layout = layoutRibbon(timed(0, 0.25, 0.5, 0.75, 1, 8), 4, options)
    expect(layout.widths.slice(0, 4)).toEqual([44, 44, 44, 44])
    expect(layout.widths[4]).toBe(200) // seven beats until the next onset, capped
  })
  it('uses the gap to the next onset, not the written length', () => {
    const layout = layoutRibbon([{ beat: 0, duration: 4 }, { beat: 1, duration: 1 }], 4, options)
    expect(layout.spans).toEqual([1, 1])
  })
  it('groups steps into numbered bars', () => {
    const layout = layoutRibbon(timed(0, 2, 4, 5, 6, 7, 12), 4, options)
    expect(layout.bars.map((bar) => [bar.number, bar.start, bar.end])).toEqual([[1, 0, 2], [2, 2, 6], [4, 6, 7]])
    expect(layout.barOf).toEqual([0, 0, 1, 1, 1, 1, 2])
    expect(layout.bars[1].x).toBe(320)
    expect(layout.bars[1].width).toBe(440)
  })
  it('treats untimed steps as one beat each, every step its own bar', () => {
    const layout = layoutRibbon([{}, {}, {}], 4, options)
    expect(layout.timed).toBe(false)
    expect(layout.widths).toEqual([80, 80, 80])
    expect(layout.bars.map((bar) => bar.number)).toEqual([1, 2, 3])
  })
  it('sizes the beat unit from the window', () => {
    expect(unitFor(1120, 4)).toBe(80)
    expect(unitFor(280, 4)).toBe(34)
    expect(unitFor(4000, 4)).toBe(84)
  })
})

describe('positions in time', () => {
  const layout = layoutRibbon(timed(0, 1, 1.25, 2, 4), 4, options)
  // widths 80, 44, 60, 160, 80 -> centres 40, 102, 154, 264, 384; end 424
  it('reaches each notehead at its onset and holds at the ends', () => {
    expect(layout.widths).toEqual([80, 44, 60, 160, 80])
    expect(xAtBeat(layout, 0)).toBe(40)
    expect(xAtBeat(layout, 1)).toBe(102)
    expect(xAtBeat(layout, 0.5)).toBe(71)
    expect(xAtBeat(layout, 4)).toBe(384)
    expect(xAtBeat(layout, 5)).toBe(424)
    expect(xAtBeat(layout, 9)).toBe(424)
    expect(xAtBeat(layout, -2)).toBe(40)
  })
  it('smooths the scroll speed but stays near the exact position', () => {
    const dense = layoutRibbon(timed(0, 1, 2, 2.25, 2.5, 2.75, 3, 4, 5), 4, options)
    for (let beat = 0.5; beat < 5; beat += 0.25) {
      expect(Math.abs(smoothXAtBeat(dense, beat) - xAtBeat(dense, beat))).toBeLessThan(60)
    }
    // the largest jump in speed between neighbouring frames is far smaller than with exact positions
    const speeds = (at: (beat: number) => number) => {
      const values: number[] = []
      for (let beat = 0; beat < 5; beat += 0.05) values.push((at(beat + 0.05) - at(beat)) / 0.05)
      return Math.max(...values.slice(1).map((value, index) => Math.abs(value - values[index])))
    }
    expect(speeds((beat) => smoothXAtBeat(dense, beat))).toBeLessThan(speeds((beat) => xAtBeat(dense, beat)) / 3)
  })
  it('is monotonic', () => {
    let previous = -Infinity
    for (let beat = -1; beat < 6; beat += 0.1) {
      const x = smoothXAtBeat(layout, beat)
      expect(x).toBeGreaterThanOrEqual(previous - 1e-9)
      previous = x
    }
  })
})

describe('pageStart', () => {
  // 8 bars of quarters at 80px/beat: each bar 320px; a 1200px window shows 3.75 bars
  const layout = layoutRibbon(quarters(8), 4, options)
  const view = 1200
  it('stays still while bars begin in the first two thirds', () => {
    for (let step = 0; step < 12; step += 1) expect(pageStart(layout, { cursorStep: step, start: 0, view })).toBe(0)
  })
  it('turns when a bar begins past two thirds, putting that bar first', () => {
    // bar 4 begins at 960 > 800
    expect(pageStart(layout, { cursorStep: 12, start: 0, view })).toBe(960)
  })
  it('never turns mid-bar', () => {
    let start = 0
    const turns: number[] = []
    for (let step = 0; step < 32; step += 1) {
      const next = pageStart(layout, { cursorStep: step, start, view, cursorX: layout.xs[step] + layout.widths[step] })
      if (next !== start) turns.push(step)
      start = next
    }
    expect(turns.every((step) => step % 4 === 0)).toBe(true)
  })
  it('only turns every few bars, on bar lines', () => {
    const starts = new Set<number>()
    let start = 0
    for (let step = 0; step < 32; step += 1) {
      start = pageStart(layout, { cursorStep: step, start, view })
      starts.add(start)
      expect(start % 320 === 0 || start === layout.total - view).toBe(true) // bar lines (or the end)
    }
    expect([...starts]).toEqual([0, 960, 1360])
  })
  it('turns as soon as the current bar would not fit', () => {
    // a dense bar 3 (16 sixteenths at the 44px minimum = 704px) starting at 640
    const dense = layoutRibbon(timed(0, 1, 2, 3, 4, 5, 6, 7, ...Array.from({ length: 16 }, (_, i) => 8 + i / 4), ...Array.from({ length: 16 }, (_, i) => 12 + i)), 4, options)
    expect(dense.bars[2].x).toBe(640)
    expect(pageStart(dense, { cursorStep: 7, start: 0, view })).toBe(0)
    expect(pageStart(dense, { cursorStep: 8, start: 0, view })).toBe(640)
  })
  it('jumps straight to a bar out of view (a seek or loop restart)', () => {
    expect(pageStart(layout, { cursorStep: 4, start: 1360, view })).toBe(320)
    expect(pageStart(layout, { cursorStep: 30, start: 0, view })).toBe(1360)
  })
  it('follows the steps inside a bar wider than the window', () => {
    const narrow = layoutRibbon(quarters(2), 4, options)
    expect(pageStart(narrow, { cursorStep: 1, start: 0, view: 280 })).toBe(0)
    expect(pageStart(narrow, { cursorStep: 3, start: 0, view: 280 })).toBeGreaterThan(0)
  })
})

describe('two lines', () => {
  const layout = layoutRibbon(quarters(7), 4, options)
  it('breaks on bar lines', () => {
    const lines = breakLines(layout, 1000)
    expect(lines.map((line) => [line.start, line.end])).toEqual([[0, 12], [12, 24], [24, 28]])
    expect(lineOf(lines, 11)).toBe(0)
    expect(lineOf(lines, 12)).toBe(1)
    expect(lineOf(lines, 27)).toBe(2)
  })
  it('keeps a bar wider than the line on a line of its own', () => {
    expect(breakLines(layout, 200)).toHaveLength(7)
  })
  it('stretches lines to fill the width, within limits', () => {
    expect(lineStretch({ start: 0, end: 12, x: 0, width: 960 }, 1000)).toBeCloseTo(1000 / 960)
    expect(lineStretch({ start: 24, end: 28, x: 0, width: 320 }, 1000)).toBe(1.5)
  })
})

describe('two lines regressions', () => {
  // a dense, uneven piece: runs of sixteenths, long notes and a bar wider than narrow windows
  const piece = timed(...Array.from({ length: 64 }, (_, bar) => (bar % 5 === 2
    ? Array.from({ length: 16 }, (_, i) => bar * 4 + i / 4)
    : bar % 7 === 3 ? [bar * 4] : [bar * 4, bar * 4 + 1, bar * 4 + 1.5, bar * 4 + 2, bar * 4 + 3])).flat())
  const layout = layoutRibbon(piece, 4, options)
  it('covers every step exactly once at any width, so the line window is never empty', () => {
    for (const width of [280, 390, 814, 944, 1084, 1124, 1236, 1600, 2400]) {
      const lines = breakLines(layout, width)
      expect(lines[0].start).toBe(0)
      expect(lines[lines.length - 1].end).toBe(piece.length)
      lines.slice(1).forEach((line, index) => expect(line.start).toBe(lines[index].end))
      lines.forEach((line) => expect(line.end).toBeGreaterThan(line.start))
      for (let step = 0; step < piece.length; step += 1) {
        const line = lines[lineOf(lines, step)]
        expect(step >= line.start && step < line.end).toBe(true)
      }
    }
  })
  it('keeps the current line on screen after a seek past the end or before the start', () => {
    const lines = breakLines(layout, 1124)
    expect(lineOf(lines, piece.length + 40)).toBe(lines.length - 1)
    expect(lineOf(lines, -1)).toBe(0)
  })
  it('gives rows a fixed, compact height that does not grow with the window', () => {
    // the two-line staff uses 5px spacing: 85px tall
    expect(lineRowHeight(85)).toBe(149)
    expect(lineRowHeight(85)).toBeLessThan(160)
  })
})

describe('advance modes', () => {
  it('auto turns pages at your own pace and scrolls when time drives the score', () => {
    expect(resolveAdvance('auto', { rhythm: 'wait', listening: false })).toBe('page')
    expect(resolveAdvance('auto', { rhythm: 'step', listening: false })).toBe('page')
    expect(resolveAdvance('auto', { rhythm: 'rhythm', listening: false })).toBe('scroll')
    expect(resolveAdvance('auto', { rhythm: 'wait', listening: true })).toBe('scroll')
    expect(resolveAdvance('auto', { rhythm: 'rhythm', listening: true, reducedMotion: true })).toBe('page')
    expect(resolveAdvance('lines', { rhythm: 'rhythm', listening: true })).toBe('lines')
  })
  it('springs to the target without overshoot', () => {
    let state = { value: 0, velocity: 0 }
    let max = 0
    for (let frame = 0; frame < 120; frame += 1) {
      state = smoothDamp(state.value, 100, state.velocity, 0.15, 1 / 60)
      max = Math.max(max, state.value)
    }
    expect(max).toBeLessThanOrEqual(100.0001)
    expect(state.value).toBeGreaterThan(99.9)
  })
})
