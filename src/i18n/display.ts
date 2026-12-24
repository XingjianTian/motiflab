import {
  ARRANGEMENT_SUFFIX, ARTISTS, COPY_ARTIST_SUFFIX, COPY_TITLE_PATTERN, DRUM_LABELS, EAR_TITLES, FREE_PLAY, KEY_ORIGINAL, KEY_TO_CHECK, MAJOR,
  MINOR, NEW_ARRANGEMENT, NEW_PLAYLIST, NUMBERED_SECTION_PATTERN, PAD_LABEL_PATTERN, PROGRESSION_TITLES, SECTIONS, TAGS, TRACKS, VERSION_TITLE_PATTERN,
} from '../data/stored'
import { builtInSongs } from '../data/songs'
import type { Arrangement } from '../lib/arrange'
import type { PracticeSession, Song } from '../types'
import type { Messages } from './zh'

/**
 * How stored values are shown. Text the app wrote itself (built-in lessons,
 * default names, keys) is translated here and only here; anything the owner
 * typed or imported comes back untouched. Chinese shows the stored value as is.
 */
const builtInTitles = new Map(builtInSongs.map((song) => [song.id, song.title]))
const idOfTitle = new Map(builtInSongs.map((song) => [song.title, song.id]))

/** id whose stored value is `value` */
const idOf = <T extends string>(stored: Record<T, string>, value: string) => (Object.keys(stored) as T[]).find((id) => stored[id] === value)

/** "G 大调" → "G major"; keys written any other way stay as they are. */
export function keyText(m: Messages, key: string) {
  if (m.lang === 'zh') return key
  if (key === KEY_TO_CHECK) return m.chords.keyToCheck
  if (key === KEY_ORIGINAL) return m.chords.keyOriginal
  const match = new RegExp(`^([A-G][#♯b♭]?)\\s*(${MAJOR}|${MINOR})$`).exec(key.trim())
  if (!match) return key
  return match[2] === MINOR ? m.chords.minor(match[1]) : m.chords.major(match[1])
}

/** "12/24 20:15" of a recording's title, in the interface language */
function recordingWhen(m: Messages, stored: string) {
  const match = /^(\d+)\/(\d+) (\d+):(\d+)$/.exec(stored)
  if (!match) return null
  const [month, day, hour, minute] = match.slice(1).map(Number)
  // a leap year, so 2/29 stays 2/29; the year is not shown
  return new Intl.DateTimeFormat(m.locale, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(2024, month - 1, day, hour, minute))
}

/** Titles the app composes: copies, versions, recordings, progressions, ear training. `null` when it is not one of them. */
function composedTitle(m: Messages, title: string): string | null {
  const inner = (base: string) => {
    const id = idOfTitle.get(base)
    return id ? m.stored.songs[id] : composedTitle(m, base) ?? base
  }
  const copy = COPY_TITLE_PATTERN.exec(title)
  if (copy) return m.stored.copy(inner(copy[1]), Number(copy[2] ?? 1))
  const version = VERSION_TITLE_PATTERN.exec(title)
  if (version) return m.stored.version(inner(version[1]), Number(version[2]))
  if (title.startsWith(`${FREE_PLAY} `)) {
    const when = recordingWhen(m, title.slice(FREE_PLAY.length + 1))
    if (when) return m.stored.recording(when)
  }
  const ear = idOf(EAR_TITLES, title)
  if (ear) return m.theory.earTitles[ear]
  for (const [id, name] of Object.entries(PROGRESSION_TITLES)) {
    const match = title.startsWith(`${name} `) ? /^([ivIV–]+)（([^（）]+)）$/.exec(title.slice(name.length + 1)) : null
    if (match) return m.theory.progressionTitle(m.theory.progressions[id].name, match[1], keyText(m, match[2]))
  }
  return null
}

function titleText(m: Messages, songId: string, title: string) {
  if (m.lang === 'zh') return title
  if (builtInTitles.get(songId) === title) return m.stored.songs[songId]
  return composedTitle(m, title) ?? title
}

