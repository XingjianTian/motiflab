import { describe, expect, it } from 'vitest'
import { applyVelocityCurve, keyboardRange, measureLatency, parseSettings } from './settings'
import { defaultRoles, midiKeyAndMeter, midiToSong } from './midiImport'
import { keySignatureName, type MidiFile } from './midi'
import { recordingToSong, trimRecording } from './recording'
import { asNewVersion, overwriteKeepingMetadata } from './reimport'
import { groupVersions, versionGroupKey, versionLabel, sourceKind } from './libraryQuery'
import { masteredBars, newTally, sessionFromTally, tallyError, tallyHit } from './sessions'
import { lessonDone, stageProgress, stages } from '../data/lessons'
import type { PracticeSession, Song } from '../types'

const song = (id: string, extra: Partial<Song> = {}): Song => ({ id, title: id, artist: 'x', key: 'C 大调', bpm: 80, level: '', source: 'midi', steps: [], ...extra })

describe('settings', () => {
  it('fills defaults and clamps stored values', () => {
    expect(parseSettings(null)).toMatchObject({ theme: 'system', countInBars: 1, metronome: true, density: 'comfortable' })
    expect(parseSettings('{bad')).toMatchObject({ theme: 'system' })
    const parsed = parseSettings(JSON.stringify({ theme: 'dark', countInBars: 5, metronomeVolume: 3, devices: { piano: { keys: 88, transpose: 99, velocityCurve: 'soft' }, c16: { c16Base: 48 } } }))
    expect(parsed.theme).toBe('dark')
    expect(parsed.countInBars).toBe(1)
    expect(parsed.metronomeVolume).toBe(1)
    expect(parsed.devices.piano).toMatchObject({ keys: 88, transpose: 24, velocityCurve: 'soft', latencyMs: 0 })
    expect(parsed.devices.c16.c16Base).toBe(48)
  })

  it('maps keyboard sizes and fits a song', () => {
    expect(keyboardRange(49)).toEqual([36, 84])
    expect(keyboardRange(88)).toEqual([21, 108])
    expect(keyboardRange('fit', [24, 105])).toEqual([24, 108])
    expect(keyboardRange('fit', [60, 67])).toEqual([36, 84])
  })

  it('shapes velocity and measures latency', () => {
    expect(applyVelocityCurve(64, 'normal')).toBe(64)
    expect(applyVelocityCurve(64, 'soft')).toBeGreaterThan(64)
    expect(applyVelocityCurve(64, 'hard')).toBeLessThan(64)
    expect(applyVelocityCurve(10, 'fixed')).toBe(95)
    expect(measureLatency([1, 2, 3, 4], [1.05, 2.06, 3.04, 4.05])).toBe(50)
    expect(measureLatency([1, 2], [1.05])).toBeNull()
  })
})

describe('MIDI multi-track import', () => {
  const file: MidiFile = {
    format: 1, ticksPerBeat: 480, durationTicks: 1920, tempoMap: [{ tick: 0, microsecondsPerBeat: 600000 }],
    keySignature: { sharps: 1, minor: false }, timeSignature: { numerator: 3, denominator: 4 },
    tracks: [
      { index: 0, name: 'tempo', notes: [] },
      { index: 1, name: 'RH', notes: [{ startTick: 0, durationTicks: 480, pitch: 71, velocity: 90, channel: 0 }, { startTick: 480, durationTicks: 480, pitch: 74, velocity: 90, channel: 0 }] },
      { index: 2, name: 'LH', notes: [{ startTick: 0, durationTicks: 960, pitch: 43, velocity: 70, channel: 1 }, { startTick: 0, durationTicks: 960, pitch: 47, velocity: 70, channel: 1 }, { startTick: 0, durationTicks: 960, pitch: 50, velocity: 70, channel: 1 }] },
    ],
  }
  it('guesses hands and reads key and meter', () => {
    expect(defaultRoles(file)).toEqual({ 0: 'off', 1: 'right', 2: 'left' })
    expect(midiKeyAndMeter(file)).toMatchObject({ key: 'G 大调', meter: 3, timeLabel: '3/4' })
    expect(keySignatureName({ sharps: -3, minor: true })).toBe('C 小调')
  })
  it('builds a two-hand song', () => {
    const built = midiToSong(file, defaultRoles(file), { id: 'm', title: 'T' })!
    expect([built.key, built.jianpuKey, built.bpm, built.meter]).toEqual(['G 大调', '1 = G', 100, 3])
    expect(built.score?.filter((note) => note.hand === 'left')).toHaveLength(3)
    expect(built.steps[0]).toMatchObject({ notes: [43, 47, 50, 71], hand: 'both', numeral: '3' })
    expect(midiToSong(file, { 0: 'off', 1: 'off', 2: 'off' }, { id: 'x', title: 'x' })).toBeNull()
    const split = midiToSong(file, { 1: 'split', 2: 'split' }, { id: 's', title: 's' })!
    expect(split.score?.find((note) => note.midi === 71)?.hand).toBe('right')
  })
})

