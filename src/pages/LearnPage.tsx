import { useState } from 'react'
import { ArrowRight, Check, ChevronDown, Circle, Play } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useStudio } from '../context/StudioContext'
import { lessonDone, lessonStarted, stageProgress, stages, type Lesson } from '../data/lessons'
import { useMessages } from '../i18n'
import { songTitle } from '../i18n/display'
import { practicePath } from '../lib/progress'
import { formatAccuracy, songStats } from '../lib/sessions'

/** Milestones the studio page records (texture, sections, export). */
function studioMilestones(): string[] {
  try { return JSON.parse(localStorage.getItem('motiflab-studio-milestones') ?? '[]') as string[] } catch { return [] }
}

function lessonLink(lesson: Lesson) {
  if (lesson.link) return lesson.link
  return practicePath(lesson.songId, { ...lesson.preset })
}

/** Ring showing a stage's share of finished lessons. */
function Ring({ done, total }: { done: number; total: number }) {
  const m = useMessages()
  const circumference = 2 * Math.PI * 15
  return (
    <svg className="stage-ring" width="38" height="38" viewBox="0 0 38 38" role="img" aria-label={m.learn.ring(done, total)}>
      <circle cx="19" cy="19" r="15" className="ring-track" />
      <circle cx="19" cy="19" r="15" className="ring-value" strokeDasharray={`${(done / total) * circumference} ${circumference}`} transform="rotate(-90 19 19)" />
      <text x="19" y="23" textAnchor="middle">{done}/{total}</text>
    </svg>
  )
}

export function LearnPage() {
  const m = useMessages()
  const { sessions, findSong } = useStudio()
  const milestones = studioMilestones()
  const progress = stages.map((stage) => stageProgress(stage, sessions, milestones))
  // the current stage is the first one not finished
  const currentIndex = Math.max(0, progress.findIndex((item) => item.state !== 'done'))
  const [open, setOpen] = useState<number | null>(null)
  const expanded = open ?? currentIndex

  return (
    <div className="learn-page page-enter">
      <header className="page-title-row">
        <div><h1>{m.learn.title}</h1><p className="page-subtitle">{m.learn.subtitle}</p></div>
        <p className="page-title-meta">{m.learn.progress(progress.reduce((sum, item) => sum + item.done, 0), progress.reduce((sum, item) => sum + item.total, 0))}</p>
      </header>
      <div className="learning-path">
        {stages.map((stage, index) => {
          const state = progress[index]
          const isOpen = expanded === index
          return (
            <section className={`path-stage ${state.state} ${isOpen ? 'open' : 'collapsed'} ${index === currentIndex ? 'current' : ''}`} key={stage.number}>
              <button className="path-head" onClick={() => setOpen(isOpen ? -1 : index)} aria-expanded={isOpen}>
                <span className="path-number">{stage.number}</span>
                {state.state === 'done' ? <span className="stage-done"><Check size={18} /></span> : state.state === 'active' ? <Ring done={state.done} total={state.total} /> : <Circle size={16} className="stage-new" />}
                <span className="path-title"><strong>{m.learn.stages[stage.number].title}</strong><small>{m.learn.stages[stage.number].subtitle}</small></span>
                <span className="path-state">{state.state === 'done' ? m.learn.done : state.state === 'active' ? m.learn.active(state.done, state.total) : index === currentIndex ? m.learn.startHere : m.learn.notStarted}</span>
                <ChevronDown size={18} className="path-chevron" />
              </button>
              {isOpen && (
                <ol className="lesson-list">
                  {stage.lessons.map((lesson) => {
                    const done = lessonDone(lesson, sessions, milestones)
                    const started = lessonStarted(lesson, sessions)
                    const song = lesson.songId ? findSong(lesson.songId) : undefined
                    const stats = lesson.songId ? songStats(sessions, lesson.songId) : null
                    const { title, goal } = m.learn.lessons[lesson.id]
                    return (
                      <li key={lesson.id} className={done ? 'done' : started ? 'started' : ''}>
                        <span className="lesson-mark">{done ? <Check size={15} /> : <Circle size={10} />}</span>
                        <span className="lesson-copy">
                          <strong>{title}</strong>
                          <small>{song ? m.learn.withSong(goal, songTitle(m, song)) : goal}</small>
                          {stats?.count ? <small className="lesson-stat">{m.learn.stats(stats.count, formatAccuracy(stats.best))}</small> : null}
                        </span>
                        <Link className={done ? 'secondary-button' : 'primary-button'} to={lessonLink(lesson)}>
                          {lesson.link ? <><ArrowRight size={15} />{m.learn.openStudio}</> : <><Play size={14} fill="currentColor" />{done ? m.learn.practiceAgain : started ? m.learn.continue : m.learn.start}</>}
                        </Link>
                      </li>
                    )
                  })}
                </ol>
              )}
            </section>
          )
        })}
      </div>
    </div>
  )
}
