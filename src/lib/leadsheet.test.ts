import { describe, expect, it } from 'vitest'
import { noteGain } from '../hooks/useScorePlayer'
import { scoreOf } from './score'
import { isPianoDocument, jianpuDegree, keyDisplay, leadsheetToScore, leadsheetToSong, leadsheetToSteps, pianoToScore, pianoToSteps, type LeadsheetDocument } from './leadsheet'

const document: LeadsheetDocument = {
  version: 1,
  id: 'demo',
  title: '示例',
  sourceFile: 'demo.flac',
  key: { tonic: 'G', mode: 'major', sharps: 1 },
  bpm: 72,
  meter: 4,
  totalBeats: 12,
  melody: [
    { beat: 0, duration: 1, midi: 71 },
    { beat: 1.5, duration: 0.5, midi: 67 },
    { beat: 4, duration: 2, midi: 74 },
  ],
  chords: [
    { beat: 0, duration: 2, symbol: 'Em', leftHand: [40, 47, 55] },
    { beat: 2, duration: 10, symbol: 'C', leftHand: [48, 55, 64] },
  ],
  files: { block: { pdf: 'demo_block.pdf' } },
}

describe('leadsheetToSteps', () => {
  it('merges melody and block chords by onset and restarts long chords at bar lines', () => {
    const steps = leadsheetToSteps(document)
    expect(steps.map((step) => [step.notes, step.duration, step.hand])).toEqual([
      [[40, 47, 55, 71], 1.5, 'both'],
      [[67], 0.5, 'right'],
      [[48, 55, 64], 2, 'left'],
      [[48, 55, 64, 74], 4, 'both'],
      [[48, 55, 64], 4, 'left'],
    ])
    expect(steps[0].label).toBe('Em ｜ B4')
    expect(steps[0].numeral).toBe('3')
    expect(steps[2].numeral).toBe('C')
  })
})

describe('jianpu helpers', () => {
  it('numbers degrees from the major tonic, or the relative major in minor keys', () => {
    expect(jianpuDegree(67, 7)).toBe('1')
    expect(jianpuDegree(73, 7)).toBe('♯4')
    expect(keyDisplay({ tonic: 'Bb', mode: 'minor', sharps: -5 })).toBe('B♭ 小调')
    const minor = leadsheetToSong({ ...document, key: { tonic: 'E', mode: 'minor', sharps: 1 } }, '/api/leadsheet/')
    expect(minor.jianpuKey).toBe('1 = G')
  })

  it('builds a library song that links to the generated PDF', () => {
    const song = leadsheetToSong(document, '/motiflab/api/leadsheet/', ' 我的标题 ')
    expect(song).toMatchObject({
      id: 'leadsheet-demo', title: '我的标题', key: 'G 大调', bpm: 72, source: 'leadsheet',
      scoreUrl: '/motiflab/api/leadsheet/files/demo/demo_block.pdf',
    })
  })
})

describe('leadsheetToScore', () => {
  it('keeps written lengths: chords sustain to the next change or bar line', () => {
    const score = leadsheetToScore(document)
    const left = score.filter((note) => note.hand === 'left' && note.midi === 48)
    expect(left.map((note) => [note.beat, note.duration])).toEqual([[2, 2], [4, 4], [8, 4]])
    expect(score.filter((note) => note.hand === 'right').map((note) => [note.beat, note.duration, note.midi]))
      .toEqual([[0, 1, 71], [1.5, 0.5, 67], [4, 2, 74]])
    expect(leadsheetToSteps(document).map((step) => step.beat)).toEqual([0, 1.5, 2, 4, 8])
  })
})

const piano: LeadsheetDocument = {
  ...document,
  version: 2,
  kind: 'piano',
  id: 'demo_piano',
  totalBeats: 8,
  melody: [{ beat: 4, duration: 1, midi: 74 }],
  chords: [
    { beat: 0, duration: 2, symbol: 'Em', leftHand: [40, 47, 55] },
    { beat: 2, duration: 2, symbol: 'D', leftHand: [38, 45, 54] },
    { beat: 4, duration: 4, symbol: 'C', leftHand: [36, 43, 52] },
  ],
  notes: [
    { beat: 0, duration: 0.5, midi: 40, hand: 'left', velocity: 80 },
    { beat: 0, duration: 1, midi: 59, hand: 'right', velocity: 60 },
    { beat: 0.5, duration: 0.5, midi: 47, hand: 'left', velocity: 50 },
    { beat: 2.5, duration: 1.5, midi: 38, hand: 'left', velocity: 70 },
    { beat: 4, duration: 1, midi: 74, hand: 'right', melody: true },
    { beat: 4, duration: 4, midi: 36, hand: 'left', velocity: 75 },
    { beat: 4, duration: 1, midi: 67, hand: 'right', velocity: 55 },
  ],
  files: { piano: { pdf: 'demo_piano.pdf', mp3: 'demo_piano.mp3' } },
}

describe('transcribed piano documents (version 2)', () => {
  it('keeps every transcribed note with its hand, dynamics and the melody flag', () => {
    expect(isPianoDocument(piano)).toBe(true)
    expect(isPianoDocument(document)).toBe(false)
    const score = pianoToScore(piano)
    expect(score).toHaveLength(7)
    expect(score.find((note) => note.midi === 74)).toEqual({ beat: 4, duration: 1, midi: 74, hand: 'right', melody: true })
    expect(score.find((note) => note.midi === 40)).toEqual({ beat: 0, duration: 0.5, midi: 40, hand: 'left', velocity: 80 })
  })

  it('makes one step per onset, numbers the melody, and shows chord changes on the next onset', () => {
    const steps = pianoToSteps(piano)
    expect(steps.map((step) => [step.beat, step.notes, step.hand, step.chord, step.duration])).toEqual([
      [0, [40, 59], 'both', 'Em', 0.5],
      [0.5, [47], 'left', undefined, 2],
      [2.5, [38], 'left', 'D', 1.5],
      [4, [36, 67, 74], 'both', 'C', 4],
    ])
    expect(steps[3]).toMatchObject({ melody: true, numeral: '5', label: 'C ｜ D5' })
    expect(steps[0].melody).toBeUndefined()
    expect(steps[0].label).toBe('Em ｜ E2 B3')
  })

  it('builds a library song from the transcription and links its PDF', () => {
    const song = leadsheetToSong(piano, '/motiflab/api/leadsheet/', '诗与娴（钢琴扒谱）')
    expect(song).toMatchObject({
      id: 'leadsheet-demo_piano', title: '诗与娴（钢琴扒谱）', arrangement: 'piano', level: '自选曲 · 钢琴扒谱',
      scoreUrl: '/motiflab/api/leadsheet/files/demo_piano/demo_piano.pdf',
    })
    expect(scoreOf(song)).toHaveLength(7)
    expect(leadsheetToSong(document, '/x/').arrangement).toBe('simple')
  })

  it('plays the melody out and follows transcribed dynamics; old notes keep the fixed balance', () => {
    expect(noteGain({ beat: 0, duration: 1, midi: 74, hand: 'right', melody: true })).toBeGreaterThan(
      noteGain({ beat: 0, duration: 1, midi: 67, hand: 'right', velocity: 60 }))
    expect(noteGain({ beat: 0, duration: 1, midi: 40, hand: 'left' })).toBe(0.5)
    expect(noteGain({ beat: 0, duration: 1, midi: 72, hand: 'right' })).toBe(0.75)
  })
})
