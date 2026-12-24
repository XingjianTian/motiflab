import type { Song } from '../types'
import { chordToNotes } from './chords'
import { detectChord } from './chordDetect'
import { ARRANGEMENT_SUFFIX, C_MAJOR, NEW_ARRANGEMENT, SECTIONS, TRACKS, numberedSection } from '../data/stored'
import { barCount, barOfBeat } from './loop'
import { scoreEnd, scoreOf, stepBeats } from './score'

/**
 * The studio's arrangement model: a chord per bar, sections, and tracks whose
 * cells pick an accompaniment texture per section. Everything that sounds is
 * generated from the chords, so editing a chord re-voices every track.
 */

export type TrackKind = 'melody' | 'harmony' | 'bass' | 'drums'
export type Pattern =
  | 'off'
  | 'melody'
  | 'block' | 'broken' | 'alberti' | 'arpeggio' | 'rhythm' | 'pad'
  | 'root' | 'rootFifth' | 'walking'
  | 'basic' | 'backbeat' | 'halftime'

/** Patterns per track kind; names are in the interface texts (`studio.patterns`, `studio.kinds`). */
export const PATTERNS: Record<TrackKind, Pattern[]> = {
  melody: ['melody'],
  harmony: ['block', 'broken', 'alberti', 'arpeggio', 'rhythm', 'pad'],
  bass: ['root', 'rootFifth', 'walking'],
  drums: ['basic', 'backbeat', 'halftime'],
}
export const TRACK_KINDS = Object.keys(PATTERNS) as TrackKind[]

export type Section = { id: string; name: string; bars: number }
export type ArrangementTrack = {
  id: string
  name: string
  kind: TrackKind
  /** pattern per section id; missing means off */
  cells: Record<string, Pattern>
  muted?: boolean
  solo?: boolean
  /** 0–1 */
  volume: number
  /** octave shift of generated notes */
  octave: number
}
export type Arrangement = {
  id: string
  name: string
  /** song the chords (and melody) came from; null for an empty sketch */
  songId: string | null
  key: string
  bpm: number
  meter: number
  /** one chord symbol per bar; '' repeats the previous chord, '-' is silence */
  chords: string[]
  sections: Section[]
  tracks: ArrangementTrack[]
  createdAt: string
  updatedAt: string
}

export type NoteEvent = { trackId: string; beat: number; duration: number; midi: number; velocity: number; drum?: 'kick' | 'snare' | 'hat' }

const id = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2))

/** Sections of up to 8 bars covering `bars`. */
export function defaultSections(bars: number, names: string[] = [SECTIONS.intro, SECTIONS.verse, SECTIONS.chorus, SECTIONS.interlude, SECTIONS.verse2, SECTIONS.chorus2, SECTIONS.outro]): Section[] {
  const sections: Section[] = []
  let left = bars
  let index = 0
  while (left > 0) {
    const size = Math.min(8, left)
    sections.push({ id: id(), name: names[index] ?? numberedSection(index + 1), bars: size })
    left -= size
    index += 1
  }
  return sections
}

export function defaultTracks(sections: Section[], withMelody: boolean): ArrangementTrack[] {
  const fill = (pattern: Pattern, skipFirst = false) => Object.fromEntries(sections.map((section, index) => [section.id, skipFirst && index === 0 ? 'off' : pattern])) as Record<string, Pattern>
  return [
    ...(withMelody ? [{ id: id(), name: TRACKS.melody, kind: 'melody' as const, cells: fill('melody', true), volume: 0.8, octave: 0 }] : []),
    { id: id(), name: TRACKS.piano, kind: 'harmony', cells: Object.fromEntries(sections.map((section, index) => [section.id, index === 0 ? 'arpeggio' : index % 2 ? 'broken' : 'block'])) as Record<string, Pattern>, volume: 0.6, octave: 0 },
    { id: id(), name: TRACKS.bass, kind: 'bass', cells: fill('rootFifth', true), volume: 0.7, octave: 0 },
    { id: id(), name: TRACKS.drums, kind: 'drums', cells: fill('basic', true), volume: 0.55, octave: 0 },
  ]
}

