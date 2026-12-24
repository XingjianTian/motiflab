import type { PracticeSession } from '../types'
import { messages } from '../i18n'

/** Runs shorter than this with nothing judged are not worth a record. */
export const MIN_SESSION_SECONDS = 5
/** Most sessions kept in the library file; older ones are dropped first. */
export const MAX_SESSIONS = 5000

export type SessionTally = {
  startedAt: number
  hit: number
  miss: number
  wrong: number
  /** timing offsets (ms) of hits judged in rhythm mode */
  offsets: number[]
  /** bar index (0-based) -> misses + wrong notes */
  barErrors: Map<number, number>
  /** current and best run of consecutive correct notes */
  streak: number
  bestStreak: number
  /** bars that had at least one judged note */
  touchedBars: Set<number>
}

export const newTally = (now = Date.now()): SessionTally => ({
  startedAt: now, hit: 0, miss: 0, wrong: 0, offsets: [], barErrors: new Map(), streak: 0, bestStreak: 0, touchedBars: new Set(),
})

export function tallyHit(tally: SessionTally, offsetMs?: number, bar?: number) {
  tally.hit += 1
  if (bar !== undefined && bar >= 0) tally.touchedBars.add(bar)
  tally.streak += 1
  tally.bestStreak = Math.max(tally.bestStreak, tally.streak)
  if (offsetMs !== undefined) tally.offsets.push(offsetMs)
}

export function tallyError(tally: SessionTally, type: 'miss' | 'wrong', bar: number | undefined) {
  if (type === 'miss') tally.miss += 1
  else tally.wrong += 1
  tally.streak = 0
  if (bar !== undefined && bar >= 0) {
    tally.barErrors.set(bar, (tally.barErrors.get(bar) ?? 0) + 1)
    tally.touchedBars.add(bar)
  }
}

export const judged = (counts: { hit: number; miss: number; wrong: number }) => counts.hit + counts.miss + counts.wrong

/** Share of judged notes that were right, 0–1, or null when nothing was judged. */
export function accuracyOf(counts: { hit: number; miss: number; wrong: number }) {
  const total = judged(counts)
  return total ? counts.hit / total : null
}

export const formatAccuracy = (accuracy: number | null | undefined) => (accuracy === null || accuracy === undefined ? '—' : `${Math.round(accuracy * 100)}%`)

/** Bars with the most errors, worst first (ties: earlier bar first). */
export function hardestBars(barErrors: Map<number, number>, count = 3) {
  return Array.from(barErrors.entries())
    .filter(([, errors]) => errors > 0)
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, count)
    .map(([bar, errors]) => ({ bar, errors }))
}

export function averageOffset(offsets: number[]) {
  return offsets.length ? Math.round(offsets.reduce((sum, value) => sum + value, 0) / offsets.length) : undefined
}

/** Turn a finished tally into a stored session, or null when it is too thin to keep. */
export function sessionFromTally(tally: SessionTally, details: {
  id: string; songId: string; songTitle: string; bpm: number; version: PracticeSession['version']; completed: boolean; now?: number
  loop?: boolean; hints?: boolean; voice?: string
}): PracticeSession | null {
  const now = details.now ?? Date.now()
  const durationSec = Math.max(0, Math.round((now - tally.startedAt) / 1000))
  if (!judged(tally) || durationSec < MIN_SESSION_SECONDS) return null
  const avgOffsetMs = averageOffset(tally.offsets)
  return {
    id: details.id,
    songId: details.songId,
    songTitle: details.songTitle,
    startedAt: new Date(tally.startedAt).toISOString(),
    durationSec,
    accuracy: accuracyOf(tally),
    hit: tally.hit,
    miss: tally.miss,
    wrong: tally.wrong,
    ...(avgOffsetMs === undefined ? {} : { avgOffsetMs }),
    bpm: details.bpm,
    version: details.version,
    completed: details.completed,
    cleanBars: Array.from(tally.touchedBars).filter((bar) => !tally.barErrors.get(bar)).sort((a, b) => a - b),
    ...(details.loop !== undefined ? { loop: details.loop } : {}),
    ...(details.hints !== undefined ? { hints: details.hints } : {}),
    ...(details.voice ? { voice: details.voice } : {}),
  }
}

