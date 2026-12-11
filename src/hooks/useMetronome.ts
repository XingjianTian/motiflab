import { useEffect } from 'react'
import { audioTime, playClick } from '../lib/audio'

/** A free-running click on the Web Audio clock while `on` is true. */
export function useMetronome(on: boolean, bpm: number, meter = 4) {
  useEffect(() => {
    if (!on) return
    const spb = 60 / bpm
    let next = audioTime() + 0.1
    let beat = 0
    const tick = () => {
      const horizon = audioTime() + 0.2
      while (next < horizon) {
        playClick(beat % meter === 0, next)
        next += spb
        beat += 1
      }
    }
    tick()
    const timer = window.setInterval(tick, 40)
    return () => window.clearInterval(timer)
  }, [on, bpm, meter])
}
