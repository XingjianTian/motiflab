import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { builtInIds, builtInSongs } from '../data/songs'
import { errorText, errorTx, tx, type Text } from '../i18n'
import { CodedError } from '../lib/codedError.ts'
import { playTone, preloadPiano, setMasterVolume } from '../lib/audio'
import { useMidi } from '../hooks/useMidi'
import { useSettings } from '../hooks/useSettings'
import { applyVelocityCurve, KEYBOARD_PIANO } from '../lib/settings'
import {
  deleteArrangementRemote, deleteLibrarySong, fetchLibraryWithRetry, LibraryUnavailableError, migrateLocalSongs, saveArrangementRemote, saveCollections, saveLibrarySong, saveSession, upsertSong,
} from '../lib/library'
import type { Arrangement } from '../lib/arrange'
import { forgetSong, toggleFavorite as toggleFavoriteIn } from '../lib/playlists'
import { forgetSongProgress, readProgress, withSongProgress, writeProgress, type ProgressStore, type SongProgress } from '../lib/progress'
import { appendSession } from '../lib/sessions'
import type { DeviceKind, PracticeSession, Playlist, Song } from '../types'

/** How long a deleted song can be brought back before it is really removed. */
export const UNDO_DELETE_MS = 10000

type StudioContextValue = {
  device: DeviceKind
  setDevice: (device: DeviceKind) => void
  volume: number
  setVolume: (volume: number) => void
  sidebarCollapsed: boolean
  setSidebarCollapsed: (collapsed: boolean) => void
  immersive: boolean
  setImmersive: (immersive: boolean) => void
  /** Built-in lessons followed by the library, without songs waiting to be deleted */
  songs: Song[]
  findSong: (id: string | undefined | null) => Song | undefined
  isBuiltIn: (song: Song) => boolean
  /** True once the library answered (or turned out to be unavailable) */
  libraryLoaded: boolean
  /** Save a new or changed song; resolves with the saved copy */
  saveSong: (song: Song) => Promise<Song>
  /** Hide a song now and remove it after UNDO_DELETE_MS; returns undo */
  deleteSong: (song: Song, withFiles: boolean) => () => void
  /** Folder holding the shared library file, or null while songs live in this browser only */
  libraryStorage: string | null
  libraryError: Text
  /** True while the library service answered with an error (songs are not shown, but not lost) */
  libraryFailed: boolean
  /** Try reading the library again */
  reloadLibrary: () => void
  playlists: Playlist[]
  setPlaylists: (change: (current: Playlist[]) => Playlist[]) => void
  favorites: string[]
  toggleFavorite: (songId: string) => void
  sessions: PracticeSession[]
  recordSession: (session: PracticeSession) => void
  progress: ProgressStore
  saveProgress: (songId: string, progress: Omit<SongProgress, 'updatedAt'>) => void
  /** The song practised last, if it still exists */
  lastSong: Song | null
  activeNotes: number[]
  hardwareNotes: number[]
  /** last input events (MIDI and computer keyboard), newest first */
  inputLog: InputEvent[]
  /** velocity of each held hardware note */
  heldVelocity: Record<number, number>
  /** octave of the computer-keyboard piano (A = C of this octave) */
  keyboardOctave: number
  /** library writes: in flight, last success, last failure (with retry) */
  saveState: SaveState
  /** Studio arrangements, kept in the library file */
  arrangements: Arrangement[]
  saveArrangement: (arrangement: Arrangement) => Promise<void>
  deleteArrangement: (id: string) => void
  /** Delete several songs at once (one undo for all) */
  deleteSongs: (songs: Song[], withFiles: boolean) => () => void
  playNote: (note: number, duration?: number) => () => void
  midi: ReturnType<typeof useMidi>
}

export type InputEvent = { id: number; note: number; velocity: number; channel: number; pressed: boolean; source: 'midi' | 'keyboard'; at: number }
export type SaveState = { pending: number; lastSavedAt: number | null; error: Text; retry: (() => void) | null }

const StudioContext = createContext<StudioContextValue | null>(null)

