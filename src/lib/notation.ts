/**
 * Small helpers for drawing real staff notation in the score ribbon:
 * key signatures, pitch spelling, staff positions and note values.
 */
import { MINOR_KEY_PATTERN } from '../data/stored'

export type KeySignature = { type: 'sharp' | 'flat' | 'none'; count: number }
export type Staff = 'treble' | 'bass'
export type NoteValue = 'w' | 'h' | 'q' | '8' | '16' | '32'

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B']
const SHARP_ORDER = ['F', 'C', 'G', 'D', 'A', 'E', 'B']
const FLAT_ORDER = ['B', 'E', 'A', 'D', 'G', 'C', 'F']

// pitch class -> [letter index, alteration], spelled with sharps or flats
const SHARP_SPELLING: [number, number][] = [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [3, 0], [3, 1], [4, 0], [4, 1], [5, 0], [5, 1], [6, 0]]
const FLAT_SPELLING: [number, number][] = [[0, 0], [1, -1], [1, 0], [2, -1], [2, 0], [3, 0], [4, -1], [4, 0], [5, -1], [5, 0], [6, -1], [6, 0]]

const MAJOR_KEYS: Record<string, KeySignature> = {
  C: { type: 'none', count: 0 },
  G: { type: 'sharp', count: 1 }, D: { type: 'sharp', count: 2 }, A: { type: 'sharp', count: 3 },
  E: { type: 'sharp', count: 4 }, B: { type: 'sharp', count: 5 }, 'F#': { type: 'sharp', count: 6 }, 'C#': { type: 'sharp', count: 7 },
  F: { type: 'flat', count: 1 }, Bb: { type: 'flat', count: 2 }, Eb: { type: 'flat', count: 3 },
  Ab: { type: 'flat', count: 4 }, Db: { type: 'flat', count: 5 }, Gb: { type: 'flat', count: 6 }, Cb: { type: 'flat', count: 7 },
}
const PC_OF: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
// major key names by pitch class, preferring the commoner spelling
const MAJOR_BY_PC = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']

/**
 * Key signature from a jianpu label ("1 = G") or a key name ("G 大调", "E 小调").
 * Jianpu "1 =" names the major tonic; a minor key uses its relative major.
 */
export function keySignatureOf(...labels: (string | undefined)[]): KeySignature {
  for (const label of labels) {
    if (!label) continue
    const jianpu = label.match(/1\s*=\s*([A-G])\s*([#♯b♭]?)/)
    const named = jianpu ?? label.match(/^\s*([A-G])\s*([#♯b♭]?)/)
    if (!named) continue
    const accidental = named[2] === '♯' || named[2] === '#' ? '#' : named[2] ? 'b' : ''
    let name = named[1] + accidental
    if (!jianpu && MINOR_KEY_PATTERN.test(label)) {
      const pc = (PC_OF[named[1]] + (accidental === '#' ? 1 : accidental === 'b' ? -1 : 0) + 3 + 12) % 12
      name = MAJOR_BY_PC[pc]
    }
    const signature = MAJOR_KEYS[name]
    if (signature) return signature
  }
  return { type: 'none', count: 0 }
}

/** Alteration the key signature gives a letter (+1 sharp, -1 flat, 0 natural). */
export function keyAlteration(signature: KeySignature, letter: number) {
  const name = LETTERS[letter]
  if (signature.type === 'sharp') return SHARP_ORDER.slice(0, signature.count).includes(name) ? 1 : 0
  if (signature.type === 'flat') return FLAT_ORDER.slice(0, signature.count).includes(name) ? -1 : 0
  return 0
}

export type SpelledNote = {
  /** Diatonic index: octave * 7 + letter (C4 = 28) */
  step: number
  /** Accidental to print, or null when the key signature already covers it */
  accidental: '♯' | '♭' | '♮' | null
}

/** Spell a MIDI note in a key: staff step and the accidental to print. */
export function spell(midi: number, signature: KeySignature): SpelledNote {
  const table = signature.type === 'flat' ? FLAT_SPELLING : SHARP_SPELLING
  const [letter, alteration] = table[((midi % 12) + 12) % 12]
  const octave = Math.floor(midi / 12) - 1
  const inKey = keyAlteration(signature, letter)
  const accidental = alteration === inKey ? null : alteration === 1 ? '♯' : alteration === -1 ? '♭' : '♮'
  return { step: octave * 7 + letter, accidental }
}

/** Bottom-line step of each staff: E4 for treble, G2 for bass. */
export const STAFF_BOTTOM: Record<Staff, number> = { treble: 30, bass: 18 }

/** Staff steps of the key signature's accidentals, in writing order. */
export function keySignatureSteps(signature: KeySignature, staff: Staff) {
  // treble positions; the bass clef sits two octaves (14 steps) lower
  const sharps = [38, 35, 39, 36, 33, 37, 34]
  const flats = [34, 37, 33, 36, 32, 35, 31]
  const steps = (signature.type === 'sharp' ? sharps : signature.type === 'flat' ? flats : []).slice(0, signature.count)
  return staff === 'treble' ? steps : steps.map((step) => step - 14)
}

/**
 * Which staff a note goes on. Hands decide when known, but a note that would
 * need many ledger lines on its hand's staff moves to the other one.
 */
export function staffFor(midi: number, hand?: 'left' | 'right'): Staff {
  if (hand === 'left') return midi <= 64 ? 'bass' : 'treble'
  if (hand === 'right') return midi >= 59 ? 'treble' : 'bass'
  return midi >= 60 ? 'treble' : 'bass'
}

const VALUES: [number, NoteValue, number][] = [
  [4, 'w', 0], [3, 'h', 1], [2, 'h', 0], [1.5, 'q', 1], [1, 'q', 0],
  [0.75, '8', 1], [0.5, '8', 0], [0.375, '16', 1], [0.25, '16', 0], [0.125, '32', 0],
]

/** Written note value for a length in beats (quarter note = 1). Longer than a whole note shows as whole. */
export function noteValue(beats: number): { value: NoteValue; dots: number } {
  const found = VALUES.find(([length]) => length <= beats + 1e-3)
  return found ? { value: found[1], dots: found[2] } : { value: '32', dots: 0 }
}
