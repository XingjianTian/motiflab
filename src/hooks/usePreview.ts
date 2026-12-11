import { useCallback, useEffect, useRef, useState } from 'react'
import { useStudio } from '../context/StudioContext'
import { scoreOf } from '../lib/score'
import type { Song } from '../types'

/** In-place audition of the first bars of a song (library rows and drawer). */
export function usePreview(bars = 8) {
  const { playNote } = useStudio()
  const [playingId, setPlayingId] = useState<string | null>(null)
  const timers = useRef<number[]>([])
  const stoppers = useRef<Array<() => void>>([])

  const stop = useCallback(() => {
    timers.current.forEach((timer) => window.clearTimeout(timer))
    stoppers.current.forEach((stopTone) => stopTone())
    timers.current = []
    stoppers.current = []
    setPlayingId(null)
  }, [])
  useEffect(() => stop, [stop])

  const toggle = useCallback((song: Song) => {
    const wasPlaying = playingId === song.id
    stop()
    if (wasPlaying) return
    const spbMs = 60000 / song.bpm
    const limit = (song.meter ?? 4) * bars
    const notes = scoreOf(song).filter((note) => note.beat < limit)
    if (!notes.length) return
    const first = Math.min(...notes.map((note) => note.beat))
    let end = 0
    notes.forEach((note) => {
      const at = (note.beat - first) * spbMs
      end = Math.max(end, at + note.duration * spbMs)
      timers.current.push(window.setTimeout(() => {
        stoppers.current.push(playNote(note.midi, Math.max(0.15, note.duration * spbMs / 1000 * 0.95)))
      }, at))
    })
    timers.current.push(window.setTimeout(stop, end + 150))
    setPlayingId(song.id)
  }, [bars, playNote, playingId, stop])

  return { playingId, toggle, stop }
}
