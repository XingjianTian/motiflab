import type { PracticeSession } from '../types'

export type LessonPreset = { loop?: string; hints?: 0 | 1; mode?: 'full' | 'melody' | 'chords'; rhythm?: 'wait' | 'rhythm' | 'step' }
/** A lesson practises one built-in song with a preset; it is done at `target` accuracy in a finished run. */
export type Lesson = { id: string; title: string; songId?: string; preset?: LessonPreset; target?: number; link?: { to: string; label: string }; goal: string }
export type Stage = { number: string; title: string; subtitle: string; lessons: Lesson[] }

export const stages: Stage[] = [
  {
    number: '01', title: '听见音高', subtitle: '音阶 · 简谱 · 单音旋律',
    lessons: [
      { id: 'scale', title: '第一条 C 大调', songId: 'first-scale', preset: { rhythm: 'step' }, target: 0.8, goal: '一步一步弹完，准确率 80%' },
      { id: 'find', title: '听音找位置', songId: 'morning-motif', preset: { rhythm: 'step', hints: 0, mode: 'melody' }, target: 0.8, goal: '关掉提示、只弹右手，准确率 80%' },
      { id: 'two-bars', title: '两小节旋律', songId: 'morning-motif', preset: { rhythm: 'wait', mode: 'melody' }, target: 0.85, goal: '等我弹、右手，准确率 85%' },
    ],
  },
  {
    number: '02', title: '让音一起发生', subtitle: '音程 · 三和弦 · 转位',
    lessons: [
      { id: 'triads', title: '三和弦的色彩', songId: 'triad-colors', preset: { rhythm: 'step' }, target: 0.8, goal: '大、小、减、增三和弦各弹一遍，准确率 80%' },
      { id: 'pop', title: 'C–G–Am–F', songId: 'evening-air', preset: { rhythm: 'wait' }, target: 0.85, goal: '等我弹，准确率 85%' },
      { id: 'harmonise', title: '为旋律配和弦', songId: 'melody-harmony', preset: { rhythm: 'wait' }, target: 0.8, goal: '右手旋律 + 左手和弦，准确率 80%' },
    ],
  },
  {
    number: '03', title: '把时间弹出形状', subtitle: '节拍 · 鼓组 · 轻重',
    lessons: [
      { id: 'sixteen', title: '认识十六步', songId: 'sixteen-steps', preset: { rhythm: 'rhythm' }, target: 0.8, goal: '跟节拍，准确率 80%（适合 C16）' },
      { id: 'kick-snare', title: '底鼓与军鼓', songId: 'kick-snare', preset: { rhythm: 'rhythm' }, target: 0.85, goal: '跟节拍，准确率 85%' },
      { id: 'fill', title: '四小节加花', songId: 'four-bar-fill', preset: { rhythm: 'rhythm' }, target: 0.85, goal: '跟节拍，准确率 85%' },
    ],
  },
  {
    number: '04', title: '完成自己的作品', subtitle: '音色 · 伴奏 · 编曲',
    lessons: [
      { id: 'texture', title: '织体与层次', link: { to: '/studio', label: '去创作页' }, goal: '在创作页给一首歌配两种伴奏织体' },
      { id: 'sections', title: '段落与动态', link: { to: '/studio', label: '去创作页' }, goal: '把前奏和副歌编成不同的织体并保存' },
      { id: 'export', title: '导出第一首作品', link: { to: '/studio', label: '去创作页' }, goal: '在创作页导出 MIDI' },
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
