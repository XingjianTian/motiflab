import { describe, expect, it } from 'vitest'
import { type Pattern, arrangementFromSong, arrangementToMidi, arrangementToMusicXml, chordsFromSong, defaultSections, emptyArrangement, generateEvents, resizeChords, sanitizeArrangements, totalBeats } from './arrange'
import { parseMidi } from './midi'
import { builtInSongs } from '../data/songs'

describe('arrangements', () => {
  it('reads one chord per bar from a song', () => {
    const evening = builtInSongs.find((song) => song.id === 'evening-air')!
    // four one-beat chords in one 4/4 bar: the bar takes the first chord
    expect(chordsFromSong(evening)).toEqual(['C'])
    const arrangement = arrangementFromSong(evening)
    expect(arrangement.songId).toBe('evening-air')
    expect(arrangement.tracks.map((track) => track.kind)).toEqual(['melody', 'harmony', 'bass', 'drums'])
  })

  it('splits bars into sections and keeps chords in step with them', () => {
    expect(defaultSections(20).map((section) => section.bars)).toEqual([8, 8, 4])
    const sketch = emptyArrangement()
    const longer = resizeChords({ ...sketch, sections: [...sketch.sections, { id: 'x', name: '尾声', bars: 2 }] })
    expect(longer.chords).toHaveLength(10)
    expect(longer.chords.slice(-2)).toEqual(['C', 'C'])
  })

  it('generates textures from the chords and honours mute and solo', () => {
    const sketch = emptyArrangement({ chords: ['C', 'Am'] })
    const harmony = sketch.tracks.find((track) => track.kind === 'harmony')!
    const section = sketch.sections[0].id
    const only = (pattern: string) => ({ ...sketch, tracks: [{ ...harmony, cells: { [section]: pattern as never } }] })
    expect(generateEvents(only('block')).filter((event) => event.beat === 0).map((event) => event.midi)).toEqual([60, 64, 67])
    expect(generateEvents(only('broken')).slice(0, 4).map((event) => event.midi)).toEqual([60, 67, 76, 67])
    expect(generateEvents(only('alberti')).slice(0, 4).map((event) => event.midi)).toEqual([60, 67, 64, 67])
    expect(generateEvents(only('arpeggio'))).toHaveLength(16)
    const drums = sketch.tracks.find((track) => track.kind === 'drums')!
    const soloDrums = { ...sketch, tracks: sketch.tracks.map((track) => (track.id === drums.id ? { ...track, solo: true, cells: { [section]: 'basic' as const } } : { ...track, cells: { [section]: track.kind === 'bass' ? 'root' as const : 'block' as const } })) }
    expect(new Set(generateEvents(soloDrums).map((event) => event.trackId))).toEqual(new Set([drums.id]))
    expect(generateEvents({ ...soloDrums, tracks: soloDrums.tracks.map((track) => ({ ...track, muted: true })) })).toEqual([])
    expect(totalBeats(sketch)).toBe(8)
  })

  it('exports a MIDI file that parses back', () => {
    const sketch = emptyArrangement({ chords: ['C', 'F', 'G', 'C'], bpm: 120 })
    const sections = sketch.sections
    const tracks = sketch.tracks.map((track) => ({ ...track, cells: Object.fromEntries(sections.map((section) => [section.id, track.kind === 'harmony' ? 'block' : track.kind === 'bass' ? 'root' : 'basic'])) as Record<string, Pattern> }))
    const file = parseMidi(arrangementToMidi({ ...sketch, tracks }))
    expect(file.format).toBe(1)
    expect(file.tracks.filter((track) => track.notes.length)).toHaveLength(3)
    expect(file.tempoMap[0].microsecondsPerBeat).toBe(500000)
    expect(file.tracks.find((track) => track.name === '钢琴伴奏')!.notes.slice(0, 3).map((note) => note.pitch)).toEqual([60, 64, 67])
    expect(file.tracks.find((track) => track.name === '鼓组')!.notes.every((note) => note.channel === 9)).toBe(true)
  })

  it('exports MusicXML with chord symbols and full measures', () => {
    const sketch = emptyArrangement({ chords: ['C', 'Am'] })
    const xml = arrangementToMusicXml(sketch)
    expect(xml).toContain('<score-partwise version="3.1">')
    expect(xml.match(/<measure number=/g)?.length).toBe(4) // harmony + bass parts, 2 bars each (drums left out)
    expect(xml).toContain('<root-step>A</root-step>')
    // every measure adds up to 16 sixteenths
    const measures = xml.split('<measure ').slice(1)
    measures.forEach((measure) => {
      const durations = Array.from(measure.matchAll(/<note>(<chord\/>)?.*?<duration>(\d+)<\/duration>/g)).filter((match) => !match[1]).map((match) => Number(match[2]))
      expect(durations.reduce((sum, value) => sum + value, 0)).toBe(16)
    })
  })

  it('reads stored arrangements defensively', () => {
    expect(sanitizeArrangements(undefined)).toEqual([])
    expect(sanitizeArrangements([{ id: 'a', chords: [], sections: [], tracks: [] }, { id: 1 }])).toHaveLength(1)
  })
})
