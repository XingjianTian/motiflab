import type { PracticeSession, Playlist, Song } from '../types'
import { sanitizePlaylists } from './playlists'
import { sanitizeArrangements, type Arrangement } from './arrange'
import { messages } from '../i18n'
import type { ErrorCode } from '../i18n/errors.zh.ts'
import { CodedError, errorFromBody, type ErrorBody } from './codedError.ts'

/** Client for the dev server's file-backed library (server/libraryBridge.ts). */
const libraryUrl = `${import.meta.env.BASE_URL}api/library`

export type LibrarySnapshot = {
  storage: string
  songs: Song[]
  playlists: Playlist[]
  favorites: string[]
  sessions: PracticeSession[]
  arrangements: Arrangement[]
}

async function readJson<T>(response: Response, fallback: ErrorCode): Promise<T> {
  const result = await response.json() as T & ErrorBody
  if (!response.ok) throw errorFromBody(result, fallback)
  return result
}

/** Older library files (and older bridges) only have songs; the rest defaults to empty. */
export function normalizeSnapshot(raw: Partial<LibrarySnapshot> & { storage: string }): LibrarySnapshot {
  return {
    storage: raw.storage,
    songs: Array.isArray(raw.songs) ? raw.songs : [],
    playlists: sanitizePlaylists(raw.playlists),
    favorites: Array.isArray(raw.favorites) ? raw.favorites.filter((id) => typeof id === 'string') : [],
    sessions: Array.isArray(raw.sessions) ? raw.sessions.filter((item) => item && typeof item.songId === 'string') : [],
    arrangements: sanitizeArrangements(raw.arrangements),
  }
}

/** There is no library service at all (static deploy): songs live in this browser. */
export class LibraryUnavailableError extends CodedError {
  constructor() { super('libraryUnavailable') }
}

/**
 * Read the library. A missing service throws LibraryUnavailableError; a service
 * that answers with an error (e.g. the Drive file could not be read) throws a
 * plain Error, which must not be mistaken for "no library": the songs are still there.
 */
export async function fetchLibrary(fetcher: typeof fetch = fetch): Promise<LibrarySnapshot> {
  const response = await fetcher(libraryUrl, { cache: 'no-store' })
  const isJson = response.headers.get('content-type')?.includes('json')
  if (!isJson) throw new LibraryUnavailableError()
  const body = await response.json() as LibrarySnapshot & ErrorBody
  if (!response.ok || typeof body.storage !== 'string') {
    throw body.error ? new CodedError('libraryRead', {}, errorFromBody(body, 'serviceError')) : new CodedError('libraryRead', { detail: `HTTP ${response.status}` })
  }
  return normalizeSnapshot(body)
}

/** fetchLibrary with a few retries for server errors (a cloud file still downloading). */
export async function fetchLibraryWithRetry(delays = [800, 2000, 4000], fetcher: typeof fetch = fetch, wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await fetchLibrary(fetcher)
    } catch (error) {
      if (error instanceof LibraryUnavailableError || attempt >= delays.length) throw error
      await wait(delays[attempt])
    }
  }
}

export async function saveLibrarySong(song: Song): Promise<Song> {
  const response = await fetch(`${libraryUrl}/songs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(song),
  })
  return readJson<Song>(response, 'saveSong')
}

/** Remove a song; with `withFiles` its score folder goes to the library's .trash folder. */
export async function deleteLibrarySong(id: string, withFiles: boolean, keepalive = false) {
  const response = await fetch(`${libraryUrl}/songs/${encodeURIComponent(id)}${withFiles ? '?files=1' : ''}`, { method: 'DELETE', keepalive })
  return readJson<{ ok: boolean; trashed: string | null }>(response, 'deleteSong')
}

export async function saveCollections(collections: { playlists?: Playlist[]; favorites?: string[] }) {
  const response = await fetch(`${libraryUrl}/collections`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(collections),
  })
  return readJson<{ playlists: Playlist[]; favorites: string[] }>(response, 'savePlaylists')
}

export async function saveSession(session: PracticeSession) {
  const response = await fetch(`${libraryUrl}/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(session),
    keepalive: true,
  })
  return readJson<PracticeSession>(response, 'saveSession')
}

export async function saveArrangementRemote(arrangement: Arrangement) {
  const response = await fetch(`${libraryUrl}/arrangements/${encodeURIComponent(arrangement.id)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(arrangement) })
  return readJson<{ ok: boolean }>(response, 'saveArrangement')
}
export async function deleteArrangementRemote(id: string) {
  const response = await fetch(`${libraryUrl}/arrangements/${encodeURIComponent(id)}`, { method: 'DELETE' })
  return readJson<{ ok: boolean }>(response, 'deleteArrangement')
}

export type SongFile = { name: string; kind: string; url: string }
export async function fetchSongFiles(id: string): Promise<SongFile[]> {
  const response = await fetch(`${libraryUrl}/songs/${encodeURIComponent(id)}/files`, { cache: 'no-store' })
  if (!response.ok) return []
  return (await response.json() as { files: SongFile[] }).files
}

/** Insert or replace by id, keeping the original position of an existing song. */
export function upsertSong(songs: Song[], song: Song) {
  const index = songs.findIndex((item) => item.id === song.id)
  return index >= 0 ? songs.map((item, i) => (i === index ? song : item)) : [...songs, song]
}

/** Move songs that only exist in this browser into the shared library. */
export async function migrateLocalSongs(snapshot: LibrarySnapshot, localSongs: Song[]) {
  let songs = snapshot.songs
  for (const song of localSongs.filter((item) => !snapshot.songs.some((saved) => saved.id === item.id))) {
    songs = upsertSong(songs, await saveLibrarySong(song))
  }
  return songs
}

/** Where songs are saved, in words: "Google Drive · MusicScore", a folder path, or this browser. */
export function storageLabel(storage: string | null, m = messages()) {
  if (storage === null) return m.common.thisBrowser
  if (storage.includes('/CloudStorage/GoogleDrive-')) return `Google Drive · ${storage.split('/').pop()}`
  return storage
}

export async function libraryAction(action: 'reveal' | 'backup') {
  const response = await fetch(`${libraryUrl}/${action}`, { method: 'POST' })
  return readJson<{ ok: boolean; backup?: string | null }>(response, action === 'reveal' ? 'revealFailed' : 'backupFailed')
}

/** Download the library file (from the server, or built from this browser's data). */
export async function exportLibraryFile(storage: string | null, local: { songs: Song[]; playlists: Playlist[]; favorites: string[]; sessions: PracticeSession[] }) {
  const name = `motiflab-library-${new Date().toISOString().slice(0, 10)}.json`
  const blob = storage === null
    ? new Blob([JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), ...local }, null, 1)], { type: 'application/json' })
    : await (await fetch(`${libraryUrl}/export`, { cache: 'no-store' })).blob()
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function importLibraryFile(file: File) {
  let parsed: unknown
  try { parsed = JSON.parse(await file.text()) } catch { throw new CodedError('notJson') }
  const response = await fetch(`${libraryUrl}/import`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(parsed) })
  return readJson<{ ok: boolean; backup: string | null; songs: number; updated: number; playlists: number; sessions: number }>(response, 'importFailed')
}
