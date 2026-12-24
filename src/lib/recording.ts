import { noteName, type PracticeStep, type ScoreNote, type Song } from '../types'
import { ARTISTS, C_MAJOR, LEVELS, TAGS } from '../data/stored'
import { detectChord, jianpuOf } from './chordDetect'

/** One key press of free play: start and end in milliseconds (end missing while held). */
export type RecordedNote = { note: number; start: number; end?: number }

/** Keep notes that ended (or are still held) within the last `windowMs`. */
export function trimRecording(notes: RecordedNote[], now: number, windowMs: number) {
  return notes.filter((item) => (item.end ?? now) >= now - windowMs)
}

/** Presses within this many ms of each other form one chord. */
const CHORD_MS = 90

/**
 * Turn a free-play recording into a library song: onsets quantised to
 * sixteenths at the given tempo, chords grouped, lengths kept.
 */
export function recordingToSong(notes: RecordedNote[], options: { id: string; title: string; bpm: number }): Song | null {
  const sorted = [...notes].sort((a, b) => a.start - b.start)
  if (!sorted.length) return null
  const msPerBeat = 60000 / options.bpm
  const first = sorted[0].start
  const quantise = (ms: number) => Math.round((ms / msPerBeat) * 4) / 4
  const score: ScoreNote[] = sorted.map((item) => ({
    beat: quantise(item.start - first),
    duration: Math.max(0.25, quantise((item.end ?? item.start + msPerBeat) - item.start)),
    midi: item.note,
    hand: item.note < 60 ? 'left' : 'right',
  }))
  const groups: { beat: number; notes: number[]; at: number }[] = []
  sorted.forEach((item, index) => {
    const last = groups.at(-1)
    if (last && item.start - last.at < CHORD_MS) last.notes.push(item.note)
    else groups.push({ beat: score[index].beat, notes: [item.note], at: item.start })
  })
  const steps: PracticeStep[] = groups.map((group, index) => {
    const pitches = Array.from(new Set(group.notes)).sort((a, b) => a - b)
    const chord = pitches.length >= 3 ? detectChord(pitches) : null
    const next = groups[index + 1]?.beat ?? group.beat + 1
    return {
      id: `rec-${index}`,
      notes: pitches,
      label: chord?.name ?? pitches.map(noteName).join(' '),
      numeral: pitches.length > 1 ? pitches.map((note) => jianpuOf(note)).join(' · ') : jianpuOf(pitches[0]),
      beat: group.beat,
      duration: Math.max(0.25, next - group.beat),
      hand: pitches.every((note) => note < 60) ? 'left' : pitches.every((note) => note >= 60) ? 'right' : 'both',
      ...(chord ? { chord: chord.name } : {}),
    }
  })
  return {
    id: options.id, title: options.title, artist: ARTISTS.recording, key: C_MAJOR, jianpuKey: '1 = C', bpm: options.bpm, meter: 4,
    level: LEVELS.recording, source: 'midi', steps, score, tags: [TAGS.recording],
  }
}
