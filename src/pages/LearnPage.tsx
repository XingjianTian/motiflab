import { useState } from 'react'
import { ArrowRight, Check, ChevronDown, Circle, Play } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useStudio } from '../context/StudioContext'
import { lessonDone, lessonStarted, stageProgress, stages, type Lesson } from '../data/lessons'
import { practicePath } from '../lib/progress'
import { formatAccuracy, songStats } from '../lib/sessions'

/** Milestones the studio page records (texture, sections, export). */
function studioMilestones(): string[] {
  try { return JSON.parse(localStorage.getItem('motiflab-studio-milestones') ?? '[]') as string[] } catch { return [] }
}

function lessonLink(lesson: Lesson) {
  if (lesson.link) return lesson.link.to
  return practicePath(lesson.songId, { ...lesson.preset })
}

/** Ring showing a stage's share of finished lessons. */
function Ring({ done, total }: { done: number; total: number }) {
  const circumference = 2 * Math.PI * 15
  return (
    <svg className="stage-ring" width="38" height="38" viewBox="0 0 38 38" role="img" aria-label={`完成 ${done} / ${total} 课`}>
      <circle cx="19" cy="19" r="15" className="ring-track" />
      <circle cx="19" cy="19" r="15" className="ring-value" strokeDasharray={`${(done / total) * circumference} ${circumference}`} transform="rotate(-90 19 19)" />
      <text x="19" y="23" textAnchor="middle">{done}/{total}</text>
    </svg>
  )
}

export function LearnPage() {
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
        <div><h1>学习地图</h1><p className="page-subtitle">每一课是一首内置练习曲加一个练习预设；达到目标准确率就算完成，进度来自你的练习记录。</p></div>
        <p className="page-title-meta">已完成 {progress.reduce((sum, item) => sum + item.done, 0)} / {progress.reduce((sum, item) => sum + item.total, 0)} 课</p>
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
                <span className="path-title"><strong>{stage.title}</strong><small>{stage.subtitle}</small></span>
                <span className="path-state">{state.state === 'done' ? '已完成' : state.state === 'active' ? `进行中 · ${state.done}/${state.total}` : index === currentIndex ? '从这里开始' : '未开始'}</span>
                <ChevronDown size={18} className="path-chevron" />
              </button>
              {isOpen && (
                <ol className="lesson-list">
                  {stage.lessons.map((lesson) => {
                    const done = lessonDone(lesson, sessions, milestones)
                    const started = lessonStarted(lesson, sessions)
                    const song = lesson.songId ? findSong(lesson.songId) : undefined
                    const stats = lesson.songId ? songStats(sessions, lesson.songId) : null
                    return (
                      <li key={lesson.id} className={done ? 'done' : started ? 'started' : ''}>
                        <span className="lesson-mark">{done ? <Check size={15} /> : <Circle size={10} />}</span>
                        <span className="lesson-copy">
                          <strong>{lesson.title}</strong>
                          <small>{lesson.goal}{song ? ` · 曲目「${song.title}」` : ''}</small>
                          {stats?.count ? <small className="lesson-stat">练过 {stats.count} 次 · 最好 {formatAccuracy(stats.best)}</small> : null}
                        </span>
                        <Link className={done ? 'secondary-button' : 'primary-button'} to={lessonLink(lesson)}>
                          {lesson.link ? <><ArrowRight size={15} />{lesson.link.label}</> : <><Play size={14} fill="currentColor" />{done ? '再练一次' : started ? '继续' : '开始'}</>}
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
