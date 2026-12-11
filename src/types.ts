export type DeviceKind = 'piano' | 'c16'

export type PracticeStep = {
  id: string
  notes: number[]
  label: string
  numeral: string
  duration?: number
  hand?: 'left' | 'right' | 'both'
  /** Position in the piece, in beats (when known) */
  beat?: number
  /** Chord symbol that starts at this step (transcribed piano scores) */
  chord?: string
  /** True when the step carries a note of the sung melody (transcribed piano scores) */
  melody?: boolean
}

/** A note with its real length, as written in the score. */
export type ScoreNote = {
  beat: number
  duration: number
  midi: number
  hand: 'left' | 'right'
  /** 1–127, from the transcription; missing for older songs */
  velocity?: number
  /** Note of the sung melody, written on top of the right hand */
  melody?: boolean
}

export type Song = {
  id: string
  title: string
  artist: string
  key: string
  bpm: number
  level: string
  source: 'builtin' | 'midi' | 'audio' | 'leadsheet'
  /** Jianpu reference, e.g. "1 = G" */
  jianpuKey?: string
  /** Generated two-hand score (PDF) served by the local leadsheet bridge */
  scoreUrl?: string
  leadsheetId?: string
  /** Which song-to-piano pipeline made the score: full transcription or the simplified lead sheet */
  arrangement?: 'piano' | 'simple'
  /** Full timed score; when missing it is derived from the steps */
  score?: ScoreNote[]
  meter?: number
  steps: PracticeStep[]
  lastPlayed?: string
  /** Sung passages of a transcribed song, in beats (drawn on the bar minimap) */
  vocalSections?: { beat: number; duration: number }[]
  /** 1 (easiest) – 5, set by the owner in the library */
  difficulty?: number
  tags?: string[]
  /** Free-form notes from the library detail drawer */
  notes?: string
  /** ISO time the song entered the library */
  addedAt?: string
}

/** A named, ordered list of songs ("本周练习", "婚礼曲目"…). */
export type Playlist = {
  id: string
  name: string
  songIds: string[]
  createdAt: string
  updatedAt?: string
}

/** One practice run: written when a follow-along run ends or is stopped. */
export type PracticeSession = {
  id: string
  songId: string
  songTitle: string
  /** ISO time the run started */
  startedAt: string
  durationSec: number
  /** 0–1; null when nothing was judged */
  accuracy: number | null
  hit: number
  miss: number
  wrong: number
  /** mean timing offset of hits in milliseconds (rhythm mode) */
  avgOffsetMs?: number
  bpm: number
  version: 'sequence' | 'score'
  /** true when the run reached the end of the piece or of the loop */
  completed: boolean
  /** bars (0-based) played in this run without a single error; drives the library progress bar */
  cleanBars?: number[]
  /** practised inside an A-B loop */
  loop?: boolean
  /** target hints were shown on the keys */
  hints?: boolean
  /** 双手 / 右手 / 左手 / 旋律 */
  voice?: string

}

export const noteName = (note: number) => {
  const names = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']
  return `${names[note % 12]}${Math.floor(note / 12) - 1}`
}