function readSetting<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key)
    return value === null ? fallback : JSON.parse(value) as T
  } catch { return fallback }
}
function writeSetting(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* storage blocked */ }
}

export function StudioProvider({ children }: { children: ReactNode }) {
  const [device, setDevice] = useState<DeviceKind>(() => readSetting('motiflab-device', 'piano'))
  // the range is 0–100 %; older versions allowed up to 200 %
  const [volume, setVolume] = useState(() => Math.min(1, readSetting('motiflab-volume', 0.35)))
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [immersive, setImmersive] = useState(false)
  const [customSongs, setCustomSongs] = useState<Song[]>(() => readSetting('motiflab-songs', []))
  const [playlists, setPlaylistState] = useState<Playlist[]>(() => readSetting('motiflab-playlists', []))
  const [favorites, setFavorites] = useState<string[]>(() => readSetting('motiflab-favorites', []))
  const [sessions, setSessions] = useState<PracticeSession[]>(() => readSetting('motiflab-sessions', []))
  const [arrangements, setArrangements] = useState<Arrangement[]>(() => readSetting('motiflab-arrangements', []))
  const [progress, setProgress] = useState<ProgressStore>(readProgress)
  const [pendingDeletes, setPendingDeletes] = useState<string[]>([])
  const [libraryStorage, setLibraryStorage] = useState<string | null>(null)
  const [libraryLoaded, setLibraryLoaded] = useState(false)
  const [libraryError, setLibraryError] = useState<Text>('')
  const libraryStorageRef = useRef<string | null>(null)
  const deleteTimers = useRef(new Map<string, { timer: number; commit: (keepalive?: boolean) => void }>())
  const [virtualNotes, setVirtualNotes] = useState<number[]>([])
  const [hardwareNotes, setHardwareNotes] = useState<number[]>([])
  const virtualTimers = useRef(new Map<number, number>())

  const { settings } = useSettings()
  const [inputLog, setInputLog] = useState<InputEvent[]>([])
  const [heldVelocity, setHeldVelocity] = useState<Record<number, number>>({})
  const [keyboardOctave, setKeyboardOctave] = useState(4)
  const eventId = useRef(0)
  const keyboardOctaveRef = useRef(keyboardOctave)
  useEffect(() => { keyboardOctaveRef.current = keyboardOctave }, [keyboardOctave])
  const deviceRef = useRef({ device, settings })
  useEffect(() => { deviceRef.current = { device, settings } })

  /** One note on/off from any input; MIDI goes through the device's transpose and velocity curve. */
  const handleInput = useCallback((rawNote: number, rawVelocity: number, pressed: boolean, channel: number, source: 'midi' | 'keyboard') => {
    const config = deviceRef.current.settings.devices[deviceRef.current.device]
    const note = Math.min(127, Math.max(0, rawNote + (source === 'midi' ? config.transpose : 0)))
    const velocity = source === 'midi' ? applyVelocityCurve(rawVelocity, config.velocityCurve) : rawVelocity
    setHardwareNotes((current) => pressed
      ? Array.from(new Set([...current, note]))
      : current.filter((item) => item !== note))
    setHeldVelocity((current) => {
      const next = { ...current }
      if (pressed) next[note] = velocity
      else delete next[note]
      return next
    })
    setInputLog((current) => [{ id: eventId.current++, note, velocity, channel, pressed, source, at: Date.now() }, ...current].slice(0, 10))
    if (pressed) playTone(note, velocity / 127, 0.65)
  }, [])
  const handleMidiNote = useCallback((note: number, velocity: number, pressed: boolean, channel: number) => handleInput(note, velocity, pressed, channel, 'midi'), [handleInput])
  const midi = useMidi(handleMidiNote)

  // computer keyboard as a piano (settings): A W S E D … play, Z / X shift octaves
  useEffect(() => {
    if (!settings.computerKeyboard) return
    const held = new Map<string, number>()
    const typing = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
    const onDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || typing(event.target)) return
      const key = event.key.toLowerCase()
      if (key === 'z' || key === 'x') { setKeyboardOctave((octave) => Math.min(7, Math.max(1, octave + (key === 'x' ? 1 : -1)))); event.preventDefault(); return }
      const offset = KEYBOARD_PIANO[key]
      if (offset === undefined) return
      event.preventDefault()
      if (event.repeat || held.has(key)) return
      const note = (keyboardOctaveRef.current + 1) * 12 + offset
      held.set(key, note)
      handleInput(note, 90, true, 1, 'keyboard')
    }
    const onUp = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase()
      const note = held.get(key)
      if (note === undefined) return
      held.delete(key)
      handleInput(note, 0, false, 1, 'keyboard')
    }
    const release = () => { held.forEach((note) => handleInput(note, 0, false, 1, 'keyboard')); held.clear() }
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    window.addEventListener('blur', release)
    return () => {
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('keyup', onUp)
      window.removeEventListener('blur', release)
      release()
    }
  }, [settings.computerKeyboard, handleInput])

  // every library write goes through track(): the storage chip shows saving / saved / failed + retry
  const [saveState, setSaveState] = useState<SaveState>({ pending: 0, lastSavedAt: null, error: '', retry: null })
  const trackRef = useRef<<T,>(write: () => Promise<T>) => Promise<T>>(null!)
  const track = useCallback(<T,>(write: () => Promise<T>): Promise<T> => {
    setSaveState((current) => ({ ...current, pending: current.pending + 1 }))
    return write().then((result) => {
      setSaveState((current) => ({ pending: Math.max(0, current.pending - 1), lastSavedAt: Date.now(), error: '', retry: null }))
      return result
    }, (error: unknown) => {
      setSaveState((current) => ({
        ...current, pending: Math.max(0, current.pending - 1),
        error: errorTx(error, 'saveFailed'),
        retry: () => { void trackRef.current(write).catch(() => undefined) },
      }))
      throw error
    })
  }, [])
  useEffect(() => { trackRef.current = track }, [track])

  // decode the piano samples in the background so the first demo already sounds like a piano
  useEffect(() => { void preloadPiano() }, [])
  useEffect(() => { writeSetting('motiflab-device', device) }, [device])
  useEffect(() => {
    writeSetting('motiflab-volume', volume)
    setMasterVolume(volume)
  }, [volume])
  // Songs live in the local library folder when the dev server provides one;
  // otherwise (static deploy) they fall back to this browser's localStorage.
  // A library service that answers with an error is NOT "no service": the songs
  // still exist, so show the error with a retry instead of an emptied library.
  const [libraryFailed, setLibraryFailed] = useState(false)
  const [libraryAttempt, setLibraryAttempt] = useState(0)
  const reloadLibrary = useCallback(() => { setLibraryError(''); setLibraryAttempt((value) => value + 1) }, [])
  useEffect(() => {
    let active = true
    fetchLibraryWithRetry()
      .then(async (snapshot) => {
        const songs = await migrateLocalSongs(snapshot, readSetting<Song[]>('motiflab-songs', []))
        if (!active) return
        libraryStorageRef.current = snapshot.storage
        setLibraryStorage(snapshot.storage)
        setLibraryFailed(false)
        setLibraryError('')
        setCustomSongs(songs)
        setPlaylistState(snapshot.playlists)
        setFavorites(snapshot.favorites)
        setSessions(snapshot.sessions)
        setArrangements(snapshot.arrangements)
        try { localStorage.removeItem('motiflab-songs') } catch { /* storage blocked */ }
      })
      .catch((error: unknown) => {
        // no library service: keep browser storage
        if (!active || error instanceof LibraryUnavailableError) return
        setLibraryFailed(true)
        setLibraryError(tx((m) => `${errorText(m, error, 'libraryReadPlain')} ${m.library.notLost}`))
      })
      .finally(() => { if (active) setLibraryLoaded(true) })
    return () => { active = false }
  }, [libraryAttempt])
  // browser-only mode keeps everything in localStorage. While the library
  // service is failing, only songs made meanwhile are kept (they move into the
  // library on the next successful load); the other keys are left alone.
  useEffect(() => {
    if (!libraryLoaded || libraryStorage !== null) return
    writeSetting('motiflab-songs', customSongs)
    if (libraryFailed) return
    writeSetting('motiflab-playlists', playlists)
    writeSetting('motiflab-favorites', favorites)
    writeSetting('motiflab-sessions', sessions)
    writeSetting('motiflab-arrangements', arrangements)
  }, [customSongs, playlists, favorites, sessions, arrangements, libraryStorage, libraryLoaded, libraryFailed])
  useEffect(() => { writeProgress(progress) }, [progress])

  const saveSong = useCallback(async (song: Song) => {
    const stamped = song.addedAt ? song : { ...song, addedAt: new Date().toISOString() }
    setCustomSongs((current) => upsertSong(current, stamped))
    if (libraryStorageRef.current === null) return stamped
    try {
      const saved = await track(() => saveLibrarySong(stamped))
      setLibraryError('')
      setCustomSongs((current) => upsertSong(current, saved))
      return saved
    } catch (error) {
      setLibraryError(errorTx(error, 'saveSong'))
      throw error instanceof Error ? error : new CodedError('saveSong')
    }
  }, [track])

  const persistCollections = useCallback((collections: { playlists?: Playlist[]; favorites?: string[] }) => {
    if (libraryStorageRef.current === null) return
    track(() => saveCollections(collections))
      .then(() => setLibraryError(''))
      .catch((error: unknown) => setLibraryError(errorTx(error, 'savePlaylists')))
  }, [track])

  // functional updates may run twice in StrictMode, so persistence reads the committed value
  const collectionsReady = useRef(false)
  const lastSavedCollections = useRef('')
  useEffect(() => {
    if (!libraryLoaded) return
    const serialized = JSON.stringify({ playlists, favorites })
    if (!collectionsReady.current) {
      collectionsReady.current = true
      lastSavedCollections.current = serialized
      return
    }
    if (serialized === lastSavedCollections.current) return
    lastSavedCollections.current = serialized
    persistCollections({ playlists, favorites })
  }, [playlists, favorites, libraryLoaded, persistCollections])

  const setPlaylists = useCallback((change: (current: Playlist[]) => Playlist[]) => setPlaylistState(change), [])
  const toggleFavorite = useCallback((songId: string) => setFavorites((current) => toggleFavoriteIn(current, songId)), [])

  const recordSession = useCallback((session: PracticeSession) => {
    setSessions((current) => appendSession(current, session))
    if (libraryStorageRef.current === null) return
    track(() => saveSession(session)).catch((error: unknown) => setLibraryError(errorTx(error, 'saveSession')))
  }, [track])

  const saveProgress = useCallback((songId: string, entry: Omit<SongProgress, 'updatedAt'>) => {
    setProgress((current) => withSongProgress(current, songId, entry))
  }, [])

  const deleteSong = useCallback((song: Song, withFiles: boolean) => {
    if (builtInIds.has(song.id)) return () => undefined
    setPendingDeletes((current) => Array.from(new Set([...current, song.id])))
    const commit = (keepalive = false) => {
      deleteTimers.current.delete(song.id)
      setCustomSongs((current) => current.filter((item) => item.id !== song.id))
      setPlaylistState((current) => forgetSong(current, song.id))
      setFavorites((current) => current.filter((id) => id !== song.id))
      setProgress((current) => forgetSongProgress(current, song.id))
      setPendingDeletes((current) => current.filter((id) => id !== song.id))
      if (libraryStorageRef.current === null) return
      // the server also drops the song from playlists and favorites
      track(() => deleteLibrarySong(song.id, withFiles, keepalive))
        .then(() => setLibraryError(''))
        .catch((error: unknown) => setLibraryError(errorTx(error, 'deleteSong')))
    }
    const timer = window.setTimeout(() => commit(), UNDO_DELETE_MS)
    deleteTimers.current.set(song.id, { timer, commit })
    return () => {
      const pending = deleteTimers.current.get(song.id)
      if (!pending) return
      window.clearTimeout(pending.timer)
      deleteTimers.current.delete(song.id)
      setPendingDeletes((current) => current.filter((id) => id !== song.id))
    }
  }, [track])

  const saveArrangement = useCallback(async (arrangement: Arrangement) => {
    setArrangements((current) => [...current.filter((item) => item.id !== arrangement.id), arrangement])
    if (libraryStorageRef.current === null) return
    await track(() => saveArrangementRemote(arrangement))
  }, [track])
  const deleteArrangement = useCallback((id: string) => {
    setArrangements((current) => current.filter((item) => item.id !== id))
    if (libraryStorageRef.current !== null) track(() => deleteArrangementRemote(id)).catch((error: unknown) => setLibraryError(errorTx(error, 'deleteArrangement')))
  }, [track])

  const deleteSongs = useCallback((list: Song[], withFiles: boolean) => {
    const undos = list.map((song) => deleteSong(song, withFiles))
    return () => undos.forEach((undo) => undo())
  }, [deleteSong])

  // leaving the page inside the undo window still deletes what was deleted
  useEffect(() => {
    const flush = () => deleteTimers.current.forEach(({ timer, commit }) => { window.clearTimeout(timer); commit(true) })
    window.addEventListener('pagehide', flush)
    return () => window.removeEventListener('pagehide', flush)
  }, [])

  const playNote = useCallback((note: number, duration = 0.42) => {
    const stopTone = playTone(note, 0.75, duration)
    setVirtualNotes((current) => Array.from(new Set([...current, note])))
    const previous = virtualTimers.current.get(note)
    if (previous) window.clearTimeout(previous)
    const timer = window.setTimeout(() => {
      setVirtualNotes((current) => current.filter((item) => item !== note))
      virtualTimers.current.delete(note)
    }, Math.min(duration * 1000, 650))
    virtualTimers.current.set(note, timer)
    return () => {
      stopTone()
      if (virtualTimers.current.get(note) !== timer) return
      window.clearTimeout(timer)
      virtualTimers.current.delete(note)
      setVirtualNotes((current) => current.filter((item) => item !== note))
    }
  }, [])

  const songs = useMemo(() => [...builtInSongs, ...customSongs].filter((song) => !pendingDeletes.includes(song.id)), [customSongs, pendingDeletes])
  const findSong = useCallback((id: string | undefined | null) => (id ? songs.find((song) => song.id === id) : undefined), [songs])
  const isBuiltIn = useCallback((song: Song) => builtInIds.has(song.id), [])
  const lastSong = findSong(progress.lastSongId) ?? null
  const activeNotes = useMemo(() => Array.from(new Set([...virtualNotes, ...hardwareNotes])), [virtualNotes, hardwareNotes])

  const value = useMemo<StudioContextValue>(() => ({
    device, setDevice, volume, setVolume, sidebarCollapsed, setSidebarCollapsed,
    immersive, setImmersive, songs, findSong, isBuiltIn, libraryLoaded, saveSong, deleteSong, deleteSongs,
    libraryStorage, libraryError, libraryFailed, reloadLibrary, playlists, setPlaylists, favorites, toggleFavorite,
    sessions, recordSession, progress, saveProgress, lastSong,
    activeNotes, hardwareNotes, playNote, midi, inputLog, heldVelocity, keyboardOctave, saveState,
    arrangements, saveArrangement, deleteArrangement,
  }), [arrangements, saveArrangement, deleteArrangement, device, volume, sidebarCollapsed, immersive, songs, findSong, isBuiltIn, libraryLoaded, saveSong, deleteSong, deleteSongs,
    libraryStorage, libraryError, libraryFailed, reloadLibrary, playlists, setPlaylists, favorites, toggleFavorite, sessions, recordSession,
    progress, saveProgress, lastSong, activeNotes, hardwareNotes, playNote, midi, inputLog, heldVelocity, keyboardOctave, saveState])

  return <StudioContext.Provider value={value}>{children}</StudioContext.Provider>
}

export function useStudio() {
  const context = useContext(StudioContext)
  if (!context) throw new Error('useStudio must be used inside StudioProvider')
  return context
}
