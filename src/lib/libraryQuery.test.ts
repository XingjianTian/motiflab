import { describe, expect, it } from 'vitest'
import { allTags, matchesQuery, parseTags, sortSongs, sourceKind } from './libraryQuery'
import { applySongEdit, attachedFolder, duplicateSong, parseKey, renumberSteps } from './songMeta'
import type { PracticeSession, Song } from '../types'

const song = (id: string, extra: Partial<Song> = {}): Song => ({
  id, title: id, artist: 'x', key: 'C 大调', bpm: 80, level: '', source: 'midi', steps: [], ...extra,
})

describe('library search, filters and sorting', () => {
  it('splits sources finely', () => {
    expect(sourceKind(song('a', { source: 'builtin' }))).toBe('builtin')
    expect(sourceKind(song('a', { source: 'leadsheet', arrangement: 'piano' }))).toBe('piano')
    expect(sourceKind(song('a', { source: 'leadsheet', level: '自选曲 · 柱式和弦' }))).toBe('simple')
    expect(sourceKind(song('a', { source: 'audio' }))).toBe('audio')
    expect(sourceKind(song('copy', { source: 'builtin' }), new Set(['other']))).toBe('builtin')
  })

  it('matches title, tags and key', () => {
    const tagged = song('诗与娴', { tags: ['婚礼', '流行'], key: 'G 大调' })
    expect(matchesQuery(tagged, '婚礼')).toBe(true)
    expect(matchesQuery(tagged, 'g 大调')).toBe(true)
    expect(matchesQuery(tagged, '诗 流行')).toBe(true)
    expect(matchesQuery(tagged, '爵士')).toBe(false)
    expect(allTags([tagged, song('b', { tags: ['流行'] })])).toEqual(['流行', '婚礼'])
    expect(parseTags('流行, 婚礼，流行、 C16')).toEqual(['流行', '婚礼', 'C16'])
  })

  it('sorts by practice, title, tempo, difficulty and date added', () => {
    const songs = [song('b', { bpm: 90, difficulty: 3, addedAt: '2026-12-02' }), song('a', { bpm: 60, addedAt: '2026-12-03' }), song('c', { bpm: 120, difficulty: 1 })]
    const sessions = [{ songId: 'c', startedAt: '2026-12-09' }, { songId: 'b', startedAt: '2026-12-01' }] as PracticeSession[]
    expect(sortSongs(songs, 'practiced', sessions).map((item) => item.id)).toEqual(['c', 'b', 'a'])
    expect(sortSongs(songs, 'title', sessions).map((item) => item.id)).toEqual(['a', 'b', 'c'])
    expect(sortSongs(songs, 'bpm', sessions).map((item) => item.id)).toEqual(['a', 'b', 'c'])
    expect(sortSongs(songs, 'difficulty', sessions).map((item) => item.id)).toEqual(['c', 'b', 'a'])
    expect(sortSongs(songs, 'added', sessions).map((item) => item.id)).toEqual(['a', 'b', 'c'])
  })
})

describe('song metadata editing', () => {
  it('parses keys and placeholders', () => {
    expect(parseKey('G 大调')?.label).toBe('G 大调')
    expect(parseKey('E♭ 小调')?.label).toBe('E♭ 小调')
    expect(parseKey('F# minor')?.label).toBe('F♯ 小调')
    expect(parseKey('调性待校对')).toBeNull()
    expect(parseKey('原曲调性')).toBeNull()
  })

  it('renumbers jianpu when the key changes and keeps chord symbols', () => {
    const steps = [
      { id: '1', notes: [67], label: 'G', numeral: '1' },
      { id: '2', notes: [62, 67, 71], label: 'G', numeral: '5 · 1 · 3' },
      { id: '3', notes: [43, 47, 50], label: 'G', numeral: 'G' },
    ]
    expect(renumberSteps(steps, 0).map((step) => step.numeral)).toEqual(['5', '2 · 5 · 7', 'G'])
    const edited = applySongEdit(song('m', { key: '原曲调性', steps }), { key: 'C 大调', bpm: 999, title: '  ', tags: ['a'] })
    expect([edited.key, edited.jianpuKey, edited.bpm, edited.title, edited.steps[0].numeral]).toEqual(['C 大调', '1 = C', 300, 'm', '5'])
    expect(applySongEdit(song('m', { key: 'A 小调' }), { key: 'A 小调' }).jianpuKey).toBeUndefined()
    expect(applySongEdit(song('m'), { key: 'A 小调' }).jianpuKey).toBe('1 = C')
  })

  it('duplicates with a fresh id and title', () => {
    const copy = duplicateSong(song('a', { title: '诗与娴' }), 'copy-1', ['诗与娴（副本）'], 'T')
    expect([copy.id, copy.title, copy.addedAt]).toEqual(['copy-1', '诗与娴（副本 2）', 'T'])
    expect(duplicateSong(song('b', { source: 'builtin' }), 'c', []).source).toBe('midi')
    expect(attachedFolder({ scoreUrl: '/motiflab/api/library/files/%E8%AF%97/%E8%AF%97.pdf' })).toBe('诗')
    expect(attachedFolder({ scoreUrl: '/motiflab/api/leadsheet/files/x/y.pdf' })).toBeNull()
  })
})