/** Chord of each bar of a song: marked chord symbols first, else what the notes at the bar's start spell. */
export function chordsFromSong(song: Song) {
  const meter = song.meter ?? 4
  const beats = stepBeats(song.steps)
  const bars = Math.max(1, barCount(beats, meter, scoreEnd(scoreOf(song))))
  const chords: string[] = Array.from({ length: bars }, () => '')
  song.steps.forEach((step, index) => {
    const bar = barOfBeat(beats[index], meter)
    if (bar >= bars || chords[bar]) return
    const symbol = step.chord ?? (step.notes.length >= 3 ? detectChord(step.notes)?.name : undefined)
    if (symbol) chords[bar] = symbol
  })
  // a bar without a chord keeps the previous one; leading bars take the first chord
  const first = chords.find(Boolean) ?? 'C'
  let previous = first
  return chords.map((symbol) => { previous = symbol || previous; return previous })
}

export function arrangementFromSong(song: Song, now = new Date().toISOString()): Arrangement {
  const chords = chordsFromSong(song)
  const sections = defaultSections(chords.length)
  return {
    id: id(), name: `${song.title}${ARRANGEMENT_SUFFIX}`, songId: song.id, key: song.key, bpm: song.bpm, meter: song.meter ?? 4,
    chords, sections, tracks: defaultTracks(sections, true), createdAt: now, updatedAt: now,
  }
}

export function emptyArrangement(options: { key?: string; bpm?: number; meter?: number; chords?: string[] } = {}, now = new Date().toISOString()): Arrangement {
  const chords = options.chords ?? ['C', 'G', 'Am', 'F', 'C', 'G', 'F', 'C']
  const sections = defaultSections(chords.length, [SECTIONS.verse, SECTIONS.chorus, SECTIONS.bridge, SECTIONS.outro])
  return {
    id: id(), name: NEW_ARRANGEMENT, songId: null, key: options.key ?? C_MAJOR, bpm: options.bpm ?? 90, meter: options.meter ?? 4,
    chords, sections, tracks: defaultTracks(sections, false), createdAt: now, updatedAt: now,
  }
}

/** Keep sections and chords consistent: total section bars equal the chord list length. */
export function resizeChords(arrangement: Arrangement): Arrangement {
  const total = arrangement.sections.reduce((sum, section) => sum + section.bars, 0)
  const chords = arrangement.chords.slice(0, total)
  while (chords.length < total) chords.push(chords.at(-1) ?? 'C')
  return { ...arrangement, chords }
}

/** Notes of a chord symbol (C4 area), or null for silence / unknown symbols. */
export function chordTones(symbol: string): number[] | null {
  if (!symbol || symbol === '-') return null
  try { return chordToNotes(symbol) } catch { return null }
}

/** Bar ranges of the sections: [first bar, bars]. */
export function sectionStarts(sections: Section[]) {
  let bar = 0
  return sections.map((section) => { const start = bar; bar += section.bars; return { section, start } })
}

