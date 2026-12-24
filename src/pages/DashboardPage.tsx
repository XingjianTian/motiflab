import { ArrowRight, Check, Headphones, KeyboardMusic, LibraryBig, LightbulbOff, LoaderCircle, Play, Repeat } from 'lucide-react'
import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ScoreRibbon } from '../components/ScoreRibbon'
import { SongCover } from '../components/ui/SongCover'
import { useStudio } from '../context/StudioContext'
import { C_MAJOR } from '../data/stored'
import { useMessages, type Messages } from '../i18n'
import { keyText, sessionTitle, songArtist, songTitle } from '../i18n/display'
import { useJobs } from '../hooks/useJobs'
import { sourceKind } from '../lib/libraryQuery'
import { barOfBeat } from '../lib/loop'
import { practicePath } from '../lib/progress'
import { stepBeats } from '../lib/score'
import { formatAccuracy, formatDuration, recentSongIds, relativeTime, songStats, todaysSessions, weekSummary } from '../lib/sessions'
import type { Song } from '../types'

const today = (m: Messages) => new Intl.DateTimeFormat(m.locale, { month: 'long', day: 'numeric', weekday: 'long' }).format(new Date())

/** Songs whose demo played to the end today (plan step 01). */
function listenedToday() {
  try {
    const stored = JSON.parse(localStorage.getItem('motiflab-listened') ?? '{}') as { date?: string; songs?: string[] }
    return stored.date === new Date().toDateString() ? stored.songs ?? [] : []
  } catch { return [] }
}

