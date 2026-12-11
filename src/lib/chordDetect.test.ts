import { describe, expect, it } from 'vitest'
import { describeHeld, detectChord, jianpuOf } from './chordDetect'

describe('chord detection for free play', () => {
  it('names triads, sevenths and inversions', () => {
    expect(detectChord([60, 64, 67])).toMatchObject({ name: 'C', inversion: '原位' })
    expect(detectChord([60, 64, 67, 71])).toMatchObject({ name: 'Cmaj7', quality: '大七和弦' })
    expect(detectChord([64, 67, 72])).toMatchObject({ name: 'C/E', inversion: '第一转位' })
    expect(detectChord([55, 60, 64])).toMatchObject({ name: 'C/G', inversion: '第二转位' })
    expect(detectChord([57, 60, 64])).toMatchObject({ name: 'Am' })
    expect(detectChord([62, 65, 69, 72])).toMatchObject({ name: 'Dm7' })
    expect(detectChord([55, 59, 62, 65])).toMatchObject({ name: 'G7' })
    expect(detectChord([59, 62, 65])).toMatchObject({ name: 'Bdim' })
  })

  it('prefers the bass as root when two names fit', () => {
    expect(detectChord([57, 60, 64, 67])?.name).toBe('Am7')
    expect(detectChord([60, 64, 67, 69])?.name).toBe('C6')
  })

  it('describes intervals and single notes', () => {
    expect(describeHeld([])).toEqual({ kind: 'none' })
    expect(describeHeld([60])).toEqual({ kind: 'note', notes: [60] })
    expect(describeHeld([60, 67])).toMatchObject({ kind: 'interval', name: '纯五度' })
    expect(describeHeld([60, 76])).toMatchObject({ kind: 'interval', name: '复大三度' })
    expect(describeHeld([60, 61, 62])).toEqual({ kind: 'note', notes: [60, 61, 62] })
    expect(jianpuOf(67)).toBe('5')
    expect(jianpuOf(66, 7)).toBe('7')
  })
})
