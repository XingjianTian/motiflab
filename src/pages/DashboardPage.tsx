import { ArrowRight, Check, Headphones, KeyboardMusic, LibraryBig, LightbulbOff, LoaderCircle, Play, Repeat } from 'lucide-react'
import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ScoreRibbon } from '../components/ScoreRibbon'
import { SongCover } from '../components/ui/SongCover'
import { useStudio } from '../context/StudioContext'
import { useJobs } from '../hooks/useJobs'
import { sourceKind } from '../lib/libraryQuery'
import { barOfBeat } from '../lib/loop'
import { practicePath } from '../lib/progress'
import { stageLabels } from '../lib/reimport'
import { stepBeats } from '../lib/score'
import { formatAccuracy, formatDuration, recentSongIds, relativeTime, songStats, todaysSessions, weekSummary } from '../lib/sessions'
import type { Song } from '../types'

const today = () => new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' }).format(new Date())

/** Songs whose demo played to the end today (plan step 01). */
function listenedToday() {
  try {
    const stored = JSON.parse(localStorage.getItem('motiflab-listened') ?? '{}') as { date?: string; songs?: string[] }
    return stored.date === new Date().toDateString() ? stored.songs ?? [] : []
  } catch { return [] }
}

export function DashboardPage() {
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
    { id: 'listen', icon: Headphones, title: '先听，再弹', detail: '打开曲目并自动播放示范，跟着唱出旋律方向', to: practicePath(planSong.id, { autoplay: 'listen' }), done: listenedToday().includes(planSong.id) },
    { id: 'loop', icon: Repeat, title: '两小节循环', detail: `循环第 ${loopStart}–${loopStart + 1} 小节，等我弹 · ${device === 'piano' ? '在电钢琴上找准音高与指法' : '在 C16 上找准垫位与组合'}`, to: practicePath(planSong.id, { loop: `${loopStart}-${loopStart + 1}`, rhythm: 'wait' }), done: todays.some((session) => session.loop) },
    { id: 'full', icon: LightbulbOff, title: '关掉提示，完整一遍', detail: '跟节拍、双手、不标目标音，弹完会记录准确率', to: practicePath(planSong.id, { hints: 0, rhythm: 'rhythm', mode: 'full' }), done: todays.some((session) => session.completed && session.hints === false && !session.loop) },
  ]
  const doneCount = plan.filter((step) => step.done).length

  return (
    <div className="dashboard-page page-enter">
      <header className="page-title-row">
        <div><h1>今日</h1><p className="page-subtitle">{today()}</p></div>
        <p className="page-title-meta">{week.count ? `本周练习 ${week.activeDays} 天 · ${formatDuration(week.seconds)}` : '本周还没有练习记录'}</p>
      </header>

      <section className="continue-section">
        <div className="section-topline"><span>继续练习</span>{song && <span>{song.key} · {song.bpm} BPM</span>}</div>
        <div className="continue-grid">
          {song ? (
            <div className="piece-copy">
              <p className="piece-index">
                {saved ? `上次停在${position?.bar !== null && position?.bar !== undefined ? `第 ${position.bar + 1} 小节` : `第 ${position!.index + 1} 个位置`} · ${relativeTime(saved.updatedAt)}` : '上次打开的曲目'}
              </p>
              <h2>{song.title}</h2>
              <p className="piece-artist">{song.artist}</p>
              <p className="piece-stats">
                {stats && stats.count
                  ? <>练过 {stats.count} 次 · 最好 {formatAccuracy(stats.best)} · 上次 {formatAccuracy(stats.last?.accuracy)}</>
                  : '还没有完成过跟弹，准确率会在第一次跟弹后出现。'}
              </p>
              <div className="piece-actions">
                <button className="primary-button" onClick={() => navigate(practicePath(song.id))}><Play size={17} fill="currentColor" />继续练习</button>
                <button className="text-button" onClick={() => navigate('/library')}>打开曲库<ArrowRight size={16} /></button>
              </div>
            </div>
          ) : (
            <div className="piece-copy">
              <p className="piece-index">还没有练习记录</p>
              <h2>从哪里开始？</h2>
              <p className="piece-artist">可以先随便弹弹，或者从曲库选一首跟弹。</p>
              <div className="piece-actions">
                <button className="primary-button" onClick={() => navigate('/practice')}><KeyboardMusic size={17} />自由弹奏</button>
                <button className="secondary-button" onClick={() => navigate('/library')}><LibraryBig size={16} />从曲库选一首</button>
              </div>
            </div>
          )}
          <div className="recent-panel">
            {activeJobs.length > 0 && (
              <div className="job-list">
                <p className="recent-title">导入中的任务</p>
                {activeJobs.map((job) => (
                  <div key={job.id} className="job-line"><LoaderCircle size={14} className="spin" /><span><strong>{job.title}</strong><small>{stageLabels[job.stage]} · {Math.round(job.progress * 100)}%</small></span></div>
                ))}
              </div>
            )}
            <p className="recent-title">最近练习</p>
            {recentSessions.length ? (
              <ul>
                {recentSessions.map((session) => (
                  <li key={session.id}>
                    <Link to={practicePath(session.songId)}>
                      <span><strong>{session.songTitle}</strong><small>{relativeTime(session.startedAt)} · {formatDuration(session.durationSec)}{session.completed ? '' : ' · 未弹完'}</small></span>
                      <em>{formatAccuracy(session.accuracy)}</em>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="recent-empty">完成或暂停一次跟弹后，这里会记下日期、曲目、时长和准确率。</p>}
          </div>
        </div>
        {ribbon && <ScoreRibbon steps={ribbon.steps} currentIndex={ribbon.current} compact keyLabel={song!.jianpuKey ?? (song!.key === 'C 大调' ? '1 = C' : '调性待校对')} keyName={song!.key} meter={song!.meter} score={song!.score} />}
      </section>

      {recentSongs.length > 0 && (
        <section className="recent-row" aria-label="最近">
          <div className="plan-heading"><h2>最近</h2><span>最近练过或刚导入的曲目</span></div>
          <div className="recent-cards">
            {recentSongs.map((item) => {
              const itemStats = songStats(sessions, item.id)
              return (
                <Link key={item.id} className="recent-card" to={practicePath(item.id)}>
                  <SongCover song={item} kind={isBuiltIn(item) ? 'builtin' : sourceKind(item)} size={44} />
                  <span><strong>{item.title}</strong><small>{itemStats.count ? `最好 ${formatAccuracy(itemStats.best)} · ${relativeTime(itemStats.last!.startedAt)}` : item.addedAt ? `导入于 ${relativeTime(item.addedAt)}` : item.artist}</small></span>
                </Link>
              )
            })}
          </div>
        </section>
      )}

      <section className="today-plan">
        <div className="plan-heading"><h2>今日练习</h2><span>{planSong.title} · 已完成 {doneCount} / {plan.length}</span></div>
        <div className="plan-list">
          {plan.map((step, index) => (
            <button key={step.id} className={step.done ? 'done' : ''} onClick={() => navigate(step.to)} aria-label={`${step.title}${step.done ? '，今天已完成' : ''}`}>
              <span className="plan-number">{String(index + 1).padStart(2, '0')}</span>
              <span className="plan-icon">{step.done ? <Check size={20} /> : <step.icon size={20} />}</span>
              <span className="plan-copy"><strong>{step.title}</strong><small>{step.detail}</small></span>
              {step.done ? <span className="plan-done">今天已完成</span> : <ArrowRight size={18} />}
            </button>
          ))}
        </div>
      </section>
    </div>
  )
}
