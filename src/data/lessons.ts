import type { PracticeSession } from '../types'

export type LessonPreset = { loop?: string; hints?: 0 | 1; mode?: 'full' | 'melody' | 'chords'; rhythm?: 'wait' | 'rhythm' | 'step' }
/**
 * A lesson practises one built-in song with a preset; it is done at `target` accuracy in a finished run.
 * Titles and goals are in the interface texts (`learn.stages`, `learn.lessons`).
 */
export type Lesson = { id: string; songId?: string; preset?: LessonPreset; target?: number; link?: string }
export type Stage = { number: string; lessons: Lesson[] }

export const stages: Stage[] = [
  {
    number: '01',
    lessons: [
      { id: 'scale', songId: 'first-scale', preset: { rhythm: 'step' }, target: 0.8 },
      { id: 'find', songId: 'morning-motif', preset: { rhythm: 'step', hints: 0, mode: 'melody' }, target: 0.8 },
      { id: 'two-bars', songId: 'morning-motif', preset: { rhythm: 'wait', mode: 'melody' }, target: 0.85 },
    ],
  },
  {
    number: '02',
    lessons: [
      { id: 'triads', songId: 'triad-colors', preset: { rhythm: 'step' }, target: 0.8 },
      { id: 'pop', songId: 'evening-air', preset: { rhythm: 'wait' }, target: 0.85 },
      { id: 'harmonise', songId: 'melody-harmony', preset: { rhythm: 'wait' }, target: 0.8 },
    ],
  },
  {
    number: '03',
    lessons: [
      { id: 'sixteen', songId: 'sixteen-steps', preset: { rhythm: 'rhythm' }, target: 0.8 },
      { id: 'kick-snare', songId: 'kick-snare', preset: { rhythm: 'rhythm' }, target: 0.85 },
      { id: 'fill', songId: 'four-bar-fill', preset: { rhythm: 'rhythm' }, target: 0.85 },
    ],
  },
  {
    number: '04',
    lessons: [
      { id: 'texture', link: '/studio' },
      { id: 'sections', link: '/studio' },
      { id: 'export', link: '/studio' },
    ],
  },
]

/** A lesson is done when a finished run of its song reached the target (and honoured "hints off"). */
export function lessonDone(lesson: Lesson, sessions: PracticeSession[], extraDone: string[] = []) {
  if (!lesson.songId) return extraDone.includes(lesson.id)
  return sessions.some((session) => session.songId === lesson.songId && session.completed && (session.accuracy ?? 0) >= (lesson.target ?? 0.8)
    && (lesson.preset?.hints !== 0 || session.hints === false))
}

export function lessonStarted(lesson: Lesson, sessions: PracticeSession[]) {
  return Boolean(lesson.songId && sessions.some((session) => session.songId === lesson.songId))
}

/** Stage state: done, in progress (with a ratio) or not started. */
export function stageProgress(stage: Stage, sessions: PracticeSession[], extraDone: string[] = []) {
  const done = stage.lessons.filter((lesson) => lessonDone(lesson, sessions, extraDone)).length
  const started = stage.lessons.some((lesson) => lessonStarted(lesson, sessions)) || done > 0
  return { done, total: stage.lessons.length, state: done === stage.lessons.length ? 'done' as const : started ? 'active' as const : 'new' as const }
}
