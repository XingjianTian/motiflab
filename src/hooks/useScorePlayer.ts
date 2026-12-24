import { useCallback, useEffect, useRef, useState } from 'react'
import { audioTime, playClick, playTone } from '../lib/audio'
import { scoreEnd } from '../lib/score'
import type { ScoreNote } from '../types'

export type ScoreRunKind = 'listen' | 'practice'
/** wait: stop at each of your notes until you play them; rhythm: keep time and judge timing */
export type PracticeTiming = 'wait' | 'rhythm'
/** `beat` is where in the piece the judged note belongs (for per-bar statistics). */
export type ScoreJudgement =
  | { type: 'hit'; midi: number; beat: number; offsetMs?: number; groupDone?: boolean; /** pressed again while the rest of its chord is pending: right, but already counted */ repeat?: boolean }
  | { type: 'wrong'; midi: number; beat: number; expected?: number[] }
  | { type: 'miss'; midi: number; beat: number }

/** Optional limits of one run: stop at `toBeat` (A-B loops) and play at `bpm` instead of the current tempo. */
export type RunOptions = { toBeat?: number; bpm?: number }

type Options = {
  /** Every note of the piece with real lengths */
  score: ScoreNote[]
  /** Notes the player is responsible for in practice (the rest is accompaniment) */
  isTarget: (note: ScoreNote) => boolean
  bpm: number
  meter: number
  timing: PracticeTiming
  /** Map a written pitch to what the instrument can play (e.g. C16 pad folding) */
  mapNote: (midi: number) => number
  /** every judgement of a practice run: keys passed to `judge` as well as notes that went by unplayed */
  onJudgement?: (judgement: ScoreJudgement) => void
  onFinish?: (kind: ScoreRunKind) => void
  /** beats of count-in before rhythm practice (default one bar) */
  countInBeats?: number
  /** click the beat while practising in rhythm (and while listening) */
  metronome?: boolean
  /** notes outside the keyboard are played for you instead of waited for */
  playable?: (midi: number) => boolean
  /** input latency (ms) subtracted from key presses when judging timing */
  latencyMs?: number
}

type TargetGroup = { beat: number; pitches: number[]; hit: Set<number> }

/**
 * Loudness of a note in playback: the sung melody stands out, transcribed notes
 * keep their dynamics, older scores use a fixed balance between the hands.
 */
export function noteGain(note: ScoreNote) {
  if (note.melody) return 0.8
  if (note.velocity !== undefined) return 0.25 + 0.4 * Math.min(1, note.velocity / 110)
  return note.hand === 'left' ? 0.5 : 0.75
}

const LOOKAHEAD = 0.25
const TICK_MS = 30
/** how early a note may be played in wait mode and still count for the coming onset (seconds) */
const EARLY_WINDOW = 0.35

/**
 * Plays a score on the Web Audio clock with every note at its written length.
 *
 * - listen: plays everything.
 * - practice / wait: accompaniment plays, the clock stops at each of your
 *   onsets until all its notes are played, then continues from there.
 * - practice / rhythm: count-in and metronome, nothing waits, notes are judged
 *   against a timing window and late ones count as missed.
 */
