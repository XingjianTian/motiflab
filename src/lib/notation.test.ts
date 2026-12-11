import { describe, expect, it } from 'vitest'
import { keySignatureOf, keySignatureSteps, noteValue, spell, staffFor } from './notation'

describe('keySignatureOf', () => {
  it('reads jianpu and key names', () => {
    expect(keySignatureOf('1 = G')).toEqual({ type: 'sharp', count: 1 })
    expect(keySignatureOf('1 = Eb')).toEqual({ type: 'flat', count: 3 })
    expect(keySignatureOf('1 = B♭')).toEqual({ type: 'flat', count: 2 })
    expect(keySignatureOf(undefined, 'D 大调')).toEqual({ type: 'sharp', count: 2 })
    expect(keySignatureOf('E 小调')).toEqual({ type: 'sharp', count: 1 })
    expect(keySignatureOf('调性待校对', 'C 大调')).toEqual({ type: 'none', count: 0 })
  })
})

describe('spell', () => {
  const g = keySignatureOf('1 = G')
  it('places notes on the staff and prints only needed accidentals', () => {
    expect(spell(60, g)).toEqual({ step: 28, accidental: null })
    expect(spell(66, g)).toEqual({ step: 31, accidental: null }) // F♯4 is in G major
    expect(spell(65, g)).toEqual({ step: 31, accidental: '♮' })
    expect(spell(61, g)).toEqual({ step: 28, accidental: '♯' })
  })
  it('uses flats in flat keys', () => {
    const f = keySignatureOf('1 = F')
    expect(spell(70, f)).toEqual({ step: 34, accidental: null })
    expect(spell(63, f)).toEqual({ step: 30, accidental: '♭' })
  })
})

describe('notation helpers', () => {
  it('maps lengths to note values', () => {
    expect(noteValue(4)).toEqual({ value: 'w', dots: 0 })
    expect(noteValue(1.5)).toEqual({ value: 'q', dots: 1 })
    expect(noteValue(0.5)).toEqual({ value: '8', dots: 0 })
    expect(noteValue(0.25)).toEqual({ value: '16', dots: 0 })
  })
  it('puts hands on their staves unless far out of range', () => {
    expect(staffFor(52, 'left')).toBe('bass')
    expect(staffFor(72, 'left')).toBe('treble')
    expect(staffFor(59, 'right')).toBe('treble')
    expect(staffFor(55, 'right')).toBe('bass')
    expect(staffFor(48, 'right')).toBe('bass')
    expect(staffFor(59)).toBe('bass')
  })
  it('writes key signature positions per staff', () => {
    expect(keySignatureSteps({ type: 'sharp', count: 1 }, 'treble')).toEqual([38])
    expect(keySignatureSteps({ type: 'sharp', count: 1 }, 'bass')).toEqual([24])
  })
})
