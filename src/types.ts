export type DeviceKind = 'piano' | 'c16'

export type PracticeStep = {
  id: string
  notes: number[]
  label: string
  numeral: string
  duration?: number
  hand?: 'left' | 'right' | 'both'
}

export type Song = {
  id: string
  title: string
  artist: string
  key: string
  bpm: number
  level: string
  source: 'builtin' | 'midi' | 'audio'
  steps: PracticeStep[]
  lastPlayed?: string
}

export const noteName = (note: number) => {
  const names = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']
  return `${names[note % 12]}${Math.floor(note / 12) - 1}`
}
