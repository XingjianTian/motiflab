import { describe, expect, it } from 'vitest'
import {
  addToPlaylist, createPlaylist, deletePlaylist, forgetSong, moveInPlaylist, playlistNeighbours, removeFromPlaylist,
  renamePlaylist, sanitizePlaylists, toggleFavorite, uniqueName,
} from './playlists'

const now = '2026-12-10T00:00:00.000Z'

describe('playlists', () => {
  it('creates, renames and deletes', () => {
    let lists = createPlaylist([], '本周练习', 'p1', now)
    lists = createPlaylist(lists, '  ', 'p2', now)
    expect(lists.map((item) => item.name)).toEqual(['本周练习', '新歌单'])
    expect(uniqueName(lists, '新歌单')).toBe('新歌单 2')
    lists = renamePlaylist(lists, 'p2', '婚礼曲目', now)
    expect(renamePlaylist(lists, 'p2', '   ', now)).toBe(lists)
    expect(lists[1].name).toBe('婚礼曲目')
    expect(deletePlaylist(lists, 'p1').map((item) => item.id)).toEqual(['p2'])
  })

  it('adds without duplicates, removes, reorders', () => {
    let lists = createPlaylist([], 'A', 'p', now)
    lists = addToPlaylist(lists, 'p', ['a', 'b', 'a'], now)
    lists = addToPlaylist(lists, 'p', ['b', 'c'], now)
    expect(lists[0].songIds).toEqual(['a', 'b', 'c'])
    expect(moveInPlaylist(lists, 'p', 0, 2, now)[0].songIds).toEqual(['b', 'c', 'a'])
    expect(moveInPlaylist(lists, 'p', 2, -5, now)[0].songIds).toEqual(['c', 'a', 'b'])
    expect(moveInPlaylist(lists, 'p', 1, 1, now)).toEqual(lists)
    expect(removeFromPlaylist(lists, 'p', 'b', now)[0].songIds).toEqual(['a', 'c'])
    expect(forgetSong([...lists, { ...lists[0], id: 'q' }], 'a').map((item) => item.songIds)).toEqual([['b', 'c'], ['b', 'c']])
  })

  it('walks a playlist in order, skipping missing songs', () => {
    const playlist = { id: 'p', name: 'P', createdAt: now, songIds: ['a', 'gone', 'b', 'c'] }
    const exists = (id: string) => id !== 'gone'
    expect(playlistNeighbours(playlist, 'a', exists)).toEqual({ previous: undefined, next: 'b', position: 0, total: 3 })
    expect(playlistNeighbours(playlist, 'c', exists)).toEqual({ previous: 'b', next: undefined, position: 2, total: 3 })
    expect(playlistNeighbours(undefined, 'a').total).toBe(0)
  })

  it('toggles favourites and reads stored playlists defensively', () => {
    expect(toggleFavorite(['a'], 'b')).toEqual(['a', 'b'])
    expect(toggleFavorite(['a', 'b'], 'a')).toEqual(['b'])
    expect(sanitizePlaylists(undefined)).toEqual([])
    expect(sanitizePlaylists([{ id: 'p', name: 'P', songIds: ['a', 3] }, { id: 1 }, null])).toEqual([{ id: 'p', name: 'P', songIds: ['a'] }])
  })
})
