/**
 * App settings kept in this browser (localStorage). Every field has a default,
 * so older or partial stored values always load.
 */

import { ADVANCE_CHOICES, type AdvanceChoice } from './ribbonLayout'

export type ThemeChoice = 'system' | 'light' | 'dark'
/** 49/61/76/88 keys, or fit the keyboard to each song's range */
export type KeyboardSize = 49 | 61 | 76 | 88 | 'fit'
export type VelocityCurve = 'soft' | 'normal' | 'hard' | 'fixed'

export type DeviceConfig = {
  keys: KeyboardSize
  /** semitones added to every incoming MIDI note */
  transpose: number
  velocityCurve: VelocityCurve
  /** measured delay between hearing and playing, subtracted when judging timing */
  latencyMs: number
  /** C16 pad 1 note */
  c16Base: number
}

export type Settings = {
  theme: ThemeChoice
  startPage: '/' | '/practice' | '/library'
  /** default rhythm for songs opened the first time */
  defaultRhythm: 'wait' | 'rhythm' | 'step'
  countInBars: 0 | 1 | 2
  /** how the practice score ribbon follows the music (谱面推进) */
  scoreAdvance: AdvanceChoice
  metronome: boolean
  metronomeVolume: number
  computerKeyboard: boolean
  density: 'comfortable' | 'compact'
  groupVersions: boolean
  devices: { piano: DeviceConfig; c16: DeviceConfig }
}

export const defaultDevice = (kind: 'piano' | 'c16'): DeviceConfig => ({
  keys: 49, transpose: 0, velocityCurve: 'normal', latencyMs: 0, c16Base: kind === 'c16' ? 60 : 60,
})

export const defaultSettings: Settings = {
  theme: 'system',
  startPage: '/',
  defaultRhythm: 'wait',
  countInBars: 1,
  scoreAdvance: 'auto',
  metronome: true,
  metronomeVolume: 0.6,
  computerKeyboard: false,
  density: 'comfortable',
  groupVersions: true,
  devices: { piano: defaultDevice('piano'), c16: defaultDevice('c16') },
}

const pick = <T,>(value: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(value as T) ? value as T : fallback)
const clampNumber = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback

function parseDevice(value: unknown, kind: 'piano' | 'c16'): DeviceConfig {
  const raw = (value && typeof value === 'object' ? value : {}) as Partial<DeviceConfig>
  const base = defaultDevice(kind)
  return {
    keys: pick(raw.keys, [49, 61, 76, 88, 'fit'] as const, base.keys),
    transpose: Math.round(clampNumber(raw.transpose, -24, 24, base.transpose)),
    velocityCurve: pick(raw.velocityCurve, ['soft', 'normal', 'hard', 'fixed'] as const, base.velocityCurve),
    latencyMs: Math.round(clampNumber(raw.latencyMs, -300, 300, base.latencyMs)),
    c16Base: Math.round(clampNumber(raw.c16Base, 24, 96, base.c16Base)),
  }
}

export function parseSettings(text: string | null): Settings {
  let raw: Partial<Settings> = {}
  try { raw = text ? JSON.parse(text) as Partial<Settings> : {} } catch { raw = {} }
  if (!raw || typeof raw !== 'object') raw = {}
  const devices = (raw.devices ?? {}) as Partial<Settings['devices']>
  return {
    theme: pick(raw.theme, ['system', 'light', 'dark'] as const, defaultSettings.theme),
    startPage: pick(raw.startPage, ['/', '/practice', '/library'] as const, defaultSettings.startPage),
    defaultRhythm: pick(raw.defaultRhythm, ['wait', 'rhythm', 'step'] as const, defaultSettings.defaultRhythm),
    countInBars: pick(raw.countInBars, [0, 1, 2] as const, defaultSettings.countInBars),
    scoreAdvance: pick(raw.scoreAdvance, ADVANCE_CHOICES, defaultSettings.scoreAdvance),
    metronome: typeof raw.metronome === 'boolean' ? raw.metronome : defaultSettings.metronome,
    metronomeVolume: clampNumber(raw.metronomeVolume, 0, 1, defaultSettings.metronomeVolume),
    computerKeyboard: raw.computerKeyboard === true,
    density: pick(raw.density, ['comfortable', 'compact'] as const, defaultSettings.density),
    groupVersions: typeof raw.groupVersions === 'boolean' ? raw.groupVersions : defaultSettings.groupVersions,
    devices: { piano: parseDevice(devices.piano, 'piano'), c16: parseDevice(devices.c16, 'c16') },
  }
}

/** Key range for a keyboard size; `fit` spans the song (whole octaves, at least 49 keys, within 88). */
export function keyboardRange(size: KeyboardSize, songNotes: number[] = []): [number, number] {
  switch (size) {
    case 61: return [36, 96]
    case 76: return [28, 103]
    case 88: return [21, 108]
    case 'fit': {
      if (!songNotes.length) return [36, 84]
      let low = Math.floor(Math.min(...songNotes) / 12) * 12
      let high = Math.ceil((Math.max(...songNotes) + 1) / 12) * 12
      // grow evenly around the song until the keyboard has 49 keys
      let downward = true
      while (high - low < 48) {
        if (downward && low - 12 >= 21) low -= 12
        else high += 12
        downward = !downward
      }
      return [Math.max(21, low), Math.min(108, high)]
    }
    default: return [36, 84]
  }
}

/** Velocity (1–127) after the device's response curve. */
export function applyVelocityCurve(velocity: number, curve: VelocityCurve) {
  const v = Math.min(127, Math.max(1, velocity)) / 127
  const shaped = curve === 'fixed' ? 0.75 : curve === 'soft' ? Math.sqrt(v) : curve === 'hard' ? v * v : v
  return Math.max(1, Math.round(shaped * 127))
}

/** Mean offset (ms) of taps against the beats they answer; null when too few taps. */
export function measureLatency(beatTimes: number[], tapTimes: number[]) {
  const offsets = tapTimes.map((tap) => {
    const nearest = beatTimes.reduce((best, beat) => (Math.abs(beat - tap) < Math.abs(best - tap) ? beat : best), Infinity)
    return (tap - nearest) * 1000
  }).filter((offset) => Math.abs(offset) < 400)
  if (offsets.length < 3) return null
  return Math.round(offsets.reduce((sum, value) => sum + value, 0) / offsets.length)
}

/** Computer keyboard as piano: A W S E D F T G Y H U J K O L P = C4 … E5 (Z / X shift octaves). */
export const KEYBOARD_PIANO: Record<string, number> = {
  a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7, y: 8, h: 9, u: 10, j: 11, k: 12, o: 13, l: 14, p: 15, ';': 16,
}
