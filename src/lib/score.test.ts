import { describe, expect, it } from 'vitest'
import { indexAtBeat, scoreEnd, scoreOf, stepBeats } from './score'
import type { Song } from '../types'

const song: Song = {
  id: 's', title: 't', artist: 'a', key: 'C 大调', bpm: 80, level: 'x', source: 'builtin',
  steps: [
    { id: '1', notes: [60], label: 'C', numeral: '1' },
    { id: '2', notes: [48, 52, 55, 67], label: 'C', numeral: '5', duration: 2, hand: 'both' },
    { id: '3', notes: [62], label: 'D', numeral: '2', duration: 0.5 },
  ],
}

describe('score helpers', () => {
  it('derives beats and a two-hand score from steps', () => {
    expect(stepBeats(song.steps)).toEqual([0, 1, 3])
    const score = scoreOf(song)
    expect(score.filter((note) => note.hand === 'left').map((note) => note.midi)).toEqual([48, 52, 55])
    expect(score.filter((note) => note.hand === 'right').map((note) => [note.beat, note.midi])).toEqual([[0, 60], [1, 67], [3, 62]])
    expect(scoreEnd(score)).toBe(3.5)
  })

  it('finds the step sounding at a beat', () => {
    const beats = [0, 1, 3]
    expect([-1, 0, 0.9, 1, 2.5, 3, 10].map((beat) => indexAtBeat(beats, beat))).toEqual([0, 0, 0, 1, 1, 2, 2])
  })
})
