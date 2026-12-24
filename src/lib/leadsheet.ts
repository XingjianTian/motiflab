import { noteName, type PracticeStep, type ScoreNote, type Song } from '../types'
import { ARTISTS, LEVELS, storedKey } from '../data/stored'
import { CodedError } from './codedError.ts'

/** A note of a transcribed piano score, as written (beats from the first bar). */
export type PianoNote = {
  beat: number
  duration: number
  midi: number
  hand: 'left' | 'right'
  velocity?: number
  /** note of the sung melody, voice 1 of the right hand */
  melody?: boolean
}

/**
 * JSON written by the song-to-piano pipelines in leadsheet-local:
 * - version 1, leadsheet.py ("简易版"): sung melody + chords, block left hand
 * - version 2, piano_transcribe.py (kind "piano"): every transcribed note in `notes`,
 *   the sung melody flagged inside it and repeated in `melody`, chords from the notes
 */
export type LeadsheetDocument = {
  version: number
  kind?: 'piano' | 'simple'
  id: string
  title: string
  sourceFile: string
  key: { tonic: string; mode: 'major' | 'minor'; sharps: number }
  bpm: number
  meter: number
  totalBeats: number
  melody: { beat: number; duration: number; midi: number }[]
  chords: { beat: number; duration: number; symbol: string; leftHand: number[] }[]
  files: Record<string, Record<string, string>>
  notes?: PianoNote[]
  splitPitch?: number
  vocalSections?: { beat: number; duration: number }[]
}

export type LeadsheetSummary = {
  id: string
  kind?: 'piano' | 'simple'
  title: string
  key: LeadsheetDocument['key']
  bpm: number
  bars: number
  chordCount: number
  noteCount: number
  pdf?: string
  createdAt: string
}

const pitchClasses: Record<string, number> = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5,
  'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11,
}
const majorNames = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']
const degreeBySemitone: Record<number, string> = {
  0: '1', 1: '♯1', 2: '2', 3: '♭3', 4: '3', 5: '4', 6: '♯4', 7: '5', 8: '♭6', 9: '6', 10: '♭7', 11: '7',
}

/** Pitch class of jianpu "1": the tonic for major keys, the relative major for minor keys. */
export function jianpuTonic(key: LeadsheetDocument['key']) {
  const tonic = pitchClasses[key.tonic]
  if (tonic === undefined) throw new CodedError('keyUnknown', { key: key.tonic })
  return key.mode === 'minor' ? (tonic + 3) % 12 : tonic
}

export function jianpuDegree(midi: number, doPitchClass: number) {
  return degreeBySemitone[(midi - doPitchClass + 120) % 12]
}

export const isPianoDocument = (document: LeadsheetDocument) => document.kind === 'piano' && Array.isArray(document.notes)

/** The main file set of a document: the transcription, else the block-chord lead sheet. */
export const documentFiles = (document: LeadsheetDocument) => document.files.piano ?? document.files.block ?? Object.values(document.files)[0] ?? {}

export function keyDisplay(key: LeadsheetDocument['key']) {
  return storedKey(key.tonic.replace('#', '♯').replace(/b$/, '♭'), key.mode === 'minor')
}

/**
 * Turn a leadsheet into practice steps. Every onset becomes one step: the
 * melody note (right hand) and, on chord changes and at each bar line inside a
 * long chord, the block chord (left hand) — the same layout as the printed score.
 */
export function leadsheetToSteps(document: LeadsheetDocument): PracticeStep[] {
  const meter = document.meter || 4
  const doPitchClass = jianpuTonic(document.key)
  const onsets = new Map<number, { melody?: number; chord?: { symbol: string; notes: number[] } }>()
  const at = (beat: number) => {
    const rounded = Math.round(beat * 4) / 4
    if (!onsets.has(rounded)) onsets.set(rounded, {})
    return onsets.get(rounded)!
  }

  document.chords.forEach((chord) => {
    const end = chord.beat + chord.duration
    for (let beat = chord.beat; beat < end - 1e-6; beat = (Math.floor(beat / meter) + 1) * meter) {
      at(beat).chord = { symbol: chord.symbol, notes: chord.leftHand }
    }
  })
  document.melody.forEach((note) => { at(note.beat).melody = note.midi })

  const beats = Array.from(onsets.keys()).sort((a, b) => a - b)
  return beats.map((beat, index) => {
    const { melody, chord } = onsets.get(beat)!
    const next = beats[index + 1] ?? Math.max(document.totalBeats, beat + 1)
    const notes = [...(chord?.notes ?? []), ...(melody === undefined ? [] : [melody])]
    const melodyLabel = melody === undefined ? '' : noteName(melody)
    return {
      id: `ls-${index}`,
      notes,
      label: chord ? [chord.symbol, melodyLabel].filter(Boolean).join(' ｜ ') : melodyLabel,
      numeral: melody === undefined ? chord!.symbol : jianpuDegree(melody, doPitchClass),
      duration: Math.round((next - beat) * 4) / 4,
      beat,
      hand: chord && melody !== undefined ? 'both' : chord ? 'left' : 'right',
    }
  })
}

