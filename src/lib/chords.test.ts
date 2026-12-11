import { describe, expect, it } from 'vitest'
import { chordStepsFromAnalysis, chordToNotes, normalizeBtcLabel, type AudioAnalysis } from './chords'

describe('ChordFlask practice conversion', () => {
  it('normalizes the BTC chord vocabulary', () => {
    expect(normalizeBtcLabel('E:min7')).toBe('Em7')
    expect(normalizeBtcLabel('C:maj')).toBe('C')
    expect(normalizeBtcLabel('F#:hdim7')).toBe('F#m7b5')
    expect(normalizeBtcLabel('D:sus4')).toBe('Dsus4')
    expect(normalizeBtcLabel('N')).toBe('N')
  })

  it('builds triads, seventh chords and slash bass voicings', () => {
    expect(chordToNotes('C')).toEqual([60, 64, 67])
    expect(chordToNotes('F#m7')).toEqual([66, 69, 73, 76])
    expect(chordToNotes('D/F#')).toEqual([54, 62, 69])
  })

  it('rejects unsupported labels', () => {
    expect(() => chordToNotes('not-a-chord')).toThrow()
    expect(() => chordToNotes('C13')).toThrow('暂不支持')
  })

  it('places chord changes on the analyzed beat grid and merges held chords', () => {
    const analysis: AudioAnalysis = {
      fileName: 'test.mp3', engine: 'ChordFlask', bpm: 120, meter: 4,
      chords: [
        { timestamp: 0, chord: 'N' },
        { timestamp: 0.4, chord: 'C' },
        { timestamp: 1.4, chord: 'G7' },
      ],
      beatTimes: [0, 0.5, 1, 1.5, 2], beatNumbers: [1, 2, 3, 4, 1],
    }
    const steps = chordStepsFromAnalysis(analysis)
    expect(steps.map((step) => step.label)).toEqual(['C', 'G7'])
    expect(steps.map((step) => step.duration)).toEqual([2, 2])
    expect(steps[1].notes).toEqual([67, 71, 74, 77])
  })

  it('does not merge equal chords across a no-chord passage', () => {
    const analysis: AudioAnalysis = {
      fileName: 'gap.mp3', engine: 'ChordFlask', bpm: 60, meter: 4,
      chords: [
        { timestamp: 0, chord: 'C' },
        { timestamp: 1, chord: 'N' },
        { timestamp: 2, chord: 'C' },
      ],
      beatTimes: [0, 1, 2], beatNumbers: [1, 2, 3],
    }
    expect(chordStepsFromAnalysis(analysis).map((step) => step.duration)).toEqual([1, 1])
  })
})