describe('free-play recording', () => {
  it('keeps the last window and turns it into a song', () => {
    const notes = [{ note: 60, start: 0, end: 400 }, { note: 64, start: 20, end: 400 }, { note: 67, start: 40, end: 400 }, { note: 62, start: 1000, end: 1500 }]
    expect(trimRecording(notes, 31000, 30000)).toHaveLength(1)
    const recorded = recordingToSong(notes, { id: 'r', title: 'R', bpm: 60 })!
    expect(recorded.steps.map((step) => step.label)).toEqual(['C', 'D4'])
    expect(recorded.steps[1].beat).toBe(1)
    expect(recorded.score).toHaveLength(4)
    expect(recordingToSong([], { id: 'x', title: 'x', bpm: 60 })).toBeNull()
  })
})

describe('re-import and versions', () => {
  it('overwrites the score but keeps owner metadata', () => {
    const existing = song('leadsheet-a', { title: '我改的名字', tags: ['婚礼'], difficulty: 3, steps: [] })
    const fresh = song('leadsheet-a', { title: '原名', steps: [{ id: '1', notes: [60], label: 'C', numeral: '1' }] })
    const merged = overwriteKeepingMetadata(existing, fresh)
    expect([merged.title, merged.tags, merged.difficulty, merged.steps.length]).toEqual(['我改的名字', ['婚礼'], 3, 1])
    expect(asNewVersion(fresh, ['leadsheet-a', 'leadsheet-a-v2'])).toMatchObject({ id: 'leadsheet-a-v3', title: '原名（版本 3）' })
  })
  it('groups versions of one song in the library', () => {
    const list = [song('a', { title: '诗与娴', source: 'leadsheet', arrangement: 'simple' }), song('b', { title: '诗与娴（钢琴扒谱）', source: 'leadsheet', arrangement: 'piano' }), song('c', { title: '晨光' })]
    expect(versionGroupKey(list[1])).toBe('诗与娴')
    const groups = groupVersions(list)
    expect(groups.map((group) => group.members.length)).toEqual([2, 1])
    expect(groups[0].members.map((member) => versionLabel(member, groups[0].members, (item) => sourceKind(item)))).toEqual(['简易版', '钢琴扒谱'])
  })
})

describe('mastered bars and lessons', () => {
  it('records clean bars and unions them per song', () => {
    const tally = newTally(0)
    tallyHit(tally, undefined, 0); tallyHit(tally, undefined, 1); tallyError(tally, 'wrong', 1); tallyHit(tally, undefined, 2)
    const session = sessionFromTally(tally, { id: 's', songId: 'x', songTitle: 'X', bpm: 80, version: 'score', completed: true, now: 10000, loop: true, hints: false, voice: '右手' })!
    expect(session.cleanBars).toEqual([0, 2])
    expect([session.loop, session.hints, session.voice]).toEqual([true, false, '右手'])
    expect(Array.from(masteredBars([session, { ...session, id: 't', cleanBars: [1] }], 'x')).sort()).toEqual([0, 1, 2])
  })
  it('marks lessons done from finished runs at the target accuracy', () => {
    const run = (songId: string, accuracy: number, extra: Partial<PracticeSession> = {}): PracticeSession => ({ id: songId + accuracy, songId, songTitle: songId, startedAt: '2026-12-10T00:00:00Z', durationSec: 60, accuracy, hit: 1, miss: 0, wrong: 0, bpm: 80, version: 'score', completed: true, ...extra })
    const [scale, find] = stages[0].lessons
    expect(lessonDone(scale, [run('first-scale', 0.9)])).toBe(true)
    expect(lessonDone(scale, [run('first-scale', 0.5)])).toBe(false)
    // "hints off" lessons need a run without hints
    expect(lessonDone(find, [run('morning-motif', 0.9)])).toBe(false)
    expect(lessonDone(find, [run('morning-motif', 0.9, { hints: false })])).toBe(true)
    expect(stageProgress(stages[0], [run('first-scale', 0.9)])).toMatchObject({ done: 1, total: 3, state: 'active' })
    expect(stageProgress(stages[3], [], ['texture', 'sections', 'export']).state).toBe('done')
  })
})
