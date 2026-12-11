import { useMemo } from 'react'
import type { Song } from '../../types'

const PALETTE: Record<string, string> = { builtin: '#6f7a63', midi: '#5d6b8a', audio: '#8a6d4d', piano: '#b94527', simple: '#9a5a72' }

/** Generated cover: source colour, the key letter and a tiny piano roll of the opening notes. */
export function SongCover({ song, kind, size = 40 }: { song: Song; kind: string; size?: number }) {
  const roll = useMemo(() => {
    const steps = song.steps.slice(0, 16)
    const notes = steps.flatMap((step) => step.notes)
    if (!notes.length) return []
    const low = Math.min(...notes)
    const span = Math.max(12, Math.max(...notes) - low)
    return steps.flatMap((step, index) => step.notes.map((note) => ({ x: 2 + index * ((size - 4) / 16), y: size - 4 - ((note - low) / span) * (size - 10) })))
  }, [song.steps, size])
  const letter = song.key.match(/^[A-G][♯♭#b]?/)?.[0] ?? song.title.slice(0, 1)
  return (
    <svg className="song-cover" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <rect width={size} height={size} rx={6} fill={PALETTE[kind] ?? PALETTE.builtin} />
      {roll.map((dot, index) => <rect key={index} x={dot.x} y={dot.y} width={(size - 4) / 18} height={2} rx={1} fill="#ffffff" opacity={0.55} />)}
      <text x={5} y={15} fill="#fff" fontSize={12} fontWeight={700}>{letter}</text>
    </svg>
  )
}