/** Bars played cleanly in any session of a song: mastered / total for the library progress bar. */
export function masteredBars(sessions: PracticeSession[], songId: string) {
  const bars = new Set<number>()
  sessions.forEach((session) => { if (session.songId === songId) session.cleanBars?.forEach((bar) => bars.add(bar)) })
  return bars
}

/** Sessions that started today (local time). */
export function todaysSessions(sessions: PracticeSession[], now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  return sessions.filter((session) => new Date(session.startedAt).getTime() >= start)
}

/** Append, keeping at most MAX_SESSIONS (newest kept). */
export function appendSession(sessions: PracticeSession[], session: PracticeSession, max = MAX_SESSIONS) {
  const next = [...sessions.filter((item) => item.id !== session.id), session]
  return next.length > max ? next.slice(next.length - max) : next
}

/** Monday 00:00 (local time) of the week containing `now`. */
export function weekStart(now: Date) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const weekday = (start.getDay() + 6) % 7 // Monday = 0
  start.setDate(start.getDate() - weekday)
  return start
}

/** Minutes practised this week and which days (Mon…Sun) have at least one session. */
export function weekSummary(sessions: PracticeSession[], now = new Date()) {
  const start = weekStart(now).getTime()
  const end = start + 7 * 86400000
  const days = Array.from({ length: 7 }, () => false)
  let seconds = 0
  let count = 0
  sessions.forEach((session) => {
    const time = new Date(session.startedAt).getTime()
    if (!(time >= start && time < end)) return
    seconds += session.durationSec
    count += 1
    const date = new Date(time)
    days[(date.getDay() + 6) % 7] = true
  })
  return { minutes: Math.round(seconds / 60), seconds, days, activeDays: days.filter(Boolean).length, count }
}

/** Practice history of one song: number of runs, best and latest accuracy, last time. */
export function songStats(sessions: PracticeSession[], songId: string) {
  const own = sessions.filter((session) => session.songId === songId)
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
  const accuracies = own.map((session) => session.accuracy).filter((value): value is number => value !== null)
  return {
    count: own.length,
    best: accuracies.length ? Math.max(...accuracies) : null,
    last: own.at(-1) ?? null,
    totalSeconds: own.reduce((sum, session) => sum + session.durationSec, 0),
  }
}

/** Song ids by most recent session, newest first, without duplicates. */
export function recentSongIds(sessions: PracticeSession[], limit = 8) {
  const seen = new Set<string>()
  const ids: string[] = []
  for (const session of [...sessions].sort((a, b) => b.startedAt.localeCompare(a.startedAt))) {
    if (seen.has(session.songId)) continue
    seen.add(session.songId)
    ids.push(session.songId)
    if (ids.length >= limit) break
  }
  return ids
}

/** Time of day: "20:15" in Chinese, "8:15 PM" in English */
export const clockTime = (time: Date, m = messages()) => new Intl.DateTimeFormat(m.locale, m.lang === 'zh'
  ? { hour: '2-digit', minute: '2-digit', hour12: false }
  : { hour: 'numeric', minute: '2-digit' }).format(time)

/** When the library was last saved: "20:15" / "8:15 PM" */
export const savedClock = (at: number, m = messages()) => new Date(at).toLocaleTimeString(m.locale, { hour: m.lang === 'zh' ? '2-digit' : 'numeric', minute: '2-digit' })

/** "just now", "3 min ago", "yesterday, 8:15 PM", "December 3" in the interface language */
export function relativeTime(iso: string, now = new Date(), m = messages()) {
  const time = new Date(iso)
  const diff = (now.getTime() - time.getTime()) / 1000
  if (!Number.isFinite(diff)) return ''
  if (diff < 60) return m.time.justNow
  if (diff < 3600) return m.time.minutesAgo(Math.floor(diff / 60))
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const clock = clockTime(time, m)
  if (time.getTime() >= startOfToday) return m.time.today(clock)
  if (time.getTime() >= startOfToday - 86400000) return m.time.yesterday(clock)
  return new Intl.DateTimeFormat(m.locale, { month: 'long', day: 'numeric' }).format(time)
}

export function formatDuration(seconds: number, m = messages()) {
  if (seconds < 60) return m.time.seconds(seconds)
  const minutes = Math.round(seconds / 60)
  return minutes < 60 ? m.time.minutes(minutes) : m.time.hours(Math.floor(minutes / 60), minutes % 60)
}
