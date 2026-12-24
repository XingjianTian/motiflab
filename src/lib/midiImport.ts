import { noteName, type PracticeStep, type ScoreNote, type Song } from '../types'
import { ARTISTS, KEY_ORIGINAL, LEVELS } from '../data/stored'
import { detectChord, jianpuOf } from './chordDetect'
import { keySignatureName, type MidiFile } from './midi'
import { doPitchClass, jianpuLabel, parseKey } from './songMeta'

/** What a MIDI track becomes: off, one hand, or split at middle C. */
export type TrackRole = 'off' | 'right' | 'left' | 'split'

/** Sensible first guess: two note tracks are right + left, one track is split, the rest are off. */
export function defaultRoles(file: MidiFile): Record<number, TrackRole> {
  const withNotes = file.tracks.filter((track) => track.notes.length)
  const roles: Record<number, TrackRole> = {}
  file.tracks.forEach((track) => { roles[track.index] = 'off' })
  if (withNotes.length === 1) roles[withNotes[0].index] = 'split'
  else if (withNotes.length >= 2) {
    // the higher track is the right hand
    const [a, b] = withNotes.slice(0, 2).map((track) => ({ index: track.index, mean: track.notes.reduce((sum, note) => sum + note.pitch, 0) / track.notes.length }))
    roles[a.mean >= b.mean ? a.index : b.index] = 'right'
    roles[a.mean >= b.mean ? b.index : a.index] = 'left'
  }
  return roles
}

/** Key and beats per bar (in quarter notes) read from the file's meta events; `timeLabel` is null when the file has none. */
export function midiKeyAndMeter(file: MidiFile) {
  const key = file.keySignature ? keySignatureName(file.keySignature) : null
  const time = file.timeSignature
  const meter = time ? Math.max(1, Math.round(time.numerator * 4 / time.denominator)) : 4
  return { key, meter, timeLabel: time ? `${time.numerator}/${time.denominator}` : null }
}

/** Build a two-hand library song from the chosen tracks. */
export function midiToSong(file: MidiFile, roles: Record<number, TrackRole>, options: { id: string; title: string; key?: string | null; meter?: number; splitPitch?: number }): Song | null {
  const split = options.splitPitch ?? 60
  const score: ScoreNote[] = []
  file.tracks.forEach((track) => {
    const role = roles[track.index] ?? 'off'
    if (role === 'off') return
    track.notes.forEach((note) => {
      score.push({
        beat: Math.round((note.startTick / file.ticksPerBeat) * 1000) / 1000,
        duration: Math.max(0.125, Math.round((note.durationTicks / file.ticksPerBeat) * 1000) / 1000),
        midi: note.pitch,
        hand: role === 'split' ? (note.pitch < split ? 'left' : 'right') : role,
        velocity: note.velocity,
      })
    })
  })
  if (!score.length) return null
  score.sort((a, b) => a.beat - b.beat || a.midi - b.midi)
  const keyName = options.key ?? (file.keySignature ? keySignatureName(file.keySignature) : null)
  const parsed = parseKey(keyName ?? undefined)
  const doPc = parsed ? doPitchClass(parsed) : 0
  const onsets = new Map<number, ScoreNote[]>()
  score.forEach((note) => onsets.set(note.beat, [...(onsets.get(note.beat) ?? []), note]))
  const beats = Array.from(onsets.keys()).sort((a, b) => a - b)
  const steps: PracticeStep[] = beats.map((beat, index) => {
    const notes = onsets.get(beat)!
    const pitches = Array.from(new Set(notes.map((note) => note.midi))).sort((a, b) => a - b)
    const chord = pitches.length >= 3 ? detectChord(pitches) : null
    const left = notes.some((note) => note.hand === 'left')
    const right = notes.some((note) => note.hand === 'right')
    const top = pitches.at(-1)!
    return {
      id: `mid-${index}`,
      notes: pitches,
      label: chord?.name ?? pitches.map(noteName).join(' + '),
      numeral: jianpuOf(top, doPc),
      beat,
      duration: Math.max(0.25, (beats[index + 1] ?? beat + Math.max(...notes.map((note) => note.duration))) - beat),
      hand: left && right ? 'both' : left ? 'left' : 'right',
      ...(chord ? { chord: chord.name } : {}),
    }
  })
  const tempo = file.tempoMap[0]?.microsecondsPerBeat ?? 500000
  return {
    id: options.id,
    title: options.title,
    artist: ARTISTS.midi,
    key: keyName ?? KEY_ORIGINAL,
    ...(parsed ? { jianpuKey: jianpuLabel(parsed) } : {}),
    bpm: Math.round(60000000 / tempo),
    meter: options.meter ?? midiKeyAndMeter(file).meter,
    level: LEVELS.own,
    source: 'midi',
    steps,
    score,
  }
}