/** The score exactly as printed: melody notes and block chords with their written lengths. */
export function leadsheetToScore(document: LeadsheetDocument): ScoreNote[] {
  const meter = document.meter || 4
  const notes: ScoreNote[] = document.melody.map((note) => ({ beat: note.beat, duration: note.duration, midi: note.midi, hand: 'right' }))
  document.chords.forEach((chord) => {
    const end = chord.beat + chord.duration
    for (let beat = chord.beat; beat < end - 1e-6;) {
      const segmentEnd = Math.min(end, (Math.floor(beat / meter) + 1) * meter)
      chord.leftHand.forEach((midi) => notes.push({ beat, duration: segmentEnd - beat, midi, hand: 'left' }))
      beat = segmentEnd
    }
  })
  return notes.sort((a, b) => a.beat - b.beat || a.midi - b.midi)
}

/** A transcribed piano score as written: both hands, the sung melody flagged. */
export function pianoToScore(document: LeadsheetDocument): ScoreNote[] {
  return (document.notes ?? []).map((note) => ({
    beat: note.beat,
    duration: note.duration,
    midi: note.midi,
    hand: note.hand,
    ...(note.velocity === undefined ? {} : { velocity: note.velocity }),
    ...(note.melody ? { melody: true } : {}),
  })).sort((a, b) => a.beat - b.beat || a.midi - b.midi)
}

/**
 * Practice steps for a transcribed piano score: one step per onset with every
 * note struck there (both hands). The jianpu numeral follows the sung melody
 * where there is one, else the top note; chord symbols mark where chords change.
 */
export function pianoToSteps(document: LeadsheetDocument): PracticeStep[] {
  const doPitchClass = jianpuTonic(document.key)
  const groups = new Map<number, PianoNote[]>()
  ;(document.notes ?? []).forEach((note) => {
    const beat = Math.round(note.beat * 4) / 4
    groups.set(beat, [...(groups.get(beat) ?? []), note])
  })
  const chordAt = new Map<number, string>()
  document.chords.forEach((chord) => chordAt.set(Math.round(chord.beat * 4) / 4, chord.symbol))
  const beats = Array.from(groups.keys()).sort((a, b) => a - b)
  let pendingChord: string | undefined
  const chordBeats = Array.from(chordAt.keys()).sort((a, b) => a - b)
  let chordIndex = 0
  return beats.map((beat, index) => {
    // a chord change without a new note on its beat is shown on the next onset
    while (chordIndex < chordBeats.length && chordBeats[chordIndex] <= beat + 1e-6) {
      pendingChord = chordAt.get(chordBeats[chordIndex])
      chordIndex += 1
    }
    const chord = pendingChord
    pendingChord = undefined
    const notes = groups.get(beat)!
    const pitches = Array.from(new Set(notes.map((note) => note.midi))).sort((a, b) => a - b)
    const melody = notes.find((note) => note.melody)?.midi
    const left = notes.some((note) => note.hand === 'left')
    const right = notes.some((note) => note.hand === 'right')
    const lead = melody ?? Math.max(...pitches)
    const next = beats[index + 1] ?? Math.max(document.totalBeats, beat + 1)
    return {
      id: `pt-${index}`,
      notes: pitches,
      label: [chord, melody === undefined ? pitches.map(noteName).join(' ') : noteName(melody)].filter(Boolean).join(' ｜ '),
      numeral: jianpuDegree(lead, doPitchClass),
      duration: Math.round((next - beat) * 4) / 4,
      beat,
      hand: left && right ? 'both' : left ? 'left' : 'right',
      ...(chord ? { chord } : {}),
      ...(melody === undefined ? {} : { melody: true }),
    }
  })
}

export function leadsheetToSong(document: LeadsheetDocument, scoreBaseUrl: string, title = document.title): Song {
  const pdf = documentFiles(document).pdf
  const piano = isPianoDocument(document)
  return {
    id: `leadsheet-${document.id}`,
    title: title.trim() || document.title,
    artist: piano ? ARTISTS.piano : ARTISTS.simple,
    key: keyDisplay(document.key),
    jianpuKey: `1 = ${majorNames[jianpuTonic(document.key)]}`,
    bpm: Math.round(document.bpm),
    meter: document.meter || 4,
    level: piano ? LEVELS.piano : LEVELS.simple,
    source: 'leadsheet',
    leadsheetId: document.id,
    arrangement: piano ? 'piano' : 'simple',
    scoreUrl: pdf ? `${scoreBaseUrl}files/${encodeURIComponent(document.id)}/${encodeURIComponent(pdf)}` : undefined,
    steps: piano ? pianoToSteps(document) : leadsheetToSteps(document),
    score: piano ? pianoToScore(document) : leadsheetToScore(document),
    ...(document.vocalSections?.length ? { vocalSections: document.vocalSections } : {}),
  }
}
