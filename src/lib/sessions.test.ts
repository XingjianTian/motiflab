import { describe, expect, it } from 'vitest'
import {
  accuracyOf, appendSession, hardestBars, newTally, recentSongIds, sessionFromTally, songStats, tallyError, tallyHit, weekSummary,
} from './sessions'
import type { PracticeSession } from '../types'

const session = (id: string, songId: string, startedAt: string, durationSec = 60, accuracy: number | null = 0.8): PracticeSession => ({
  id, songId, songTitle: songId, startedAt, durationSec, accuracy, hit: 8, miss: 1, wrong: 1, bpm: 80, version: 'score', completed: true,
})

describe('practice sessions', () => {
  it('tallies hits, errors per bar and streaks', () => {
    const tally = newTally(0)
    tallyHit(tally); tallyHit(tally, 20)
    tallyError(tally, 'miss', 3)
    tallyHit(tally, -40)
    tallyError(tally, 'wrong', 3)
    tallyError(tally, 'wrong', 1)
    expect([tally.hit, tally.miss, tally.wrong, tally.bestStreak, tally.streak]).toEqual([3, 1, 2, 2, 0])
    expect(accuracyOf(tally)).toBeCloseTo(0.5)
    expect(hardestBars(tally.barErrors)).toEqual([{ bar: 3, errors: 2 }, { bar: 1, errors: 1 }])
  })

  it('turns a tally into a session only when something was judged for long enough', () => {
    const empty = newTally(0)
    expect(sessionFromTally(empty, { id: 'a', songId: 's', songTitle: 'S', bpm: 80, version: 'score', completed: true, now: 60000 })).toBeNull()
    const short = newTally(0)
    tallyHit(short)
    expect(sessionFromTally(short, { id: 'a', songId: 's', songTitle: 'S', bpm: 80, version: 'score', completed: true, now: 2000 })).toBeNull()
    const real = newTally(Date.UTC(2026, 11, 10, 12))
    tallyHit(real, 30); tallyHit(real, 10); tallyError(real, 'miss', 0)
    const stored = sessionFromTally(real, { id: 'b', songId: 's', songTitle: 'S', bpm: 72, version: 'sequence', completed: false, now: Date.UTC(2026, 11, 10, 12, 1, 30) })
    expect(stored).toMatchObject({ id: 'b', songId: 's', durationSec: 90, hit: 2, miss: 1, wrong: 0, avgOffsetMs: 20, bpm: 72, completed: false, startedAt: '2026-12-10T12:00:00.000Z' })
    expect(stored!.accuracy).toBeCloseTo(2 / 3)
  })

  it('keeps the newest sessions and replaces by id', () => {
    const list = [session('1', 'a', '2026-12-01T10:00:00Z'), session('2', 'a', '2026-12-02T10:00:00Z')]
    expect(appendSession(list, session('3', 'b', '2026-12-03T10:00:00Z'), 2).map((item) => item.id)).toEqual(['2', '3'])
    expect(appendSession(list, { ...list[0], durationSec: 5 }).map((item) => [item.id, item.durationSec])).toEqual([['2', 60], ['1', 5]])
  })

  it('summarises the current week from Monday', () => {
    // Thursday 10 December 2026, local time
    const now = new Date(2026, 11, 10, 20)
    const list = [
      session('mon', 'a', new Date(2026, 11, 7, 9).toISOString(), 600),
      session('thu', 'a', new Date(2026, 11, 10, 8).toISOString(), 300),
      session('thu2', 'b', new Date(2026, 11, 10, 9).toISOString(), 120),
      session('lastweek', 'a', new Date(2026, 11, 6, 23).toISOString(), 999),
    ]
    const week = weekSummary(list, now)
    expect(week.minutes).toBe(17)
    expect(week.days).toEqual([true, false, false, true, false, false, false])
    expect([week.activeDays, week.count]).toEqual([2, 3])
    expect(weekSummary([], now)).toMatchObject({ minutes: 0, activeDays: 0, count: 0 })
  })

  it('reports per-song history and recent songs', () => {
    const list = [
      session('1', 'a', '2026-12-01T10:00:00Z', 60, 0.5),
      session('2', 'b', '2026-12-03T10:00:00Z', 60, null),
      session('3', 'a', '2026-12-02T10:00:00Z', 30, 0.9),
    ]
    expect(songStats(list, 'a')).toMatchObject({ count: 2, best: 0.9, totalSeconds: 90 })
    expect(songStats(list, 'a').last?.id).toBe('3')
    expect(songStats(list, 'b').best).toBeNull()
    expect(recentSongIds(list)).toEqual(['b', 'a'])
  })
})