export const songTitle = (m: Messages, song: Pick<Song, 'id' | 'title'>) => titleText(m, song.id, song.title)
/** Title kept in a practice record (the song itself may be gone). */
export const sessionTitle = (m: Messages, session: Pick<PracticeSession, 'songId' | 'songTitle'>) => titleText(m, session.songId, session.songTitle)

export function songArtist(m: Messages, song: Pick<Song, 'artist'>) {
  if (m.lang === 'zh') return song.artist
  const copied = song.artist.endsWith(COPY_ARTIST_SUFFIX)
  const id = idOf(ARTISTS, copied ? song.artist.slice(0, -COPY_ARTIST_SUFFIX.length) : song.artist)
  if (!id) return song.artist
  return copied ? m.stored.artistCopy(m.stored.artists[id]) : m.stored.artists[id]
}

export function tagText(m: Messages, tag: string) {
  const id = m.lang === 'zh' ? undefined : idOf(TAGS, tag)
  return id ? m.stored.tags[id] : tag
}

/** "新歌单", "新歌单 2" are default names; everything else is the owner's */
export function playlistName(m: Messages, name: string) {
  if (m.lang === 'zh') return name
  const match = new RegExp(`^${NEW_PLAYLIST}(?: (\\d+))?$`).exec(name)
  return match ? m.stored.playlist(Number(match[1] ?? 1)) : name
}

export function sectionName(m: Messages, name: string) {
  if (m.lang === 'zh') return name
  const id = idOf(SECTIONS, name)
  if (id) return m.stored.sections[id]
  const numbered = NUMBERED_SECTION_PATTERN.exec(name)
  return numbered ? m.stored.section(Number(numbered[1])) : name
}

export function trackName(m: Messages, name: string) {
  if (m.lang === 'zh') return name
  // added tracks are numbered: "低音 2"
  const [, base, number] = /^(.*?)( \d+)?$/s.exec(name)!
  const id = idOf(TRACKS, base)
  return id ? `${m.stored.tracks[id]}${number ?? ''}` : name
}

export function arrangementName(m: Messages, name: string) {
  if (m.lang === 'zh') return name
  if (name === NEW_ARRANGEMENT) return m.stored.arrangement
  if (!name.endsWith(ARRANGEMENT_SUFFIX)) return name
  const title = name.slice(0, -ARRANGEMENT_SUFFIX.length)
  const id = idOfTitle.get(title)
  return m.stored.arrangementOf(id ? m.stored.songs[id] : composedTitle(m, title) ?? title)
}

/** An arrangement with its default names written out, for exported files. */
export const shownArrangement = (m: Messages, arrangement: Arrangement): Arrangement => ({
  ...arrangement,
  name: arrangementName(m, arrangement.name),
  sections: arrangement.sections.map((section) => ({ ...section, name: sectionName(m, section.name) })),
  tracks: arrangement.tracks.map((track) => ({ ...track, name: trackName(m, track.name) })),
})

/** Label of a practice step: note and chord names pass through (with a plain separator), the drum lessons' labels are translated. */
export function stepLabel(m: Messages, label: string) {
  if (m.lang === 'zh') return label
  const drum = idOf(DRUM_LABELS, label)
  if (drum) return m.stored.drums[drum]
  const pad = PAD_LABEL_PATTERN.exec(label)
  return pad ? m.stored.pad(Number(pad[1])) : label.replaceAll(' ｜ ', ' | ')
}

/**
 * What an edited field stores. Fields show translated default names; text left
 * as shown keeps the stored value, so a translation never enters the library.
 */
export const storedText = (typed: string, stored: string, shown: (value: string) => string) => (typed === shown(stored) ? stored : typed)

/** Tags typed in the interface language, back to the stored ones. */
export const storedTag = (m: Messages, typed: string) => {
  const id = m.lang === 'zh' ? undefined : (Object.keys(TAGS) as (keyof typeof TAGS)[]).find((tag) => m.stored.tags[tag].toLowerCase() === typed.toLowerCase())
  return id ? TAGS[id] : typed
}
