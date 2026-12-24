// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../components/Toaster'
import { SettingsProvider } from '../context/SettingsContext'
import { StudioProvider } from '../context/StudioContext'
import type { PracticeSession, ScoreNote, Song } from '../types'
import { PracticePage } from './PracticePage'

/*
 * Plays the real practice page on a fake clock: computer-keyboard, on-screen and
 * MIDI notes go in, the counters on the page and the stored sessions come out.
 */
const { clock, stage } = vi.hoisted(() => ({ clock: { now: 0 }, stage: { press: (note: number) => { void note } } }))
vi.mock('../lib/audio', () => ({
  audioTime: () => clock.now, playTone: () => () => undefined, playClick: () => undefined, playDrum: () => undefined,
  preloadPiano: () => Promise.resolve(), setMasterVolume: () => undefined, setClickVolume: () => undefined,
}))
vi.mock('../components/InstrumentStage', () => ({
  InstrumentStage: ({ onNote }: { onNote: (note: number) => void }) => { stage.press = onNote; return null },
}))
vi.mock('../components/ScoreRibbon', () => ({ ScoreRibbon: () => null }))

const KEYS: Record<number, string> = { 60: 'a', 62: 's', 64: 'd', 65: 'f', 67: 'g', 69: 'h', 71: 'j', 72: 'k' }
const BEAT = 1000 // 60 BPM

/** One entry per beat: right-hand notes, optionally left-hand notes. */
function makeSong(beats: { right?: number[]; left?: number[] }[], length = 1): Song {
  const score: ScoreNote[] = beats.flatMap(({ right = [], left = [] }, beat) => [
    ...right.map((midi) => ({ beat, duration: length, midi, hand: 'right' as const })),
    ...left.map((midi) => ({ beat, duration: length, midi, hand: 'left' as const })),
  ])
  return {
    id: 'test-song', title: 'Test', artist: 'Test', key: 'C 大调', bpm: 60, level: '', difficulty: 1, source: 'midi', score,
    steps: beats.map(({ right = [], left = [] }, beat) => ({ id: `s${beat}`, beat, duration: length, notes: [...left, ...right], label: 'x', numeral: '1', hand: 'both' as const })),
  } as Song
}

let root: Root
let host: HTMLElement
let midiInput: { id: string; name: string; state: string; onmidimessage: ((event: { data: number[] }) => void) | null }

const run = async (ms: number) => {
  for (let passed = 0; passed < ms; passed += 10) {
    clock.now += 0.01
    await act(async () => { await vi.advanceTimersByTimeAsync(10) })
  }
}
const key = (type: 'keydown' | 'keyup', value: string) => act(async () => { window.dispatchEvent(new KeyboardEvent(type, { key: value })) })
const down = (note: number) => key('keydown', KEYS[note])
const up = (note: number) => key('keyup', KEYS[note])
const play = async (...notes: number[]) => {
  for (const note of notes) await down(note)
  for (const note of notes) await up(note)
}
const button = async (selector: string) => act(async () => { host.querySelector<HTMLButtonElement>(selector)!.click() })
const toggle = () => button('.practice-start')
/** What the page shows: hit, "miss / wrong", accuracy, streak */
const shown = () => {
  const [hit, errors] = Array.from(host.querySelectorAll('.feedback-stat strong'), (item) => item.textContent)
  return { hit, errors, accuracy: host.querySelector('.feedback-metric strong')?.textContent, streak: host.querySelector('.feedback-metric span')?.textContent?.match(/\d+/)?.[0] }
}
const sessions = () => JSON.parse(localStorage.getItem('motiflab-sessions') ?? '[]') as PracticeSession[]

async function open(song: Song, query: string, settings: object = {}) {
  localStorage.setItem('motiflab-songs', JSON.stringify([song]))
  localStorage.setItem('motiflab-settings', JSON.stringify({ computerKeyboard: true, countInBars: 0, ...settings }))
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[`/practice/${song.id}?${query}`]}>
        <SettingsProvider><ToastProvider><StudioProvider>
          <Routes><Route path="practice/:songId" element={<PracticePage />} /></Routes>
        </StudioProvider></ToastProvider></SettingsProvider>
      </MemoryRouter>,
    )
  })
  await run(50)
}

