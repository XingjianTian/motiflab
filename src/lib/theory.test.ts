import { describe, expect, it } from 'vitest'
import { CIRCLE, chordQuestion, degreeOf, diatonicChords, intervalQuestion, keyName, progressionChords, progressionSong, PROGRESSIONS, scaleNotes, songChords, songKey } from './theory'
import type { Song } from '../types'

describe('theory', () => {
  it('builds diatonic chords for major and minor keys', () => {
    expect(diatonicChords({ tonic: 0, mode: 'major' }).map((chord) => `${chord.roman} ${chord.name}`)).toEqual(['I C', 'ii Dm', 'iii Em', 'IV F', 'V G', 'vi Am', 'vii° Bdim'])
    expect(diatonicChords({ tonic: 0, mode: 'major' })[4].seventh).toBe('G7')
    expect(diatonicChords({ tonic: 9, mode: 'minor' }).map((chord) => chord.name)).toEqual(['Am', 'Bdim', 'C', 'Dm', 'Em', 'F', 'G'])
    expect(diatonicChords({ tonic: 5, mode: 'major' }).map((chord) => chord.name)).toEqual(['F', 'Gm', 'Am', 'B♭', 'C', 'Dm', 'Edim'])
  })

  it('names the degree of a chord in a key', () => {
    expect(degreeOf(7, 'G7', { tonic: 0, mode: 'major' })).toMatchObject({ roman: 'V', diatonic: true, function: '属' })
    expect(degreeOf(9, 'Am', { tonic: 0, mode: 'major' })).toMatchObject({ roman: 'vi', diatonic: true })
    expect(degreeOf(10, 'B♭', { tonic: 0, mode: 'major' })).toMatchObject({ roman: '♭VII', diatonic: false, function: '调外' })
    expect(degreeOf(2, 'D', { tonic: 0, mode: 'major' })).toMatchObject({ roman: 'II', diatonic: false })
  })

  it('lists scales, the circle of fifths and progressions', () => {
    expect(scaleNotes(0, 'dorian')).toEqual([60, 62, 63, 65, 67, 69, 70, 72])
    expect(scaleNotes(7, 'pentatonic')).toEqual([67, 69, 71, 74, 76, 79])
    expect(CIRCLE.slice(0, 3).map((key) => [key.major, key.minor, key.accidentals])).toEqual([[0, 9, 0], [7, 4, 1], [2, 11, 2]])
    expect(CIRCLE[11]).toMatchObject({ major: 5, accidentals: -1 })
    expect(progressionChords(PROGRESSIONS[0], 7).map((chord) => chord.name)).toEqual(['G', 'D', 'Em', 'C'])
    const song = progressionSong(PROGRESSIONS[0], 0)
    expect(song.steps.map((step) => step.chord)).toEqual(['C', 'G', 'Am', 'F'])
    expect(song.score?.filter((note) => note.hand === 'left')).toHaveLength(12)
    expect(keyName({ tonic: 3, mode: 'major' })).toBe('E♭ 大调')
  })

  it('reads chords and the key of a library song', () => {
    const song = { key: 'G 大调', steps: [{ notes: [55, 59, 62], chord: 'G' }, { notes: [55, 59, 62] }, { notes: [60, 64, 67] }, { notes: [62] }] } as unknown as Song
    expect(songChords(song).map((item) => [item.symbol, item.count])).toEqual([['G', 2], ['C', 1]])
    expect(songKey(song)).toEqual({ tonic: 7, mode: 'major' })
    expect(songKey({ key: '调性待校对' } as Song)).toBeNull()
  })

  it('makes ear-training questions from the chosen pool', () => {
    let seed = 0
    const random = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280 }
    const interval = intervalQuestion([3, 4, 7], random)
    expect(interval.options).toEqual(['小三度', '大三度', '纯五度'])
    expect(interval.options).toContain(interval.answer)
    expect(interval.notes[1] - interval.notes[0]).toBe([3, 4, 7][interval.options.indexOf(interval.answer)])
    const chord = chordQuestion(['major', 'minor'], random)
    expect(['大三', '小三']).toContain(chord.answer)
    expect(chord.notes).toHaveLength(3)
  })
})
