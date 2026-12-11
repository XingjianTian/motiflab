import type { PracticeStep, ScoreNote, Song } from '../types'

/** Beat position of every step: its own `beat`, or the running sum of durations. */
export function stepBeats(steps: PracticeStep[]) {
  let position = 0
  return steps.map((step) => {
    const beat = step.beat ?? position
    position = beat + Math.max(0.25, step.duration ?? 1)
    return beat
  })
}

/**
 * The song as written: real note lengths for each hand. Songs imported before
 * timed scores existed get one derived from their steps (the top note of a
 * chord counts as melody, the rest as left hand).
 */
export function scoreOf(song: Song): ScoreNote[] {
  if (song.score?.length) return song.score
  const beats = stepBeats(song.steps)
  return song.steps.flatMap((step, index) => {
    const duration = Math.max(0.25, step.duration ?? 1)
    const top = Math.max(...step.notes)
    return step.notes.map((midi) => ({
      beat: beats[index],
      duration,
      midi,
      hand: step.hand === 'left' || (step.notes.length > 1 && midi !== top && step.hand !== 'right') ? 'left' as const : 'right' as const,
    }))
  })
}

/** Index of the last step that starts at or before `beat`. */
export function indexAtBeat(beats: number[], beat: number) {
  let low = 0
  let high = beats.length - 1
  if (high < 0 || beat < beats[0]) return 0
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (beats[middle] <= beat + 1e-6) low = middle
    else high = middle - 1
  }
  return low
}

export function scoreEnd(score: ScoreNote[]) {
  return score.reduce((end, note) => Math.max(end, note.beat + note.duration), 0)
}
