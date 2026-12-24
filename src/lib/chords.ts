import type { PracticeStep } from '../types.ts'
import { CodedError } from './codedError.ts'

export type AudioAnalysis = {
  fileName: string
  engine: string
  bpm: number | null
  meter: number
  chords: { timestamp: number; chord: string }[]
  beatTimes: number[]
  beatNumbers: number[]
}

/** Audio formats ChordFlask can decode */
export const chordAudioPattern = /\.(mp3|mp4|webm)$/i

const pitchClasses: Record<string, number> = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5,
  'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11,
}

const chordTones: Record<string, number[]> = {
  '': [0, 4, 7], m: [0, 3, 7], min: [0, 3, 7], maj: [0, 4, 7],
  dim: [0, 3, 6], dim7: [0, 3, 6, 9], aug: [0, 4, 8],
  sus2: [0, 2, 7], sus4: [0, 5, 7], '6': [0, 4, 7, 9],
  m6: [0, 3, 7, 9], '7': [0, 4, 7, 10], maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10], mmaj7: [0, 3, 7, 11], m7b5: [0, 3, 6, 10],
  min7b5: [0, 3, 6, 10], maj9: [0, 4, 7, 11, 14], m9: [0, 3, 7, 10, 14],
  '7b5': [0, 4, 6, 10], '7b9': [0, 4, 7, 10, 13], '7#9': [0, 4, 7, 10, 15],
  // names produced by the free-play chord detector
  add9: [0, 4, 7, 14], mMaj7: [0, 3, 7, 11], '7sus4': [0, 5, 7, 10], '9': [0, 4, 7, 10, 14], '5': [0, 7], augMaj7: [0, 4, 8, 11],
}

const btcQualitySuffix: Record<string, string> = {
  maj: '', min: 'm', dim: 'dim', aug: 'aug', min6: 'm6', maj6: '6',
  min7: 'm7', minmaj7: 'mmaj7', maj7: 'maj7', '7': '7', dim7: 'dim7',
  hdim7: 'm7b5', sus2: 'sus2', sus4: 'sus4',
}

export function normalizeBtcLabel(label: string) {
  const [root, quality] = label.split(':')
  if (!quality) return label
  const suffix = btcQualitySuffix[quality]
  if (suffix === undefined) throw new CodedError('btcChordUnknown', { label })
  return `${root}${suffix}`
}

export function chordToNotes(symbol: string) {
  const normalized = symbol.trim().replaceAll('♯', '#').replaceAll('♭', 'b')
  const [base, bassSymbol] = normalized.split('/')
  const match = /^([A-Ga-g][#b]?)(.*)$/.exec(base)
  if (!match) throw new CodedError('chordUnknown', { symbol })
  const root = pitchClasses[match[1][0].toUpperCase() + match[1].slice(1)]
  const offsets = chordTones[match[2]]
  if (root === undefined || !offsets) throw new CodedError('chordUnsupported', { symbol })
  const notes = offsets.map((offset) => 60 + root + offset)
  if (bassSymbol) {
    const bass = pitchClasses[bassSymbol[0].toUpperCase() + bassSymbol.slice(1)]
    if (bass === undefined) throw new CodedError('bassUnknown', { symbol: bassSymbol })
    const existing = notes.findIndex((note) => note % 12 === bass)
    if (existing >= 0) notes.splice(existing, 1)
    notes.unshift(48 + bass)
  }
  return notes
}

export function chordStepsFromAnalysis(analysis: AudioAnalysis): PracticeStep[] {
  const bpm = analysis.bpm && Number.isFinite(analysis.bpm) ? analysis.bpm : 80
  const changes = analysis.chords
    .filter((entry) => Number.isFinite(entry.timestamp) && typeof entry.chord === 'string')
    .sort((a, b) => a.timestamp - b.timestamp)
  const runs: { label: string; duration: number }[] = []

  if (analysis.beatTimes.length) {
    let changeIndex = 0
    let current = 'N'
    let previous = 'N'
    analysis.beatTimes.forEach((time) => {
      while (changeIndex < changes.length && changes[changeIndex].timestamp <= time + 0.08) {
        current = changes[changeIndex].chord
        changeIndex += 1
      }
      if (['N', 'X'].includes(current.toUpperCase())) {
        previous = 'N'
        return
      }
      const last = runs.at(-1)
      if (last?.label === current && previous === current) last.duration += 1
      else runs.push({ label: current, duration: 1 })
      previous = current
    })
  } else {
    changes.forEach((entry, index) => {
      if (['N', 'X'].includes(entry.chord.toUpperCase())) return
      const nextTime = changes[index + 1]?.timestamp ?? entry.timestamp + 4 * 60 / bpm
      runs.push({
        label: entry.chord,
        duration: Math.max(0.25, Math.round((nextTime - entry.timestamp) * bpm / 60 * 4) / 4),
      })
    })
  }

  return runs.map((run, index) => ({
    id: `audio-${index}`,
    notes: chordToNotes(run.label),
    label: run.label,
    numeral: run.label,
    duration: run.duration,
    hand: 'both',
  }))
}