export function useScorePlayer({ score, isTarget, bpm, meter, timing, mapNote, onJudgement, onFinish, countInBeats, metronome = true, playable, latencyMs = 0 }: Options) {
  const [kind, setKind] = useState<ScoreRunKind | null>(null)
  const [beat, setBeat] = useState(0)
  const [waiting, setWaiting] = useState(false)
  /** where the current run starts (its count-in plays before this beat) */
  const [startBeat, setStartBeat] = useState(0)
  const [stats, setStats] = useState({ hit: 0, miss: 0, wrong: 0 })
  const run = useRef<{
    kind: ScoreRunKind
    timing: PracticeTiming
    /** audio time of beat 0; moves forward in wait mode while the clock is held */
    zero: number
    spb: number
    endBeat: number
    notes: ScoreNote[]
    groups: TargetGroup[]
    /** first group not yet completed (wait) or not yet judged (rhythm) */
    group: number
    waiting: boolean
    nextNote: number
    nextClick: number
    stops: (() => void)[]
    timer: number
    frame: number
  } | null>(null)
  const callbacks = useRef({ onJudgement, onFinish, mapNote, playable, metronome, latencyMs })
  useEffect(() => { callbacks.current = { onJudgement, onFinish, mapNote, playable, metronome, latencyMs } })

  const stop = useCallback(() => {
    const current = run.current
    if (!current) return
    window.clearInterval(current.timer)
    window.cancelAnimationFrame(current.frame)
    current.stops.forEach((stopTone) => stopTone())
    run.current = null
    setKind(null)
    setWaiting(false)
  }, [])

  useEffect(() => stop, [stop])

  const start = useCallback((nextKind: ScoreRunKind, fromBeat = 0, options: RunOptions = {}) => {
    stop()
    const spb = 60 / (options.bpm ?? bpm)
    const endBeat = options.toBeat === undefined ? scoreEnd(score) : Math.min(scoreEnd(score), options.toBeat)
    const practiceTiming: PracticeTiming = nextKind === 'practice' ? timing : 'rhythm'
    const countIn = nextKind === 'practice' && practiceTiming === 'rhythm' ? (countInBeats ?? meter) : 0
    const zero = audioTime() + 0.12 + countIn * spb - fromBeat * spb
    const notes = score.filter((note) => note.beat + 1e-6 >= fromBeat && note.beat < endBeat - 1e-6).sort((a, b) => a.beat - b.beat)
    const groups: TargetGroup[] = []
    // a target the keyboard cannot show is played for you (it joins the accompaniment)
    const isOwn = (note: ScoreNote) => isTarget(note) && (callbacks.current.playable?.(callbacks.current.mapNote(note.midi)) ?? true)
    if (nextKind === 'practice') {
      notes.filter(isOwn).forEach((note) => {
        const pitch = callbacks.current.mapNote(note.midi)
        const last = groups.at(-1)
        if (last && Math.abs(last.beat - note.beat) < 1e-6) {
          if (!last.pitches.includes(pitch)) last.pitches.push(pitch)
        } else groups.push({ beat: note.beat, pitches: [pitch], hit: new Set() })
      })
    }
    const current: NonNullable<typeof run.current> = {
      kind: nextKind,
      timing: practiceTiming,
      zero,
      spb,
      endBeat,
      notes,
      groups,
      group: 0,
      waiting: false,
      nextNote: 0,
      nextClick: Math.ceil(fromBeat - countIn - 1e-6),
      stops: [],
      timer: 0,
      frame: 0,
    }
    run.current = current
    setStats({ hit: 0, miss: 0, wrong: 0 })
    setWaiting(false)
    setStartBeat(fromBeat)
    setKind(nextKind)

    const waitMode = nextKind === 'practice' && practiceTiming === 'wait'
    const window_ = Math.min(0.3, Math.max(0.15, spb * 0.35))
    /** in wait mode nothing at or after the pending onset may sound before it is played */
    const holdBeat = () => (waitMode ? current.groups[current.group]?.beat ?? Infinity : Infinity)

    current.timer = window.setInterval(() => {
      const now = audioTime()
      const horizon = now + LOOKAHEAD
      const hold = holdBeat()
      if (waitMode && !current.waiting && now >= current.zero + hold * current.spb) {
        current.waiting = true
        setWaiting(true)
      }
      while (current.nextNote < current.notes.length) {
        const note = current.notes[current.nextNote]
        if (note.beat >= hold - 1e-6 || current.zero + note.beat * current.spb >= horizon) break
        current.nextNote += 1
        if (current.kind === 'practice' && isOwn(note)) continue
        const when = current.zero + note.beat * current.spb
        current.stops.push(playTone(note.midi, noteGain(note), Math.max(0.12, note.duration * current.spb * 0.97), when))
      }
      if (!waitMode) {
        // count-in always clicks; after it, the metronome follows the setting
        while (current.zero + current.nextClick * current.spb < horizon && current.nextClick < current.endBeat) {
          const beatIndex = current.nextClick
          const countingIn = current.kind === 'practice' && beatIndex < fromBeat
          if (countingIn || (callbacks.current.metronome && (current.kind === 'practice' || current.kind === 'listen'))) {
            playClick(((beatIndex % meter) + meter) % meter === 0, current.zero + beatIndex * current.spb)
          }
          current.nextClick += 1
        }
      }
      if (current.kind === 'practice' && !waitMode) {
        // groups whose window has passed: anything not played is missed (a laggy device still gets its whole window)
        const heard = now - Math.max(0, callbacks.current.latencyMs ?? 0) / 1000
        while (current.group < current.groups.length && heard > current.zero + current.groups[current.group].beat * current.spb + window_) {
          const group = current.groups[current.group]
          group.pitches.filter((pitch) => !group.hit.has(pitch)).forEach((pitch) => {
            setStats((value) => ({ ...value, miss: value.miss + 1 }))
            callbacks.current.onJudgement?.({ type: 'miss', midi: pitch, beat: group.beat })
          })
          current.group += 1
        }
      }
      // also update position here: animation frames pause in background tabs
      setBeat(Math.min((now - current.zero) / current.spb, holdBeat()))
      const finishedAll = current.group >= current.groups.length
      // a loop ends right at its last beat; the whole piece lets the last notes ring a little
      const tail = options.toBeat === undefined ? 0.3 : 0.02
      if (finishedAll && now > current.zero + current.endBeat * current.spb + tail) {
        const finished = current.kind
        stop()
        callbacks.current.onFinish?.(finished)
      }
    }, TICK_MS)

    const animate = () => {
      if (run.current !== current) return
      setBeat(Math.min((audioTime() - current.zero) / current.spb, holdBeat()))
      current.frame = window.requestAnimationFrame(animate)
    }
    current.frame = window.requestAnimationFrame(animate)
  }, [bpm, meter, timing, score, isTarget, stop, countInBeats])

  /** Change tempo while running: the current beat stays where it is, later notes follow the new tempo. */
  const retime = useCallback((nextBpm: number) => {
    const current = run.current
    if (!current) return
    const now = audioTime()
    const position = (now - current.zero) / current.spb
    current.spb = 60 / nextBpm
    current.zero = now - position * current.spb
  }, [])

  const judgeKey = useCallback((pressed: number): ScoreJudgement | null => {
    const current = run.current
    if (!current || current.kind !== 'practice') return null
    // the player hears the note a little after pressing it on a laggy device
    const now = audioTime() - (callbacks.current.latencyMs ?? 0) / 1000
    const countHit = () => setStats((value) => ({ ...value, hit: value.hit + 1 }))
    const countWrong = () => setStats((value) => ({ ...value, wrong: value.wrong + 1 }))
    const position = Math.max(0, (now - current.zero) / current.spb)

    if (current.timing === 'wait') {
      const group = current.groups[current.group]
      const onsetTime = group ? current.zero + group.beat * current.spb : Infinity
      const reachable = current.waiting || onsetTime - now <= EARLY_WINDOW
      if (!group || !reachable || !group.pitches.includes(pressed)) {
        countWrong()
        return { type: 'wrong', midi: pressed, beat: group?.beat ?? position, expected: reachable && group ? group.pitches : undefined }
      }
      if (group.hit.has(pressed)) return { type: 'hit', midi: pressed, beat: group.beat, repeat: true }
      group.hit.add(pressed)
      countHit()
      const groupDone = group.hit.size === group.pitches.length
      if (groupDone) {
        // resume from this onset now (or keep time if it was played early)
        if (current.waiting) current.zero = now - group.beat * current.spb
        current.group += 1
        current.waiting = false
        setWaiting(false)
      }
      return { type: 'hit', midi: pressed, beat: group.beat, groupDone }
    }

    const window_ = Math.min(0.3, Math.max(0.15, current.spb * 0.35))
    for (let index = current.group; index < current.groups.length; index += 1) {
      const group = current.groups[index]
      const time = current.zero + group.beat * current.spb
      if (time - now > window_) break
      if (Math.abs(time - now) > window_ || group.hit.has(pressed) || !group.pitches.includes(pressed)) continue
      group.hit.add(pressed)
      countHit()
      return { type: 'hit', midi: pressed, beat: group.beat, offsetMs: Math.round((now - time) * 1000) }
    }
    countWrong()
    return { type: 'wrong', midi: pressed, beat: position }
  }, [])

  /** Judge a key the player pressed; the result goes to onJudgement (nothing happens when not practicing). */
  const judge = useCallback((pressed: number) => {
    const judgement = judgeKey(pressed)
    if (judgement) callbacks.current.onJudgement?.(judgement)
  }, [judgeKey])

  return { kind, beat, startBeat, waiting, stats, start, stop, judge, retime }
}