/** Generate every note of the arrangement (beats from the start), respecting mute and solo. */
export function generateEvents(arrangement: Arrangement, song?: Song | null): NoteEvent[] {
  const { meter } = arrangement
  const events: NoteEvent[] = []
  const anySolo = arrangement.tracks.some((track) => track.solo)
  const audible = arrangement.tracks.filter((track) => !track.muted && (!anySolo || track.solo))
  const melody = song ? scoreOf(song).filter((note) => note.melody || note.hand === 'right') : []
  const melodyOnly = melody.some((note) => note.melody) ? melody.filter((note) => note.melody) : melody
  const starts = sectionStarts(arrangement.sections)
  starts.forEach(({ section, start }) => {
    audible.forEach((track) => {
      const pattern = track.cells[section.id] ?? 'off'
      if (pattern === 'off') return
      const velocity = track.volume
      const shift = track.octave * 12
      for (let bar = start; bar < start + section.bars; bar += 1) {
        const at = bar * meter
        const tones = chordTones(arrangement.chords[bar] ?? '')
        const push = (beat: number, duration: number, midi: number, gain = 1, drum?: NoteEvent['drum']) => events.push({ trackId: track.id, beat: at + beat, duration, midi: midi + (drum ? 0 : shift), velocity: velocity * gain, ...(drum ? { drum } : {}) })
        if (track.kind === 'drums') {
          for (let beat = 0; beat < meter; beat += 0.5) push(beat, 0.25, 42, beat % 1 ? 0.5 : 0.7, 'hat')
          if (pattern === 'halftime') { push(0, 0.5, 36, 1, 'kick'); if (meter >= 3) push(2, 0.5, 38, 0.9, 'snare') }
          else {
            for (let beat = 0; beat < meter; beat += 1) {
              if (beat % 2 === 0) push(beat, 0.5, 36, 1, 'kick')
              else push(beat, 0.5, 38, 0.9, 'snare')
            }
            if (pattern === 'backbeat') push(meter - 0.5, 0.25, 36, 0.8, 'kick')
          }
          continue
        }
        if (track.kind === 'melody') {
          melodyOnly.filter((note) => note.beat >= at && note.beat < at + meter).forEach((note) => push(note.beat - at, note.duration, note.midi))
          continue
        }
        if (!tones) continue
        const [root, third, fifth] = [tones[0], tones[1] ?? tones[0] + 4, tones[2] ?? tones[0] + 7]
        if (track.kind === 'bass') {
          const low = root - 24 - (root - 24 >= 40 ? 12 : 0)
          if (pattern === 'root') push(0, meter, low)
          else if (pattern === 'rootFifth') { push(0, meter / 2, low); push(meter / 2, meter / 2, low + 7) }
          else {
            const next = chordTones(arrangement.chords[bar + 1] ?? '')?.[0]
            const walk = [low, low + 4, low + 7, next !== undefined ? (next - 24 - (next - 24 >= 40 ? 12 : 0)) - 1 : low + 9]
            for (let beat = 0; beat < meter; beat += 1) push(beat, 0.95, walk[beat % 4])
          }
          continue
        }
        // harmony textures
        switch (pattern) {
          case 'block': tones.forEach((note) => push(0, meter, note, 0.8)); break
          case 'pad': tones.forEach((note) => push(0, meter, note - 12, 0.55)); push(0, meter, root + 12, 0.35); break
          case 'broken': [root, fifth, third + 12, fifth].forEach((note, index) => push(index * meter / 4, meter / 4, note)); break
          case 'alberti':
            for (let beat = 0; beat < meter; beat += 0.5) push(beat, 0.5, [root, fifth, third, fifth][Math.round(beat * 2) % 4], 0.8)
            break
          case 'arpeggio': [root, third, fifth, root + 12, fifth, third, root + 12, fifth].slice(0, meter * 2).forEach((note, index) => push(index * 0.5, 0.5, note, 0.8)); break
          case 'rhythm': [0, 1.5, 2.5, 3].filter((beat) => beat < meter).forEach((beat) => tones.forEach((note) => push(beat, 0.45, note, beat === 0 ? 0.9 : 0.7))); break
          default: break
        }
      }
    })
  })
  return events.sort((a, b) => a.beat - b.beat)
}

export function totalBeats(arrangement: Arrangement) {
  return arrangement.sections.reduce((sum, section) => sum + section.bars, 0) * arrangement.meter
}

/* ---------------- MIDI export ---------------- */

const varLength = (value: number) => {
  const bytes = [value & 0x7f]
  let rest = value >> 7
  while (rest > 0) { bytes.unshift((rest & 0x7f) | 0x80); rest >>= 7 }
  return bytes
}
const text = (value: string) => Array.from(new TextEncoder().encode(value))
const u32 = (value: number) => [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255]

