import type { PracticeSession, Song } from '../types'
import { SIMPLE_LEVEL_MARK } from '../data/stored'
import { messages } from '../i18n'
import { keyText, songArtist, songTitle, tagText } from '../i18n/display'
import { recentSongIds } from './sessions'

/** Finer source of a song, for filters and labels. */
export type SourceKind = 'builtin' | 'midi' | 'audio' | 'piano' | 'simple'

export function sourceKind(song: Song, builtInIds?: Set<string>): SourceKind {
  if (builtInIds ? builtInIds.has(song.id) : song.source === 'builtin') return 'builtin'
  if (song.source === 'midi') return 'midi'
  if (song.source === 'audio') return 'audio'
  if (song.source === 'leadsheet') return song.arrangement === 'simple' || song.level?.includes(SIMPLE_LEVEL_MARK) ? 'simple' : 'piano'
  return 'builtin'
}

export type SortKey = 'added' | 'practiced' | 'title' | 'bpm' | 'difficulty'

/** Does the song match a search? Title, artist, tags, key and source all count, as stored and as shown. */
export function matchesQuery(song: Song, query: string, m = messages()) {
  const needle = query.trim().toLowerCase()
  if (!needle) return true
  const haystack = [song.title, song.artist, song.key, song.jianpuKey, ...(song.tags ?? []), m.sources[sourceKind(song)],
    ...(m.lang === 'zh' ? [] : [songTitle(m, song), songArtist(m, song), keyText(m, song.key), ...(song.tags ?? []).map((tag) => tagText(m, tag))])]
    .filter(Boolean).join(' ').toLowerCase()
  return needle.split(/\s+/).every((word) => haystack.includes(word))
}

/** All tags in use, most used first. */
export function allTags(songs: Song[]) {
  const counts = new Map<string, number>()
  songs.forEach((song) => song.tags?.forEach((tag) => counts.set(tag, (counts.get(tag) ?? 0) + 1)))
  return Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh')).map(([tag]) => tag)
}

/**
 * Sort a song list. `order` is the library order (built-ins first, then
 * imports in the order they were added) and breaks ties.
 */
export function sortSongs(songs: Song[], key: SortKey, sessions: PracticeSession[], m = messages()) {
  const order = new Map(songs.map((song, index) => [song.id, index]))
  const tie = (a: Song, b: Song) => order.get(a.id)! - order.get(b.id)!
  const list = [...songs]
  switch (key) {
    case 'added':
      return list.sort((a, b) => (b.addedAt ?? '').localeCompare(a.addedAt ?? '') || order.get(b.id)! - order.get(a.id)!)
    case 'practiced': {
      const recent = recentSongIds(sessions, Infinity)
      const rank = (song: Song) => { const index = recent.indexOf(song.id); return index === -1 ? Infinity : index }
      return list.sort((a, b) => rank(a) - rank(b) || tie(a, b))
    }
    case 'title':
      return list.sort((a, b) => songTitle(m, a).localeCompare(songTitle(m, b), m.lang) || tie(a, b))
    case 'bpm':
      return list.sort((a, b) => a.bpm - b.bpm || tie(a, b))
    case 'difficulty':
      return list.sort((a, b) => (a.difficulty ?? 99) - (b.difficulty ?? 99) || tie(a, b))
  }
}

/** Parse "流行, 婚礼  C16" into distinct tags. */
export function parseTags(text: string) {
  return Array.from(new Set(text.split(/[,，、;；\n]+/).map((tag) => tag.trim()).filter(Boolean))).slice(0, 20)
}

/** Base title shared by versions of one song: "诗与娴（钢琴扒谱）" and "诗与娴" -> "诗与娴". */
export function versionGroupKey(song: Song) {
  return song.title.replace(/[（(][^（）()]*[)）]\s*$/g, '').replace(/[（(][^（）()]*[)）]\s*$/g, '').trim().toLowerCase() || song.id
}

/** Rows of the library: versions of one song share a row (order of first appearance). */
export function groupVersions(songs: Song[]) {
  const groups = new Map<string, Song[]>()
  songs.forEach((song) => {
    const key = versionGroupKey(song)
    groups.set(key, [...(groups.get(key) ?? []), song])
  })
  return Array.from(groups.entries()).map(([key, members]) => ({ key, members }))
}

/** Short label telling versions apart: the source, or the bracketed suffix when sources repeat. */
export function versionLabel(song: Song, members: Song[], kind: (song: Song) => SourceKind, m = messages()) {
  const sameKind = members.filter((member) => kind(member) === kind(song)).length > 1
  const suffix = /[（(]([^（）()]*)[)）]\s*$/.exec(songTitle(m, song))?.[1]
  return sameKind ? suffix ?? m.library.originalVersion : m.sources[kind(song)]
}