beforeEach(() => {
  vi.useFakeTimers()
  // newer Node versions define their own unusable localStorage, which hides jsdom's
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (name: string) => store.get(name) ?? null,
    setItem: (name: string, value: string) => { store.set(name, value) },
    removeItem: (name: string) => { store.delete(name) },
  })
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('fetch', async () => new Response('<html>', { headers: { 'content-type': 'text/html' } }))
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }))
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  midiInput = { id: 'm', name: 'Test piano', state: 'connected', onmidimessage: null }
  Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: async () => ({ inputs: new Map([['m', midiInput]]), onstatechange: null }) })
  Object.defineProperty(navigator, 'permissions', { configurable: true, value: { query: async () => ({ state: 'granted' }) } })
  localStorage.setItem('motiflab-midi-input', JSON.stringify({ id: 'm', name: 'Test piano', auto: true }))
  clock.now = 0
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('wait for me', () => {
  it('counts right and wrong notes and stores the finished run', async () => {
    await open(makeSong([{ right: [60] }, { right: [62] }, { right: [64] }, { right: [65] }]), 'rhythm=wait')
    await toggle()
    await run(1500)
    await play(60)
    expect(shown()).toEqual({ hit: '1', errors: '0 / 0', accuracy: '100%', streak: '1' })
    await run(1500)
    await play(67) // wrong
    expect(shown()).toEqual({ hit: '1', errors: '0 / 1', accuracy: '50%', streak: '0' })
    await play(62)
    await run(1500)
    await play(64)
    await run(1500)
    await play(65)
    expect(shown()).toEqual({ hit: '4', errors: '0 / 1', accuracy: '80%', streak: '3' })
    await run(2000)
    expect(sessions()).toHaveLength(1)
    expect(sessions()[0]).toMatchObject({ hit: 4, miss: 0, wrong: 1, accuracy: 0.8, completed: true, version: 'score' })
  })

  it('counts each chord note once, however often it is pressed', async () => {
    await open(makeSong([{ right: [60, 64, 67] }, { right: [62] }]), 'rhythm=wait')
    await toggle()
    await run(1000)
    await play(60)
    await play(60)
    await play(60)
    expect(shown()).toMatchObject({ hit: '1', errors: '0 / 0', streak: '1' })
    await play(64, 67)
    expect(shown()).toMatchObject({ hit: '3', errors: '0 / 0' })
  })

  it('counts a repeated note once per time it is written', async () => {
    await open(makeSong([{ right: [60] }, { right: [60] }, { right: [60] }]), 'rhythm=wait')
    await toggle()
    await run(500)
    await down(60)
    await run(1500) // held into the next note: not played again
    expect(shown()).toMatchObject({ hit: '1', errors: '0 / 0' })
    await up(60)
    await play(60)
    await run(1500)
    await play(60)
    expect(shown()).toMatchObject({ hit: '3', errors: '0 / 0' })
  })

  it('stores a paused run and counts from zero after resuming', async () => {
    await open(makeSong([{ right: [60] }, { right: [62] }, { right: [64] }]), 'rhythm=wait')
    await toggle()
    await run(3000)
    await play(60)
    await run(3000)
    await toggle()
    expect(sessions()).toHaveLength(1)
    expect(sessions()[0]).toMatchObject({ hit: 1, miss: 0, wrong: 0, completed: false })
    await toggle()
    expect(shown()).toMatchObject({ hit: '0', errors: '0 / 0' })
    await run(3000)
    await play(62)
    await run(3000)
    await play(64)
    await run(2000)
    expect(sessions()).toHaveLength(2)
    expect(sessions()[1]).toMatchObject({ hit: 2, miss: 0, wrong: 0, completed: true })
  })

  it('asks only for the chosen hand', async () => {
    await open(makeSong([{ right: [67], left: [60] }, { right: [69], left: [62] }]), 'rhythm=wait&mode=chords')
    await toggle()
    await run(3000)
    await play(60)
    await run(3000)
    await play(62)
    await run(2000)
    expect(sessions()[0]).toMatchObject({ hit: 2, miss: 0, wrong: 0, completed: true })
  })

  it('keeps counting through loop passes and stores one run', async () => {
    await open(makeSong(Array.from({ length: 8 }, (_, index) => ({ right: [index % 2 ? 62 : 60] }))), 'rhythm=wait&loop=1-1')
    await toggle()
    for (let index = 0; index < 6; index += 1) {
      await run(1500)
      await play(index % 2 ? 62 : 60)
    }
    expect(shown()).toMatchObject({ hit: '6', errors: '0 / 0' })
    await toggle()
    expect(sessions()).toHaveLength(1)
    expect(sessions()[0]).toMatchObject({ hit: 6, miss: 0, wrong: 0, completed: false, loop: true })
  })

  it('takes on-screen and MIDI notes', async () => {
    await open(makeSong([{ right: [60] }, { right: [62] }, { right: [64] }]), 'rhythm=wait')
    await toggle()
    await run(1500)
    await act(async () => stage.press(60))
    expect(shown()).toMatchObject({ hit: '1', errors: '0 / 0' })
    await run(1500)
    await act(async () => midiInput.onmidimessage?.({ data: [0x90, 62, 90] }))
    await act(async () => midiInput.onmidimessage?.({ data: [0x80, 62, 0] }))
    expect(shown()).toMatchObject({ hit: '2', errors: '0 / 0' })
    await act(async () => midiInput.onmidimessage?.({ data: [0x90, 71, 90] }))
    expect(shown()).toMatchObject({ hit: '2', errors: '0 / 1' })
  })
})