/** Standard MIDI file (format 1): a tempo track plus one track per arrangement track; drums on channel 10. */
export function arrangementToMidi(arrangement: Arrangement, song?: Song | null): Uint8Array {
  const division = 480
  const events = generateEvents({ ...arrangement, tracks: arrangement.tracks.map((track) => ({ ...track, solo: false })) }, song)
  const chunks: number[][] = []
  const tempo = Math.round(60000000 / arrangement.bpm)
  chunks.push([0, 0xff, 0x51, 3, (tempo >> 16) & 255, (tempo >> 8) & 255, tempo & 255, 0, 0xff, 0x58, 4, arrangement.meter, 2, 24, 8, 0, 0xff, 0x2f, 0])
  let channel = 0
  arrangement.tracks.filter((track) => !track.muted).forEach((track) => {
    const ch = track.kind === 'drums' ? 9 : channel++ % 9
    const name = text(track.name)
    const raw: { tick: number; bytes: number[] }[] = []
    events.filter((event) => event.trackId === track.id).forEach((event) => {
      const on = Math.round(event.beat * division)
      const off = Math.round((event.beat + event.duration) * division)
      const velocity = Math.max(1, Math.min(127, Math.round(event.velocity * 110)))
      raw.push({ tick: on, bytes: [0x90 | ch, event.midi & 127, velocity] }, { tick: off, bytes: [0x80 | ch, event.midi & 127, 0] })
    })
    // note-offs before note-ons at the same tick
    raw.sort((a, b) => a.tick - b.tick || (a.bytes[0] & 0xf0) - (b.bytes[0] & 0xf0))
    const data = [0, 0xff, 0x03, ...varLength(name.length), ...name, ...(track.kind === 'drums' ? [] : [0, 0xc0 | ch, 0])]
    let last = 0
    raw.forEach((item) => { data.push(...varLength(item.tick - last), ...item.bytes); last = item.tick })
    data.push(0, 0xff, 0x2f, 0)
    chunks.push(data)
  })
  const header = [...text('MThd'), ...u32(6), 0, 1, (chunks.length >> 8) & 255, chunks.length & 255, (division >> 8) & 255, division & 255]
  const body = chunks.flatMap((chunk) => [...text('MTrk'), ...u32(chunk.length), ...chunk])
  return new Uint8Array([...header, ...body])
}

/* ---------------- MusicXML export ---------------- */

