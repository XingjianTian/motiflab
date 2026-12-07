import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { builtInSongs } from '../data/songs'
import { playTone, setMasterVolume } from '../lib/audio'
import { useMidi } from '../hooks/useMidi'
import type { DeviceKind, Song } from '../types'

type StudioContextValue = {
  device: DeviceKind
  setDevice: (device: DeviceKind) => void
  volume: number
  setVolume: (volume: number) => void
  sidebarCollapsed: boolean
  setSidebarCollapsed: (collapsed: boolean) => void
  immersive: boolean
  setImmersive: (immersive: boolean) => void
  songs: Song[]
  selectedSong: Song
  selectSong: (song: Song) => void
  addSong: (song: Song) => void
  activeNotes: number[]
  hardwareNotes: number[]
  playNote: (note: number, duration?: number) => void
  midi: ReturnType<typeof useMidi>
}

const StudioContext = createContext<StudioContextValue | null>(null)

function readSetting<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key)
    return value === null ? fallback : JSON.parse(value) as T
  } catch { return fallback }
}

export function StudioProvider({ children }: { children: ReactNode }) {
  const [device, setDevice] = useState<DeviceKind>(() => readSetting('motiflab-device', 'piano'))
  const [volume, setVolume] = useState(() => readSetting('motiflab-volume', 0.35))
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [immersive, setImmersive] = useState(false)
  const [customSongs, setCustomSongs] = useState<Song[]>(() => readSetting('motiflab-songs', []))
  const [selectedSong, setSelectedSong] = useState<Song>(builtInSongs[0])
  const [virtualNotes, setVirtualNotes] = useState<number[]>([])
  const [hardwareNotes, setHardwareNotes] = useState<number[]>([])
  const virtualTimers = useRef(new Map<number, number>())

  const handleMidiNote = useCallback((note: number, velocity: number, pressed: boolean) => {
    setHardwareNotes((current) => pressed
      ? Array.from(new Set([...current, note]))
      : current.filter((item) => item !== note))
    if (pressed) playTone(note, velocity / 127, 0.65)
  }, [])
  const midi = useMidi(handleMidiNote)

  useEffect(() => { localStorage.setItem('motiflab-device', JSON.stringify(device)) }, [device])
  useEffect(() => {
    localStorage.setItem('motiflab-volume', JSON.stringify(volume))
    setMasterVolume(volume)
  }, [volume])
  useEffect(() => { localStorage.setItem('motiflab-songs', JSON.stringify(customSongs)) }, [customSongs])

  const playNote = useCallback((note: number, duration = 0.42) => {
    playTone(note, 0.75, duration)
    setVirtualNotes((current) => Array.from(new Set([...current, note])))
    const previous = virtualTimers.current.get(note)
    if (previous) window.clearTimeout(previous)
    virtualTimers.current.set(note, window.setTimeout(() => {
      setVirtualNotes((current) => current.filter((item) => item !== note))
      virtualTimers.current.delete(note)
    }, Math.min(duration * 1000, 650)))
  }, [])

  const value = useMemo<StudioContextValue>(() => ({
    device, setDevice, volume, setVolume, sidebarCollapsed, setSidebarCollapsed,
    immersive, setImmersive, songs: [...builtInSongs, ...customSongs], selectedSong,
    selectSong: setSelectedSong,
    addSong: (song) => { setCustomSongs((current) => [...current, song]); setSelectedSong(song) },
    activeNotes: Array.from(new Set([...virtualNotes, ...hardwareNotes])), hardwareNotes,
    playNote, midi,
  }), [device, volume, sidebarCollapsed, immersive, customSongs, selectedSong, virtualNotes, hardwareNotes, playNote, midi])

  return <StudioContext.Provider value={value}>{children}</StudioContext.Provider>
}

export function useStudio() {
  const context = useContext(StudioContext)
  if (!context) throw new Error('useStudio must be used inside StudioProvider')
  return context
}
