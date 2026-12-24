import { noteName, type PracticeStep, type ScoreNote, type Song } from '../types'
import { ARTISTS, LEVELS, MINOR, PROGRESSION_TITLES, STORED_KEY_PATTERN, TAGS, storedKey } from '../data/stored'
import { detectChord, jianpuOf, pitchName, type ChordQuality } from './chordDetect'

/** Music theory for the theory page: keys, scales, diatonic chords, progressions, intervals. */

export type KeyMode = 'major' | 'minor'
export type MusicKey = { tonic: number; mode: KeyMode }

const SHARP_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
const FLAT_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B']
/** Keys that are written with flats */
const FLAT_MAJORS = new Set([5, 10, 3, 8, 1, 6])
const FLAT_MINORS = new Set([2, 7, 0, 5, 10, 3])

export const usesFlats = (key: MusicKey) => (key.mode === 'major' ? FLAT_MAJORS : FLAT_MINORS).has(((key.tonic % 12) + 12) % 12)
export const spellPc = (pc: number, key?: MusicKey) => (key && usesFlats(key) ? FLAT_NAMES : SHARP_NAMES)[((pc % 12) + 12) % 12]
/** The key as the library stores it ("E♭ 大调"); i18n/display.ts `keyText` is what the page shows. */
export const keyName = (key: MusicKey) => storedKey(spellPc(key.tonic, key), key.mode === 'minor')

export type ScaleKind = 'major' | 'dorian' | 'phrygian' | 'lydian' | 'mixolydian' | 'minor' | 'locrian' | 'harmonic' | 'melodic' | 'pentatonic' | 'minorPentatonic' | 'blues'
export const SCALES: Record<ScaleKind, { steps: number[] }> = {
  major: { steps: [0, 2, 4, 5, 7, 9, 11] },
  dorian: { steps: [0, 2, 3, 5, 7, 9, 10] },
  phrygian: { steps: [0, 1, 3, 5, 7, 8, 10] },
  lydian: { steps: [0, 2, 4, 6, 7, 9, 11] },
  mixolydian: { steps: [0, 2, 4, 5, 7, 9, 10] },
  minor: { steps: [0, 2, 3, 5, 7, 8, 10] },
  locrian: { steps: [0, 1, 3, 5, 6, 8, 10] },
  harmonic: { steps: [0, 2, 3, 5, 7, 8, 11] },
  melodic: { steps: [0, 2, 3, 5, 7, 9, 11] },
  pentatonic: { steps: [0, 2, 4, 7, 9] },
  minorPentatonic: { steps: [0, 3, 5, 7, 10] },
  blues: { steps: [0, 3, 5, 6, 7, 10] },
}

/** Scale notes from a tonic near C4, plus the octave. */
export function scaleNotes(tonic: number, kind: ScaleKind, base = 60) {
  const root = base + (((tonic % 12) + 12) % 12)
  return [...SCALES[kind].steps.map((step) => root + step), root + 12]
}

type Triad = 'major' | 'minor' | 'dim' | 'aug'
type Quality = { suffix: string; id: Triad; roman: (numeral: string) => string; intervals: number[] }
const TRIAD: Record<string, Quality> = {
  '0,4,7': { suffix: '', id: 'major', roman: (n) => n, intervals: [0, 4, 7] },
  '0,3,7': { suffix: 'm', id: 'minor', roman: (n) => n.toLowerCase(), intervals: [0, 3, 7] },
  '0,3,6': { suffix: 'dim', id: 'dim', roman: (n) => `${n.toLowerCase()}°`, intervals: [0, 3, 6] },
  '0,4,8': { suffix: 'aug', id: 'aug', roman: (n) => `${n}+`, intervals: [0, 4, 8] },
}
const SEVENTH: Record<string, string> = { '0,4,7,11': 'maj7', '0,4,7,10': '7', '0,3,7,10': 'm7', '0,3,6,10': 'm7♭5', '0,3,7,11': 'mMaj7', '0,3,6,9': 'dim7', '0,4,8,11': 'augMaj7' }
const NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII']

export type DiatonicChord = { degree: number; roman: string; name: string; quality: Triad; notes: number[]; seventh: string; seventhNotes: number[] }