const STEP_NAMES: [string, number][] = [['C', 0], ['C', 1], ['D', 0], ['E', -1], ['E', 0], ['F', 0], ['F', 1], ['G', 0], ['A', -1], ['A', 0], ['B', -1], ['B', 0]]
/** note lengths in sixteenths that have a single written value */
const VALUES: [number, string, boolean][] = [[16, 'whole', false], [12, 'half', true], [8, 'half', false], [6, 'quarter', true], [4, 'quarter', false], [3, 'eighth', true], [2, 'eighth', false], [1, '16th', false]]
const splitLength = (sixteenths: number) => {
  const parts: [number, string, boolean][] = []
  let left = sixteenths
  while (left > 0) {
    const value = VALUES.find(([length]) => length <= left)!
    parts.push(value)
    left -= value[0]
  }
  return parts
}
const escapeXml = (value: string) => value.replace(/[<>&"]/g, (character) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[character]!))

/**
 * MusicXML 3.1 partwise score: one part per pitched track (drums are left
 * out), notes on a sixteenth grid, chord symbols above the first part. Notes
 * that overlap the next onset are shortened; long notes are tied.
 */
export function arrangementToMusicXml(arrangement: Arrangement, song?: Song | null) {
  const meter = arrangement.meter
  const barSixteenths = meter * 4
  const bars = arrangement.chords.length
  const events = generateEvents({ ...arrangement, tracks: arrangement.tracks.map((track) => ({ ...track, solo: false })) }, song)
  const parts = arrangement.tracks.filter((track) => track.kind !== 'drums' && !track.muted)
  const partList = parts.map((track, index) => `<score-part id="P${index + 1}"><part-name>${escapeXml(track.name)}</part-name></score-part>`).join('')
  const body = parts.map((track, partIndex) => {
    const own = events.filter((event) => event.trackId === track.id)
    const measures: string[] = []
    for (let bar = 0; bar < bars; bar += 1) {
      const start = bar * barSixteenths
      const onsets = new Map<number, NoteEvent[]>()
      own.forEach((event) => {
        const at = Math.round(event.beat * 4)
        if (at >= start && at < start + barSixteenths) onsets.set(at - start, [...(onsets.get(at - start) ?? []), event])
      })
      const times = Array.from(onsets.keys()).sort((a, b) => a - b)
      let xml = `<measure number="${bar + 1}">`
      if (bar === 0) xml += `<attributes><divisions>4</divisions><key><fifths>0</fifths></key><time><beats>${meter}</beats><beat-type>4</beat-type></time><clef><sign>${track.kind === 'bass' ? 'F' : 'G'}</sign><line>${track.kind === 'bass' ? 4 : 2}</line></clef></attributes>`
      if (bar === 0 && partIndex === 0) xml += `<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${arrangement.bpm}</per-minute></metronome></direction-type></direction>`
      if (partIndex === 0 && (bar === 0 || arrangement.chords[bar] !== arrangement.chords[bar - 1])) {
        const symbol = arrangement.chords[bar] ?? ''
        const match = /^([A-G])([#♯b♭]?)(.*)$/.exec(symbol)
        if (match) xml += `<harmony><root><root-step>${match[1]}</root-step>${match[2] ? `<root-alter>${match[2] === '#' || match[2] === '♯' ? 1 : -1}</root-alter>` : ''}</root><kind text="${escapeXml(match[3])}">${/^m(?!aj)/.test(match[3]) ? 'minor' : 'major'}</kind></harmony>`
      }
      const rest = (length: number) => splitLength(length).map(([value, type, dotted]) => `<note><rest/><duration>${value}</duration><type>${type}</type>${dotted ? '<dot/>' : ''}</note>`).join('')
      let cursor = 0
      times.forEach((time, index) => {
        if (time > cursor) xml += rest(time - cursor)
        const next = times[index + 1] ?? barSixteenths
        const group = Array.from(new Map(onsets.get(time)!.map((event) => [event.midi, event])).values())
        const length = Math.max(1, Math.min(next - time, Math.round(Math.max(...group.map((event) => event.duration)) * 4)))
        const pieces = splitLength(length)
        pieces.forEach(([value, type, dotted], pieceIndex) => {
          group.forEach((event, noteIndex) => {
            const [step, alter] = STEP_NAMES[event.midi % 12]
            const tieStart = pieceIndex < pieces.length - 1
            const tieStop = pieceIndex > 0
            xml += `<note>${noteIndex ? '<chord/>' : ''}<pitch><step>${step}</step>${alter ? `<alter>${alter}</alter>` : ''}<octave>${Math.floor(event.midi / 12) - 1}</octave></pitch><duration>${value}</duration>${tieStop ? '<tie type="stop"/>' : ''}${tieStart ? '<tie type="start"/>' : ''}<type>${type}</type>${dotted ? '<dot/>' : ''}${tieStart || tieStop ? `<notations>${tieStop ? '<tied type="stop"/>' : ''}${tieStart ? '<tied type="start"/>' : ''}</notations>` : ''}</note>`
          })
        })
        cursor = time + length
      })
      if (cursor < barSixteenths) xml += rest(barSixteenths - cursor)
      measures.push(`${xml}</measure>`)
    }
    return `<part id="P${partIndex + 1}">${measures.join('')}</part>`
  }).join('')
  return `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="3.1"><work><work-title>${escapeXml(arrangement.name)}</work-title></work><identification><encoding><software>MotifLab</software></encoding></identification><part-list>${partList}</part-list>${body}</score-partwise>`
}

/** Older library files have no arrangements; keep only well-formed ones. */
export function sanitizeArrangements(value: unknown): Arrangement[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is Arrangement => Boolean(item) && typeof item.id === 'string' && Array.isArray(item.chords) && Array.isArray(item.sections) && Array.isArray(item.tracks))
}
