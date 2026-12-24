/** Names what is being held on the keyboard: a chord symbol, its inversion, or an interval. */

const ROOT_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']

/** Chord qualities; their names are in the interface texts (`chords.quality`). */
export type ChordQuality = 'major' | 'minor' | 'dim' | 'aug' | 'sus4' | 'sus2' | 'dom7' | 'maj7' | 'm7' | 'm7b5' | 'dim7' | 'mMaj7' | 'six' | 'm6' | 'sus7' | 'add9' | 'nine' | 'maj9' | 'm9' | 'power'

/** Chord shapes as pitch-class sets above the root; earlier entries win ties. */
const TEMPLATES: [suffix: string, quality: ChordQuality, intervals: number[]][] = [
  ['', 'major', [0, 4, 7]],
  ['m', 'minor', [0, 3, 7]],
  ['dim', 'dim', [0, 3, 6]],
  ['aug', 'aug', [0, 4, 8]],
  ['sus4', 'sus4', [0, 5, 7]],
  ['sus2', 'sus2', [0, 2, 7]],
  ['7', 'dom7', [0, 4, 7, 10]],
  ['maj7', 'maj7', [0, 4, 7, 11]],
  ['m7', 'm7', [0, 3, 7, 10]],
  ['m7♭5', 'm7b5', [0, 3, 6, 10]],
  ['dim7', 'dim7', [0, 3, 6, 9]],
  ['mMaj7', 'mMaj7', [0, 3, 7, 11]],
  ['6', 'six', [0, 4, 7, 9]],
  ['m6', 'm6', [0, 3, 7, 9]],
  ['7sus4', 'sus7', [0, 5, 7, 10]],
  ['add9', 'add9', [0, 2, 4, 7]],
  ['9', 'nine', [0, 2, 4, 7, 10]],
  ['maj9', 'maj9', [0, 2, 4, 7, 11]],
  ['m9', 'm9', [0, 2, 3, 7, 10]],
  // common voicings without the fifth
  ['7', 'dom7', [0, 4, 10]],
  ['maj7', 'maj7', [0, 4, 11]],
  ['m7', 'm7', [0, 3, 10]],
  ['5', 'power', [0, 7]],
]

export type DetectedChord = {
  /** Symbol such as "Cmaj7" or "G/B" */
  name: string
  root: number
  quality: ChordQuality
  /** 0 root position, 1–3 inversions, null for a bass outside the chord shape */
  inversion: number | null
  /** pitch class of the lowest note */
  bass: number
}

export type Detection =
  | { kind: 'chord'; chord: DetectedChord }
  | { kind: 'interval'; semitones: number; notes: number[] }
  | { kind: 'note'; notes: number[] }
  | { kind: 'none' }

export const pitchName = (pitchClass: number) => ROOT_NAMES[((pitchClass % 12) + 12) % 12]

const sameSet = (a: number[], b: number[]) => a.length === b.length && a.every((value) => b.includes(value))

/** Best chord for a set of MIDI notes, or null when the notes form no known shape. */
export function detectChord(notes: number[]): DetectedChord | null {
  const unique = Array.from(new Set(notes)).sort((a, b) => a - b)
  if (unique.length < 2) return null
  const pitchClasses = Array.from(new Set(unique.map((note) => note % 12)))
  if (pitchClasses.length < 2) return null
  const bass = unique[0] % 12
  let best: { root: number; template: number; score: number } | null = null
  pitchClasses.forEach((root) => {
    const intervals = pitchClasses.map((pc) => (pc - root + 12) % 12)
    TEMPLATES.forEach(([, , shape], template) => {
      if (!sameSet(intervals, shape)) return
      // a root in the bass reads most naturally; otherwise the simplest shape wins
      const score = (root === bass ? 100 : 0) - template
      if (!best || score > best.score) best = { root, template, score }
    })
  })
  if (!best) return null
  const { root, template } = best as { root: number; template: number }
  const [suffix, quality, shape] = TEMPLATES[template]
  const bassInterval = (bass - root + 12) % 12
  const third = shape.find((interval) => interval === 3 || interval === 4 || interval === 2 || interval === 5)
  const fifth = shape.find((interval) => interval >= 6 && interval <= 8)
  const seventh = shape.find((interval) => interval === 9 || interval === 10 || interval === 11)
  const inversion = bassInterval === 0 ? 0
    : bassInterval === third ? 1
      : bassInterval === fifth ? 2
        : bassInterval === seventh ? 3 : null
  const name = `${pitchName(root)}${suffix}${bassInterval === 0 ? '' : `/${pitchName(bass)}`}`
  return { name, root, quality, inversion, bass }
}

/** What to show for the keys currently held. */
export function describeHeld(notes: number[]): Detection {
  const unique = Array.from(new Set(notes)).sort((a, b) => a - b)
  if (!unique.length) return { kind: 'none' }
  const chord = detectChord(unique)
  if (chord && Array.from(new Set(unique.map((note) => note % 12))).length >= 3) return { kind: 'chord', chord }
  if (unique.length === 2) return { kind: 'interval', semitones: unique[1] - unique[0], notes: unique }
  if (chord) return { kind: 'chord', chord }
  return { kind: 'note', notes: unique }
}

const DEGREES: Record<number, string> = { 0: '1', 1: '♯1', 2: '2', 3: '♭3', 4: '3', 5: '4', 6: '♯4', 7: '5', 8: '♭6', 9: '6', 10: '♭7', 11: '7' }

/** Jianpu degree of a note for a given "1" pitch class (default C). */
export const jianpuOf = (midi: number, doPitchClass = 0) => DEGREES[((midi - doPitchClass) % 12 + 12) % 12]
