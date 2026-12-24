import type { Playlist } from '../types'
import { NEW_PLAYLIST } from '../data/stored'

/** Pure helpers for playlists; the caller stores the result. */

export function createPlaylist(playlists: Playlist[], name: string, id: string, now = new Date().toISOString()): Playlist[] {
  const trimmed = name.trim() || uniqueName(playlists, NEW_PLAYLIST)
  return [...playlists, { id, name: trimmed, songIds: [], createdAt: now, updatedAt: now }]
}

/** "新歌单", "新歌单 2", … */
export function uniqueName(playlists: Playlist[], base: string) {
  const names = new Set(playlists.map((playlist) => playlist.name))
  if (!names.has(base)) return base
  let index = 2
  while (names.has(`${base} ${index}`)) index += 1
  return `${base} ${index}`
}

const touch = (playlist: Playlist, change: Partial<Playlist>, now: string): Playlist => ({ ...playlist, ...change, updatedAt: now })

export function renamePlaylist(playlists: Playlist[], id: string, name: string, now = new Date().toISOString()) {
  const trimmed = name.trim()
  if (!trimmed) return playlists
  return playlists.map((playlist) => (playlist.id === id ? touch(playlist, { name: trimmed }, now) : playlist))
}

export const deletePlaylist = (playlists: Playlist[], id: string) => playlists.filter((playlist) => playlist.id !== id)

/** Add songs to the end of a playlist, skipping ones already in it. */
export function addToPlaylist(playlists: Playlist[], id: string, songIds: string[], now = new Date().toISOString()) {
  return playlists.map((playlist) => {
    if (playlist.id !== id) return playlist
    const fresh = songIds.filter((songId, index) => !playlist.songIds.includes(songId) && songIds.indexOf(songId) === index)
    return fresh.length ? touch(playlist, { songIds: [...playlist.songIds, ...fresh] }, now) : playlist
  })
}

export function removeFromPlaylist(playlists: Playlist[], id: string, songId: string, now = new Date().toISOString()) {
  return playlists.map((playlist) => (playlist.id === id && playlist.songIds.includes(songId)
    ? touch(playlist, { songIds: playlist.songIds.filter((item) => item !== songId) }, now)
    : playlist))
}

/** Remove a song from every playlist (after it is deleted from the library). */
export function forgetSong(playlists: Playlist[], songId: string) {
  return playlists.map((playlist) => (playlist.songIds.includes(songId)
    ? { ...playlist, songIds: playlist.songIds.filter((item) => item !== songId) }
    : playlist))
}

/** Move the song at `from` to position `to` inside one playlist. */
export function moveInPlaylist(playlists: Playlist[], id: string, from: number, to: number, now = new Date().toISOString()) {
  return playlists.map((playlist) => {
    if (playlist.id !== id) return playlist
    const songIds = [...playlist.songIds]
    if (from < 0 || from >= songIds.length) return playlist
    const target = Math.max(0, Math.min(to, songIds.length - 1))
    if (target === from) return playlist
    const [moved] = songIds.splice(from, 1)
    songIds.splice(target, 0, moved)
    return touch(playlist, { songIds }, now)
  })
}

/** Neighbours of a song while playing a playlist in order (songs that no longer exist are skipped). */
export function playlistNeighbours(playlist: Playlist | undefined, songId: string, exists: (id: string) => boolean = () => true) {
  if (!playlist) return { previous: undefined, next: undefined, position: -1, total: 0 }
  const ids = playlist.songIds.filter(exists)
  const position = ids.indexOf(songId)
  return {
    previous: position > 0 ? ids[position - 1] : undefined,
    next: position >= 0 && position < ids.length - 1 ? ids[position + 1] : undefined,
    position,
    total: ids.length,
  }
}

export const toggleFavorite = (favorites: string[], songId: string) => (favorites.includes(songId)
  ? favorites.filter((id) => id !== songId)
  : [...favorites, songId])

/** Keep only well-formed playlists from a stored document (older files have none). */
export function sanitizePlaylists(value: unknown): Playlist[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is Playlist => Boolean(item) && typeof item.id === 'string' && typeof item.name === 'string' && Array.isArray(item.songIds))
    .map((item) => ({ ...item, songIds: item.songIds.filter((songId): songId is string => typeof songId === 'string') }))
}