/** The seven chords built on each degree of a major or natural-minor key (triads and sevenths). */
export function diatonicChords(key: MusicKey, base = 60): DiatonicChord[] {
  const steps = SCALES[key.mode === 'major' ? 'major' : 'minor'].steps
  const root = ((key.tonic % 12) + 12) % 12
  return steps.map((_, degree) => {
    const pick = (offset: number) => {
      const index = degree + offset
      return steps[index % 7] + 12 * Math.floor(index / 7)
    }
    const tones = [0, 2, 4, 6].map(pick)
    const intervals = tones.map((tone) => tone - tones[0])
    const triad = TRIAD[intervals.slice(0, 3).join(',')]
    const seventhSuffix = SEVENTH[intervals.join(',')] ?? ''
    const chordRoot = (root + tones[0]) % 12
    const notes = tones.slice(0, 3).map((tone) => base + root + tone)
    return {
      degree: degree + 1,
      roman: triad.roman(NUMERALS[degree]),
      name: `${spellPc(chordRoot, key)}${triad.suffix}`,
      quality: triad.id,
      notes,
      seventh: `${spellPc(chordRoot, key)}${seventhSuffix}`,
      seventhNotes: tones.map((tone) => base + root + tone),
    }
  })
}

const qualityOfSymbol = (symbol: string) => (symbol.includes('dim') || symbol.includes('♭5') ? 'dim'
  : symbol.includes('aug') ? 'aug'
    : /^[A-G][♯♭#b]?m(?!aj|Maj)/.test(symbol) ? 'minor' : 'major')

/** What a chord does in its key: `other` for the diatonic chords without a leading role, `outside` when it is not in the key */
export type ChordFunction = 'tonic' | 'dominant' | 'subdominant' | 'leading' | 'other' | 'outside'

/** Roman-numeral degree of a detected chord in a key ("V", "ii", "♭VII"), whether it belongs to the key, and its function. */
export function degreeOf(chordRoot: number, symbol: string, key: MusicKey) {
  const interval = (((chordRoot - key.tonic) % 12) + 12) % 12
  const scale = SCALES[key.mode === 'major' ? 'major' : 'minor'].steps
  const index = scale.indexOf(interval)
  const quality = qualityOfSymbol(symbol)
  let numeral = index >= 0 ? NUMERALS[index] : (() => {
    const above = scale.indexOf((interval + 1) % 12)
    return above >= 0 ? `♭${NUMERALS[above]}` : `♯${NUMERALS[scale.indexOf((interval + 11) % 12)]}`
  })()
  if (quality === 'minor' || quality === 'dim') numeral = numeral.toLowerCase()
  if (quality === 'dim') numeral += '°'
  if (quality === 'aug') numeral += '+'
  const expected = index >= 0 ? diatonicChords(key)[index] : null
  const diatonic = Boolean(expected && expected.quality === quality)
  const fn: ChordFunction = !diatonic ? 'outside' : index === 0 ? 'tonic' : index === 4 ? 'dominant' : index === 3 ? 'subdominant' : index === 6 ? 'leading' : 'other'
  return { roman: numeral, diatonic, function: fn }
}

/** The 12 keys around the circle of fifths (C at the top, sharps clockwise). */
export const CIRCLE = Array.from({ length: 12 }, (_, step) => {
  const major = (step * 7) % 12
  const minor = (major + 9) % 12
  const accidentals = step <= 6 ? step : step - 12
  return { major, minor, accidentals }
})

export type Progression = { id: string; numerals: string[] }
export const PROGRESSIONS: Progression[] = [
  { id: 'pop', numerals: ['I', 'V', 'vi', 'IV'] },
  { id: 'fifties', numerals: ['I', 'vi', 'IV', 'V'] },
  { id: 'sad', numerals: ['vi', 'IV', 'I', 'V'] },
  { id: 'jazz', numerals: ['ii', 'V', 'I', 'I'] },
  { id: 'canon', numerals: ['I', 'V', 'vi', 'iii', 'IV', 'I', 'IV', 'V'] },
  { id: 'blues', numerals: ['I', 'I', 'I', 'I', 'IV', 'IV', 'I', 'I', 'V', 'IV', 'I', 'V'] },
]

/** Chords of a progression in a major key (numerals map onto the diatonic triads). */
export function progressionChords(progression: Progression, tonic: number) {
  const chords = diatonicChords({ tonic, mode: 'major' }, 48)
  return progression.numerals.map((numeral) => {
    const degree = NUMERALS.indexOf(numeral.replace('°', '').toUpperCase())
    return chords[degree]
  })
}

/** A practice song for a progression: left-hand triad, right-hand chord tone on top, one bar per chord. */
export function progressionSong(progression: Progression, tonic: number): Song {
  const key: MusicKey = { tonic, mode: 'major' }
  const chords = progressionChords(progression, tonic)
  const score: ScoreNote[] = []
  const steps: PracticeStep[] = chords.map((chord, index) => {
    const beat = index * 4
    const top = chord.notes[0] + 12
    chord.notes.forEach((midi) => score.push({ beat, duration: 4, midi, hand: 'left' }))
    score.push({ beat, duration: 4, midi: top + 12, hand: 'right', melody: true })
    return { id: `pg-${index}`, notes: [...chord.notes, top + 12], label: chord.name, numeral: progression.numerals[index], beat, duration: 4, hand: 'both', chord: chord.name }
  })
  return {
    id: `theory-${progression.id}-${tonic}`,
    title: `${PROGRESSION_TITLES[progression.id]} ${progression.numerals.join('–')}（${keyName(key)}）`,
    artist: ARTISTS.progression,
    key: keyName(key),
    jianpuKey: `1 = ${spellPc(tonic, key)}`,
    bpm: 72,
    meter: 4,
    level: LEVELS.progression,
    difficulty: 2,
    source: 'midi',
    tags: [TAGS.theory, TAGS.progression],
    steps,
    score,
  }
}

/** Chord symbols used in a song with how often each appears (from chord marks, else detected from the notes). */
export function songChords(song: Song) {
  const counts = new Map<string, { count: number; notes: number[] }>()
  song.steps.forEach((step) => {
    const symbol = step.chord ?? (step.notes.length >= 3 ? detectChord(step.notes)?.name : undefined)
    if (!symbol) return
    const entry = counts.get(symbol) ?? { count: 0, notes: step.notes }
    entry.count += 1
    counts.set(symbol, entry)
  })
  return Array.from(counts.entries()).sort((a, b) => b[1].count - a[1].count).map(([symbol, entry]) => ({ symbol, ...entry }))
}

/** Key of a song as a MusicKey, from labels like "G 大调" / "E 小调". */
export function songKey(song: Song): MusicKey | null {
  const match = STORED_KEY_PATTERN.exec(song.key)
  if (!match) return null
  const letters: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
  const accidental = match[2] === '#' || match[2] === '♯' ? 1 : match[2] ? -1 : 0
  return { tonic: (letters[match[1]] + accidental + 12) % 12, mode: match[3] === MINOR ? 'minor' : 'major' }
}

export const describeNotes = (notes: number[], key?: MusicKey) => notes.map((note) => `${spellPc(note % 12, key)}${Math.floor(note / 12) - 1}`).join(' ')
export const jianpuInKey = (note: number, key: MusicKey) => jianpuOf(note, key.mode === 'major' ? key.tonic : (key.tonic + 3) % 12)
export { noteName, pitchName }

/* ---- ear training ---- */

/** `answer` and `options` are ids: semitones of the interval, or a chord quality */
export type EarQuestion<T extends string | number = string | number> = { notes: number[]; answer: T; options: T[]; harmonic: boolean }
export const CHORD_QUALITIES: { id: ChordQuality; intervals: number[] }[] = [
  { id: 'major', intervals: [0, 4, 7] },
  { id: 'minor', intervals: [0, 3, 7] },
  { id: 'dim', intervals: [0, 3, 6] },
  { id: 'aug', intervals: [0, 4, 8] },
  { id: 'maj7', intervals: [0, 4, 7, 11] },
  { id: 'dom7', intervals: [0, 4, 7, 10] },
  { id: 'm7', intervals: [0, 3, 7, 10] },
]

/** A random interval question (within an octave) using the given interval sizes. */
export function intervalQuestion(sizes: number[], random = Math.random): EarQuestion<number> {
  const size = sizes[Math.floor(random() * sizes.length)]
  const root = 55 + Math.floor(random() * 12)
  return { notes: [root, root + size], answer: size, options: [...sizes], harmonic: random() < 0.3 }
}

/** A random chord-quality question. */
export function chordQuestion(qualities: string[], random = Math.random): EarQuestion<ChordQuality> {
  const pool = CHORD_QUALITIES.filter((quality) => qualities.includes(quality.id))
  const quality = pool[Math.floor(random() * pool.length)]
  const root = 52 + Math.floor(random() * 12)
  return { notes: quality.intervals.map((interval) => root + interval), answer: quality.id, options: pool.map((item) => item.id), harmonic: true }
}
