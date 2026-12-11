/**
 * Where you left each song: position, voice, version, timing and tempo, plus
 * the last song you practised. Kept in this browser (localStorage); the
 * practice route `#/practice/:songId` names the song itself.
 */

export type SongProgress = {
  index: number
  mode: 'full' | 'melody' | 'chords' | 'tune'
  version: 'sequence' | 'score'
  timing: 'wait' | 'rhythm'
  bpm: number
  hints?: boolean
  updatedAt: string
}

export type ProgressStore = { lastSongId?: string; songs: Record<string, SongProgress> }

const STORAGE_KEY = 'motiflab-progress'

export function parseProgress(raw: string | null): ProgressStore {
  if (!raw) return { songs: {} }
  try {
    const value = JSON.parse(raw) as Partial<ProgressStore>
    const songs: Record<string, SongProgress> = {}
    Object.entries(value.songs ?? {}).forEach(([id, entry]) => {
      if (!entry || typeof entry !== 'object') return
      const item = entry as Partial<SongProgress>
      if (typeof item.index !== 'number' || typeof item.bpm !== 'number') return
      songs[id] = {
        index: Math.max(0, Math.floor(item.index)),
        mode: item.mode === 'melody' || item.mode === 'chords' || item.mode === 'tune' ? item.mode : 'full',
        version: item.version === 'sequence' ? 'sequence' : 'score',
        timing: item.timing === 'rhythm' ? 'rhythm' : 'wait',
        bpm: item.bpm,
        ...(typeof item.hints === 'boolean' ? { hints: item.hints } : {}),
        updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : new Date(0).toISOString(),
      }
    })
    return { ...(typeof value.lastSongId === 'string' ? { lastSongId: value.lastSongId } : {}), songs }
  } catch {
    return { songs: {} }
  }
}

export function readProgress(): ProgressStore {
  try { return parseProgress(localStorage.getItem(STORAGE_KEY)) } catch { return { songs: {} } }
}

export function writeProgress(store: ProgressStore) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(store)) } catch { /* storage blocked: progress lasts for this visit */ }
}

export function withSongProgress(store: ProgressStore, songId: string, progress: Omit<SongProgress, 'updatedAt'>, now = new Date().toISOString()): ProgressStore {
  return { lastSongId: songId, songs: { ...store.songs, [songId]: { ...progress, updatedAt: now } } }
}

export function forgetSongProgress(store: ProgressStore, songId: string): ProgressStore {
  const songs = { ...store.songs }
  delete songs[songId]
  return { ...(store.lastSongId && store.lastSongId !== songId ? { lastSongId: store.lastSongId } : {}), songs }
}

/** Route of the practice page: free play without a song. */
export function practicePath(songId?: string | null, query?: Record<string, string | number | undefined>) {
  const base = songId ? `/practice/${encodeURIComponent(songId)}` : '/practice'
  const params = new URLSearchParams()
  Object.entries(query ?? {}).forEach(([key, value]) => { if (value !== undefined && value !== '') params.set(key, String(value)) })
  const search = params.toString()
  return search ? `${base}?${search}` : base
}

/** Options a link can preset on the practice page: `?loop=3-4&hints=0&playlist=…&autoplay=listen`. */
export type PracticeQuery = {
  loopBars?: [number, number]; hints?: boolean; playlistId?: string; autoplay?: 'listen' | 'practice'
  /** 声部 preset: full / melody (right hand) / chords (left hand) / tune */
  mode?: SongProgress['mode']
  /** 节奏 preset */
  rhythm?: 'wait' | 'rhythm' | 'step'
}

export function parsePracticeQuery(search: string | URLSearchParams): PracticeQuery {
  const params = typeof search === 'string' ? new URLSearchParams(search) : search
  const query: PracticeQuery = {}
  const loop = /^(\d+)(?:-(\d+))?$/.exec(params.get('loop') ?? '')
  if (loop) {
    const first = Number(loop[1])
    const last = Number(loop[2] ?? loop[1])
    if (first >= 1 && last >= 1) query.loopBars = first <= last ? [first, last] : [last, first]
  }
  const hints = params.get('hints')
  if (hints === '0' || hints === '1') query.hints = hints === '1'
  const playlist = params.get('playlist')
  if (playlist) query.playlistId = playlist
  const autoplay = params.get('autoplay')
  if (autoplay === 'listen' || autoplay === 'practice') query.autoplay = autoplay
  const mode = params.get('mode')
  if (mode === 'full' || mode === 'melody' || mode === 'chords' || mode === 'tune') query.mode = mode
  const rhythm = params.get('rhythm')
  if (rhythm === 'wait' || rhythm === 'rhythm' || rhythm === 'step') query.rhythm = rhythm
  return query
}
