/**
 * Bars, A-B loops and long-score navigation. Positions are practice-step
 * indices; beats come from `stepBeats`.
 */

export type LoopRange = { start: number; end: number }

/** 0-based bar of a beat. */
export const barOfBeat = (beat: number, meter: number) => Math.floor((beat + 1e-6) / Math.max(1, meter))

/** For each bar: the first step index that starts in it, or -1 when no step starts there. */
export function barStarts(beats: number[], meter: number, totalBars = barCount(beats, meter)) {
  const starts = Array.from({ length: totalBars }, () => -1)
  beats.forEach((beat, index) => {
    const bar = barOfBeat(beat, meter)
    if (bar < totalBars && starts[bar] === -1) starts[bar] = index
  })
  return starts
}

/** Number of bars covered by the steps (last step's bar + 1), or by `endBeat` when longer. */
export function barCount(beats: number[], meter: number, endBeat = 0) {
  if (!beats.length) return 0
  const lastBar = barOfBeat(beats.at(-1)!, meter)
  return Math.max(lastBar + 1, Math.ceil((endBeat - 1e-6) / Math.max(1, meter)))
}

/** Step index to jump to for a bar: the first step at or after the bar's start. */
export function stepForBar(beats: number[], meter: number, bar: number) {
  const startBeat = bar * meter
  const index = beats.findIndex((beat) => beat >= startBeat - 1e-6)
  return index === -1 ? Math.max(0, beats.length - 1) : index
}

/** Steps of bars [firstBar, lastBar] inclusive, as a loop range; null when no step lies in them. */
export function loopForBars(beats: number[], meter: number, firstBar: number, lastBar: number): LoopRange | null {
  const [a, b] = firstBar <= lastBar ? [firstBar, lastBar] : [lastBar, firstBar]
  const inside = beats.map((beat, index) => ({ bar: barOfBeat(beat, meter), index }))
    .filter(({ bar }) => bar >= a && bar <= b)
  if (!inside.length) return null
  return { start: inside[0].index, end: inside.at(-1)!.index }
}

export const normalizeLoop = (a: number, b: number): LoopRange => (a <= b ? { start: a, end: b } : { start: b, end: a })

/** Beat range played by a loop: from its first step to the end of its last step. */
export function loopBeats(beats: number[], durations: number[], loop: LoopRange) {
  const from = beats[loop.start] ?? 0
  const lastBeat = beats[loop.end] ?? from
  return { from, to: lastBeat + Math.max(0.25, durations[loop.end] ?? 1) }
}

/** Is a step inside the loop? */
export const inLoop = (loop: LoopRange | null, index: number) => Boolean(loop && index >= loop.start && index <= loop.end)

/**
 * The L key: first press marks A at the current step, the second marks B and
 * turns the loop on, a third press clears it.
 */
export type LoopMarking = { anchor: number | null; loop: LoopRange | null }
export function pressLoopKey(state: LoopMarking, index: number): LoopMarking {
  if (state.loop) return { anchor: null, loop: null }
  if (state.anchor === null) return { anchor: index, loop: null }
  return { anchor: null, loop: normalizeLoop(state.anchor, index) }
}

/** Tempo for the next pass when speeding up a loop, capped. */
export function nextPassBpm(bpm: number, percent: number, cap: number) {
  if (percent <= 0) return bpm
  return Math.min(cap, Math.round(bpm * (1 + percent / 100)))
}

/** Where sequence practice goes after finishing step `index`: the next step, the loop start, or the end. */
export function advanceStep(index: number, total: number, loop: LoopRange | null): { index: number; wrapped: boolean; finished: boolean } {
  if (loop && index >= loop.end) return { index: loop.start, wrapped: true, finished: false }
  if (index + 1 >= total) return { index: 0, wrapped: false, finished: true }
  return { index: index + 1, wrapped: false, finished: false }
}

/** Bars containing sung melody, merged into runs [startBar, endBar]. */
export function vocalBarRuns(sections: { beat: number; duration: number }[], meter: number) {
  const runs: [number, number][] = []
  sections.slice().sort((a, b) => a.beat - b.beat).forEach(({ beat, duration }) => {
    const first = barOfBeat(beat, meter)
    const last = barOfBeat(Math.max(beat, beat + duration - 1e-3), meter)
    const previous = runs.at(-1)
    if (previous && first <= previous[1] + 1) previous[1] = Math.max(previous[1], last)
    else runs.push([first, last])
  })
  return runs
}

/** Vocal sections from melody-flagged notes, for songs saved before sections were stored. */
export function sectionsFromMelody(notes: { beat: number; duration: number; melody?: boolean }[], meter: number) {
  const bars = new Set(notes.filter((note) => note.melody).map((note) => barOfBeat(note.beat, meter)))
  return Array.from(bars).sort((a, b) => a - b).map((bar) => ({ beat: bar * meter, duration: meter }))
}