describe('in time', () => {
  it('counts right, wrong and missed notes and stores the finished run', async () => {
    await open(makeSong([{ right: [60] }, { right: [62] }, { right: [64] }, { right: [65] }, { right: [67] }]), 'rhythm=rhythm', { countInBars: 1 })
    await toggle()
    await run(4 * BEAT + 120)
    await play(60)
    expect(shown()).toEqual({ hit: '1', errors: '0 / 0', accuracy: '100%', streak: '1' })
    await run(BEAT)
    await play(62)
    await run(BEAT) // 64: a wrong key instead, so the written note is missed too
    await play(71)
    await run(BEAT) // 65 is left out
    await run(BEAT)
    await play(67)
    await run(2000)
    expect(shown()).toEqual({ hit: '3', errors: '2 / 1', accuracy: '50%', streak: '1' })
    expect(sessions()).toHaveLength(1)
    expect(sessions()[0]).toMatchObject({ hit: 3, miss: 2, wrong: 1, accuracy: 0.5, completed: true })
    expect(Math.abs(sessions()[0].avgOffsetMs!)).toBeLessThan(40)
  })

  it('counts the played and the missing notes of a chord', async () => {
    await open(makeSong([{ right: [60, 64, 67] }, { right: [62] }]), 'rhythm=rhythm', { countInBars: 1 })
    await toggle()
    await run(4 * BEAT + 120)
    await play(60, 64)
    await run(600)
    expect(shown()).toMatchObject({ hit: '2', errors: '1 / 0' })
  })

  it('stores a paused run', async () => {
    await open(makeSong(Array.from({ length: 8 }, () => ({ right: [60] }))), 'rhythm=rhythm', { countInBars: 1 })
    await toggle()
    await run(4 * BEAT + 120)
    await play(60)
    await run(BEAT)
    await play(60)
    await run(BEAT + 500) // one missed
    await toggle()
    expect(sessions()).toHaveLength(1)
    expect(sessions()[0]).toMatchObject({ hit: 2, miss: 1, wrong: 0, completed: false })
  })

  it('judges the short last note of every loop pass', async () => {
    await open(makeSong(Array.from({ length: 4 }, () => ({ right: [60] })), 0.25), 'rhythm=rhythm&loop=1-1')
    await toggle()
    await run(2 * (3 * BEAT + 500) + 200)
    await toggle()
    expect(sessions()[0]).toMatchObject({ hit: 0, miss: 8, wrong: 0 })
  })

  it('does not call a note missed before a slow device could deliver it', async () => {
    const settings = { countInBars: 1, devices: { piano: { latencyMs: 300 } } }
    await open(makeSong([{ right: [60] }, { right: [62] }]), 'rhythm=rhythm', settings)
    await toggle()
    await run(4 * BEAT + 120 + 320)
    await play(60)
    expect(shown()).toMatchObject({ hit: '1', errors: '0 / 0' })
  })
})

describe('step by step', () => {
  it('still counts one hit per position', async () => {
    await open(makeSong([{ right: [60, 64] }, { right: [62] }]), 'rhythm=step')
    await toggle()
    await run(3000)
    await play(60, 64)
    expect(shown()).toMatchObject({ hit: '1', errors: '0 / 0' })
    await run(3000)
    await play(67)
    await play(62)
    await run(500)
    expect(sessions()).toHaveLength(1)
    expect(sessions()[0]).toMatchObject({ hit: 2, miss: 0, wrong: 1, completed: true, version: 'sequence' })
  })
})
