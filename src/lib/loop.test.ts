import { describe, expect, it } from 'vitest'
import {
  advanceStep, barCount, barOfBeat, barStarts, inLoop, loopBeats, loopForBars, nextPassBpm, pressLoopKey, sectionsFromMelody,
  stepForBar, vocalBarRuns,
} from './loop'

// 4/4: steps on beats 0, 2, 4, 5, 6, 12 (bar 2 is empty)
const beats = [0, 2, 4, 5, 6, 12]
const durations = [2, 2, 1, 1, 2, 4]

describe('bars and loops', () => {
  it('maps beats to bars', () => {
    expect(beats.map((beat) => barOfBeat(beat, 4))).toEqual([0, 0, 1, 1, 1, 3])
    expect(barCount(beats, 4)).toBe(4)
    expect(barCount(beats, 4, 20)).toBe(5)
    expect(barStarts(beats, 4)).toEqual([0, 2, -1, 5])
    expect(stepForBar(beats, 4, 2)).toBe(5)
    expect(stepForBar(beats, 4, 9)).toBe(5)
  })

  it('builds loops from bars and plays them as beat ranges', () => {
    expect(loopForBars(beats, 4, 1, 1)).toEqual({ start: 2, end: 4 })
    expect(loopForBars(beats, 4, 3, 0)).toEqual({ start: 0, end: 5 })
    expect(loopForBars(beats, 4, 2, 2)).toBeNull()
    expect(loopBeats(beats, durations, { start: 2, end: 4 })).toEqual({ from: 4, to: 8 })
    expect(inLoop({ start: 2, end: 4 }, 3)).toBe(true)
    expect(inLoop(null, 3)).toBe(false)
  })

  it('marks a loop with the L key: start, end, clear', () => {
    let state = pressLoopKey({ anchor: null, loop: null }, 4)
    expect(state).toEqual({ anchor: 4, loop: null })
    state = pressLoopKey(state, 1)
    expect(state).toEqual({ anchor: null, loop: { start: 1, end: 4 } })
    expect(pressLoopKey(state, 2)).toEqual({ anchor: null, loop: null })
  })

  it('advances sequence practice through a loop', () => {
    expect(advanceStep(2, 6, null)).toEqual({ index: 3, wrapped: false, finished: false })
    expect(advanceStep(5, 6, null)).toEqual({ index: 0, wrapped: false, finished: true })
    expect(advanceStep(4, 6, { start: 2, end: 4 })).toEqual({ index: 2, wrapped: true, finished: false })
  })

  it('speeds up each pass up to a cap', () => {
    expect(nextPassBpm(80, 5, 200)).toBe(84)
    expect(nextPassBpm(198, 5, 200)).toBe(200)
    expect(nextPassBpm(80, 0, 200)).toBe(80)
  })

  it('merges sung bars into runs', () => {
    expect(vocalBarRuns([{ beat: 16, duration: 8 }, { beat: 0, duration: 4 }, { beat: 24, duration: 2 }, { beat: 40, duration: 4 }], 4))
      .toEqual([[0, 0], [4, 6], [10, 10]])
    const sections = sectionsFromMelody([{ beat: 1, duration: 1, melody: true }, { beat: 5, duration: 1 }, { beat: 9, duration: 1, melody: true }], 4)
    expect(sections).toEqual([{ beat: 0, duration: 4 }, { beat: 8, duration: 4 }])
  })
})
