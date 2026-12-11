import { describe, expect, it } from 'vitest'
import { forgetSongProgress, parsePracticeQuery, parseProgress, practicePath, withSongProgress } from './progress'

describe('practice routing and progress', () => {
  it('builds practice routes: no id is free play', () => {
    expect(practicePath()).toBe('/practice')
    expect(practicePath(null)).toBe('/practice')
    expect(practicePath('leadsheet-诗与娴')).toBe('/practice/leadsheet-%E8%AF%97%E4%B8%8E%E5%A8%B4')
    expect(practicePath('a', { playlist: 'p1', loop: '3-4', hints: 0, autoplay: undefined })).toBe('/practice/a?playlist=p1&loop=3-4&hints=0')
  })

  it('reads link presets', () => {
    expect(parsePracticeQuery('?loop=4-3&hints=0&playlist=p&autoplay=listen')).toEqual({ loopBars: [3, 4], hints: false, playlistId: 'p', autoplay: 'listen' })
    expect(parsePracticeQuery('?loop=5')).toEqual({ loopBars: [5, 5] })
    expect(parsePracticeQuery('?loop=0-2&hints=maybe&autoplay=x')).toEqual({})
  })

  it('stores and restores where each song was left', () => {
    let store = withSongProgress({ songs: {} }, 'a', { index: 12, mode: 'melody', version: 'score', timing: 'rhythm', bpm: 70, hints: false }, 'T1')
    store = withSongProgress(store, 'b', { index: 0, mode: 'full', version: 'sequence', timing: 'wait', bpm: 90 }, 'T2')
    expect(store.lastSongId).toBe('b')
    const restored = parseProgress(JSON.stringify(store))
    expect(restored.songs.a).toEqual({ index: 12, mode: 'melody', version: 'score', timing: 'rhythm', bpm: 70, hints: false, updatedAt: 'T1' })
    expect(forgetSongProgress(restored, 'b')).toEqual({ songs: { a: restored.songs.a } })
  })

  it('survives missing or broken storage', () => {
    expect(parseProgress(null)).toEqual({ songs: {} })
    expect(parseProgress('{oops')).toEqual({ songs: {} })
    expect(parseProgress(JSON.stringify({ lastSongId: 3, songs: { a: { index: 'x' }, b: { index: 2.7, bpm: 60, mode: 'weird' } } })))
      .toEqual({ songs: { b: { index: 2, bpm: 60, mode: 'full', version: 'score', timing: 'wait', updatedAt: new Date(0).toISOString() } } })
  })
})
