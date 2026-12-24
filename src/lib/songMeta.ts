import type { PracticeStep, Song } from '../types'
import { COPY_ARTIST_SUFFIX, KEY_PATTERN, MINOR_PATTERN, copyTitle, storedKey } from '../data/stored'
import { jianpuOf } from './chordDetect'

/** Editing song metadata from the library drawer. */

const TONICS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']
const MINOR_TONICS = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B']

export type KeyOption = { label: string; tonic: number; minor: boolean }

/** The 24 keys as the library writes them: "G 大调", "E 小调". */
export const keyOptions: KeyOption[] = [
  ...TONICS.map((name, tonic) => ({ label: storedKey(name, false), tonic, minor: false })),
  ...MINOR_TONICS.map((name, tonic) => ({ label: storedKey(name, true), tonic, minor: true })),
]

const LETTER_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

/** Parse "G 大调", "E♭ 小调", "F# major"; null for placeholders such as "调性待校对". */
export function parseKey(label: string | undefined): KeyOption | null {
  const match = KEY_PATTERN.exec(label ?? '')
  if (!match || !match[3]) return null
  const accidental = match[2] === '#' || match[2] === '♯' ? 1 : match[2] ? -1 : 0
  const tonic = (LETTER_PC[match[1].toUpperCase()] + accidental + 12) % 12
  const minor = MINOR_PATTERN.test(match[3])
  return keyOptions.find((option) => option.tonic === tonic && option.minor === minor) ?? null
}

/** Pitch class of jianpu "1": the tonic, or the relative major's tonic for minor keys. */
export const doPitchClass = (key: KeyOption) => (key.minor ? (key.tonic + 3) % 12 : key.tonic)

/** "1 = E♭" for a key. */
export const jianpuLabel = (key: KeyOption) => `1 = ${TONICS[doPitchClass(key)]}`

const JIANPU = /^[♯♭]?[1-7](\s*·\s*[♯♭]?[1-7])*$/

/**
 * Re-number the jianpu row for a new key. Steps written as degrees are
 * recomputed (chords degree by degree, single numerals from the melody or top
 * note); steps showing a chord symbol or Roman numeral are left as they are.
 */
export function renumberSteps(steps: PracticeStep[], doPc: number): PracticeStep[] {
  return steps.map((step) => {
    if (!JIANPU.test(step.numeral.trim()) || !step.notes.length) return step
    const sorted = [...step.notes].sort((a, b) => a - b)
    const numeral = step.numeral.includes('·')
      ? sorted.map((note) => jianpuOf(note, doPc)).join(' · ')
      : jianpuOf(sorted.at(-1)!, doPc)
    return numeral === step.numeral ? step : { ...step, numeral }
  })
}

export type SongEdit = Partial<Pick<Song, 'title' | 'artist' | 'key' | 'meter' | 'bpm' | 'difficulty' | 'tags' | 'notes'>>

/** Apply a metadata edit; a new key also updates the jianpu label and numerals. */
export function applySongEdit(song: Song, edit: SongEdit): Song {
  const next: Song = { ...song, ...edit }
  if (edit.title !== undefined) next.title = edit.title.trim() || song.title
  if (edit.bpm !== undefined) next.bpm = Math.round(Math.min(300, Math.max(20, edit.bpm || song.bpm)))
  if (edit.meter !== undefined) next.meter = Math.round(Math.min(12, Math.max(1, edit.meter || 4)))
  if (edit.difficulty !== undefined) next.difficulty = edit.difficulty ? Math.round(Math.min(5, Math.max(1, edit.difficulty))) : undefined
  if (edit.key !== undefined && edit.key !== song.key) {
    const key = parseKey(edit.key)
    if (key) {
      next.jianpuKey = jianpuLabel(key)
      next.steps = renumberSteps(song.steps, doPitchClass(key))
    }
  }
  return next
}

/** A copy with a new id, ready to save as a separate library entry. */
export function duplicateSong(song: Song, id: string, existingTitles: string[], now = new Date().toISOString()): Song {
  let title = copyTitle(song.title)
  let index = 2
  while (existingTitles.includes(title)) title = copyTitle(song.title, index++)
  // a copy of a built-in lesson becomes your own song
  const source = song.source === 'builtin' ? 'midi' : song.source
  return { ...song, id, title, source, addedAt: now, ...(song.source === 'builtin' ? { artist: `${song.artist}${COPY_ARTIST_SUFFIX}` } : {}) }
}

/** Library file folder of a song's attached score files, from its scoreUrl. */
export function attachedFolder(song: Pick<Song, 'scoreUrl'>) {
  const match = /\/api\/library\/files\/([^/]+)\//.exec(song.scoreUrl ?? '')
  return match ? decodeURIComponent(match[1]) : null
}