export function DashboardPage() {
  const m = useMessages()
  const navigate = useNavigate()
  const { lastSong, songs, progress, sessions, device, findSong, isBuiltIn } = useStudio()
  const { jobs } = useJobs()
  const week = weekSummary(sessions)
  const song = lastSong
  // the plan works on the song you were on, or the first lesson
  const planSong = song ?? songs[0]
  const saved = song ? progress.songs[song.id] : undefined
  const stats = song ? songStats(sessions, song.id) : null

  const position = useMemo(() => {
    if (!song || !saved) return null
    const index = Math.min(saved.index, song.steps.length - 1)
    // bar numbers are only exact when the saved position counts every step
    const exact = saved.version === 'score' || saved.mode === 'full'
    const bar = exact ? barOfBeat(stepBeats(song.steps)[index] ?? 0, song.meter ?? 4) : null
    return { index, bar }
  }, [song, saved])

  const ribbon = useMemo(() => {
    if (!song) return null
    const index = position?.index ?? 0
    const start = Math.max(0, Math.min(index - 2, song.steps.length - 8))
    return { steps: song.steps.slice(start, start + 8), current: index - start }
  }, [song, position])

  // recent row: practised lately, then newly added imports
  const recentSongs = useMemo(() => {
    const ids = Array.from(new Set([...recentSongIds(sessions, 6), ...songs.filter((item) => item.addedAt).sort((a, b) => (b.addedAt ?? '').localeCompare(a.addedAt ?? '')).map((item) => item.id)]))
    return ids.map((id) => findSong(id)).filter((item): item is Song => Boolean(item)).slice(0, 5)
  }, [sessions, songs, findSong])
  const recentSessions = useMemo(() => [...sessions].sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, 4), [sessions])
  const activeJobs = jobs.filter((job) => job.stage !== 'done' && job.stage !== 'failed')

  // plan steps are ticked from today's record
  const todays = todaysSessions(sessions).filter((session) => session.songId === planSong.id)
  const loopStart = (position?.bar ?? 0) + 1
  const plan = [
    { id: 'listen', icon: Headphones, title: m.dashboard.listenTitle, detail: m.dashboard.listenDetail, to: practicePath(planSong.id, { autoplay: 'listen' }), done: listenedToday().includes(planSong.id) },
    { id: 'loop', icon: Repeat, title: m.dashboard.loopTitle, detail: m.dashboard.loopDetail(loopStart, loopStart + 1, device === 'piano'), to: practicePath(planSong.id, { loop: `${loopStart}-${loopStart + 1}`, rhythm: 'wait' }), done: todays.some((session) => session.loop) },
    { id: 'full', icon: LightbulbOff, title: m.dashboard.fullTitle, detail: m.dashboard.fullDetail, to: practicePath(planSong.id, { hints: 0, rhythm: 'rhythm', mode: 'full' }), done: todays.some((session) => session.completed && session.hints === false && !session.loop) },
  ]
  const doneCount = plan.filter((step) => step.done).length

  return (
    <div className="dashboard-page page-enter">
      <header className="page-title-row">
        <div><h1>{m.dashboard.title}</h1><p className="page-subtitle">{today(m)}</p></div>
        <p className="page-title-meta">{week.count ? m.dashboard.week(week.activeDays, formatDuration(week.seconds, m)) : m.dashboard.weekNone}</p>
      </header>

      <section className="continue-section">
        <div className="section-topline"><span>{m.dashboard.continue}</span>{song && <span>{keyText(m, song.key)} · {song.bpm} BPM</span>}</div>
        <div className="continue-grid">
          {song ? (
            <div className="piece-copy">
              <p className="piece-index">
                {saved
                  ? position?.bar !== null && position?.bar !== undefined
                    ? m.dashboard.stoppedAtBar(position.bar + 1, relativeTime(saved.updatedAt, undefined, m))
                    : m.dashboard.stoppedAtStep(position!.index + 1, relativeTime(saved.updatedAt, undefined, m))
                  : m.dashboard.lastOpened}
              </p>
              <h2>{songTitle(m, song)}</h2>
              <p className="piece-artist">{songArtist(m, song)}</p>
              <p className="piece-stats">
                {stats && stats.count
                  ? m.dashboard.stats(stats.count, formatAccuracy(stats.best), formatAccuracy(stats.last?.accuracy))
                  : m.dashboard.noRuns}
              </p>
              <div className="piece-actions">
                <button className="primary-button" onClick={() => navigate(practicePath(song.id))}><Play size={17} fill="currentColor" />{m.dashboard.continue}</button>
                <button className="text-button" onClick={() => navigate('/library')}>{m.dashboard.openLibrary}<ArrowRight size={16} /></button>
              </div>
            </div>
          ) : (
            <div className="piece-copy">
              <p className="piece-index">{m.dashboard.noHistory}</p>
              <h2>{m.dashboard.whereToStart}</h2>
              <p className="piece-artist">{m.dashboard.startHint}</p>
              <div className="piece-actions">
                <button className="primary-button" onClick={() => navigate('/practice')}><KeyboardMusic size={17} />{m.common.freePlay}</button>
                <button className="secondary-button" onClick={() => navigate('/library')}><LibraryBig size={16} />{m.dashboard.pickFromLibrary}</button>
              </div>
            </div>
          )}
          <div className="recent-panel">
            {activeJobs.length > 0 && (
              <div className="job-list">
                <p className="recent-title">{m.dashboard.importing}</p>
                {activeJobs.map((job) => (
                  <div key={job.id} className="job-line"><LoaderCircle size={14} className="spin" /><span><strong>{job.title}</strong><small>{m.jobs.stages[job.stage]} · {Math.round(job.progress * 100)}%</small></span></div>
                ))}
              </div>
            )}
            <p className="recent-title">{m.dashboard.recentPractice}</p>
            {recentSessions.length ? (
              <ul>
                {recentSessions.map((session) => (
                  <li key={session.id}>
                    <Link to={practicePath(session.songId)}>
                      <span><strong>{sessionTitle(m, session)}</strong><small>{relativeTime(session.startedAt, undefined, m)} · {formatDuration(session.durationSec, m)}{session.completed ? '' : ` · ${m.dashboard.unfinished}`}</small></span>
                      <em>{formatAccuracy(session.accuracy)}</em>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="recent-empty">{m.dashboard.recentEmpty}</p>}
          </div>
        </div>
        {ribbon && <ScoreRibbon steps={ribbon.steps} currentIndex={ribbon.current} compact keyLabel={song!.jianpuKey ?? (song!.key === C_MAJOR ? '1 = C' : m.chords.keyToCheck)} keyName={song!.key} meter={song!.meter} score={song!.score} />}
      </section>

      {recentSongs.length > 0 && (
        <section className="recent-row" aria-label={m.dashboard.recent}>
          <div className="plan-heading"><h2>{m.dashboard.recent}</h2><span>{m.dashboard.recentHint}</span></div>
          <div className="recent-cards">
            {recentSongs.map((item) => {
              const itemStats = songStats(sessions, item.id)
              return (
                <Link key={item.id} className="recent-card" to={practicePath(item.id)}>
                  <SongCover song={item} kind={isBuiltIn(item) ? 'builtin' : sourceKind(item)} size={44} />
                  <span><strong>{songTitle(m, item)}</strong><small>{itemStats.count ? m.dashboard.best(formatAccuracy(itemStats.best), relativeTime(itemStats.last!.startedAt, undefined, m)) : item.addedAt ? m.dashboard.importedAt(relativeTime(item.addedAt, undefined, m)) : songArtist(m, item)}</small></span>
                </Link>
              )
            })}
          </div>
        </section>
      )}

      <section className="today-plan">
        <div className="plan-heading"><h2>{m.dashboard.plan}</h2><span>{m.dashboard.planProgress(songTitle(m, planSong), doneCount, plan.length)}</span></div>
        <div className="plan-list">
          {plan.map((step, index) => (
            <button key={step.id} className={step.done ? 'done' : ''} onClick={() => navigate(step.to)} aria-label={step.done ? m.dashboard.stepDone(step.title) : step.title}>
              <span className="plan-number">{String(index + 1).padStart(2, '0')}</span>
              <span className="plan-icon">{step.done ? <Check size={20} /> : <step.icon size={20} />}</span>
              <span className="plan-copy"><strong>{step.title}</strong><small>{step.detail}</small></span>
              {step.done ? <span className="plan-done">{m.dashboard.doneToday}</span> : <ArrowRight size={18} />}
            </button>
          ))}
        </div>
      </section>
    </div>
  )
}
