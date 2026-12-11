import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import {
  ChevronDown, ChevronLeft, ChevronRight, Circle, Expand, FileText, Gauge, Headphones, KeyboardMusic, Lightbulb, ListMusic, Pause, Play,
  Repeat, RotateCcw, Save, Settings2, SkipBack, SkipForward, Square, Timer, X,
} from 'lucide-react'
import { BarCounter, BarMinimap } from '../components/BarMinimap'
import { InstrumentStage } from '../components/InstrumentStage'
import { ResultCard, type RunResult } from '../components/ResultCard'
import { ScoreRibbon } from '../components/ScoreRibbon'
import { SongPicker } from '../components/SongPicker'
import { StageResizeHandle } from '../components/StageResizeHandle'
import { PianoKeys } from '../components/ui/PianoKeys'
import { Segmented } from '../components/ui/Segmented'
import { Switch } from '../components/ui/Switch'
import { useStageHeight } from '../hooks/useStageHeight'
import { useMetronome } from '../hooks/useMetronome'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { ADVANCE_CHOICES, ADVANCE_LABELS, ADVANCE_TITLES, resolveAdvance } from '../lib/ribbonLayout'
import { useSettings } from '../hooks/useSettings'
import { useToast } from '../hooks/useToast'
import { useStudio } from '../context/StudioContext'
import { useScorePlayer, type PracticeTiming, type ScoreJudgement } from '../hooks/useScorePlayer'
import { describeHeld, detectChord, jianpuOf } from '../lib/chordDetect'
import {
  advanceStep, barCount, barOfBeat, inLoop, loopBeats, loopForBars, nextPassBpm, pressLoopKey, sectionsFromMelody,
  stepForBar, vocalBarRuns, type LoopRange,
} from '../lib/loop'
import { playlistNeighbours } from '../lib/playlists'
import { parsePracticeQuery, practicePath } from '../lib/progress'
import { recordingToSong, trimRecording, type RecordedNote } from '../lib/recording'
import { scoreOf, scoreEnd, indexAtBeat, stepBeats } from '../lib/score'
import {
  accuracyOf, formatAccuracy, hardestBars, newTally, sessionFromTally, songStats, tallyError, tallyHit, type SessionTally,
} from '../lib/sessions'
import { keyboardRange } from '../lib/settings'
import { storageLabel } from '../lib/library'
import { noteName, type PracticeStep, type ScoreNote, type Song } from '../types'

/** 声部: both hands, right hand (melody before), left hand (chords before), the sung tune */
type PracticeMode = 'full' | 'melody' | 'chords' | 'tune'
/** 节奏: wait for me, keep time, or step through one position at a time */
type Rhythm = 'wait' | 'rhythm' | 'step'

const LOOP_SPEEDUP_PERCENT = 5
const TEMPO_MIN = 40
const TEMPO_MAX = 200
const RECORD_SECONDS = 30
const voiceLabels: Record<PracticeMode, string> = { full: '双手', melody: '右手', chords: '左手', tune: '旋律' }

const describeJudgement = (judgement: ScoreJudgement) => {
  if (judgement.type === 'miss') return `漏了 ${noteName(judgement.midi)}，跟上下一拍。`
  if (judgement.type === 'wrong') {
    return judgement.expected?.length
      ? `${noteName(judgement.midi)} 不对，这里要弹 ${judgement.expected.map(noteName).join(' + ')}。`
      : `${noteName(judgement.midi)} 不在这一拍。`
  }
  const offset = judgement.offsetMs
  if (offset === undefined) return judgement.groupDone ? `${noteName(judgement.midi)}，对了，继续。` : `${noteName(judgement.midi)}，对了，还有音没弹。`
  if (Math.abs(offset) <= 60) return `${noteName(judgement.midi)}，正好在拍上。`
  return `${noteName(judgement.midi)}，${offset < 0 ? '稍早' : '稍晚'} ${Math.abs(offset)} 毫秒。`
}

/** Fold a written pitch into the 16 pads starting at `base`. */
const foldInto = (note: number, base: number) => {
  let mapped = note
  while (mapped < base) mapped += 12
  while (mapped > base + 15) mapped -= 12
  return mapped
}

const isTyping = (target: EventTarget | null) => target instanceof HTMLElement
  && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))

/** ⌘K / Ctrl+K and the top bar's song name open the song picker. */
function usePickerShortcut(open: () => void) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        open()
      }
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('motiflab:open-picker', open)
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('motiflab:open-picker', open) }
  }, [open])
}

/** Letter shortcuts need Shift while the computer keyboard plays notes. */
function useLetterKey() {
  const { settings } = useSettings()
  return (event: KeyboardEvent, letter: string) => event.key.toLowerCase() === letter && (!settings.computerKeyboard || event.shiftKey)
}

export function PracticePage() {
  const { songId } = useParams()
  const { findSong, libraryLoaded } = useStudio()
  if (!songId) return <FreePlay />
  const song = findSong(songId)
  if (!song) {
    return (
      <div className="practice-page page-enter">
        <div className="empty-state">
          <KeyboardMusic size={30} />
          <h2>{libraryLoaded ? '找不到这首曲目' : '正在读取曲库…'}</h2>
          {libraryLoaded && <p>它可能已被删除或改名。<Link className="inline-link" to="/practice">去自由弹奏</Link>，或 <Link className="inline-link" to="/library">打开曲库</Link>。</p>}
        </div>
      </div>
    )
  }
  return <SongPractice key={song.id} song={song} />
}

/** Key range and playability for the current device (P7). */
function useInstrumentRange(song?: Song) {
  const { device } = useStudio()
  const { settings } = useSettings()
  const config = settings.devices[device]
  const songNotes = useMemo(() => (song ? scoreOf(song).map((note) => note.midi) : []), [song])
  const range: [number, number] = device === 'c16' ? [config.c16Base, config.c16Base + 15] : keyboardRange(config.keys, songNotes)
  return { range, config, device }
}

/**
 * The instrument with its title bar and resize handle. On phones a flat,
 * scrollable keyboard replaces the 3D stage (P14). By default the stage fills
 * the rest of the viewport (P13); dragging stores a height.
 */
function InstrumentPanel({ targetNotes, outOfRange = [], onNote, extra, range, c16Base }: {
  targetNotes: number[]
  outOfRange?: number[]
  onNote: (note: number) => void
  extra?: ReactNode
  range: [number, number]
  c16Base: number
}) {
  const { device, activeNotes, immersive, midi } = useStudio()
  const narrow = useMediaQuery('(max-width: 600px)')
  const stageRef = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState<number | null>(null)
  const stage = useStageHeight(fit)

  useEffect(() => {
    const measure = () => {
      const box = stageRef.current
      if (!box) return
      const top = box.getBoundingClientRect().top + window.scrollY
      const feedback = document.querySelector('.practice-feedback')?.getBoundingClientRect().height ?? 0
      const content = document.querySelector('.page-content')
      const padding = content ? parseFloat(getComputedStyle(content).paddingBottom) : 14
      setFit(window.innerHeight - top - 12 - feedback - padding - 2)
    }
    measure()
    const observer = new ResizeObserver(measure)
    const page = document.querySelector('.practice-page')
    if (page) Array.from(page.children).forEach((child) => { if (!child.classList.contains('instrument-workspace')) observer.observe(child) })
    window.addEventListener('resize', measure)
    return () => { observer.disconnect(); window.removeEventListener('resize', measure) }
  }, [immersive, narrow])

  const [low, high] = range
  const below = outOfRange.filter((note) => note < low)
  const above = outOfRange.filter((note) => note > high)
  return (
    <section className="instrument-workspace" style={{ '--stage-height': `${stage.height}px` } as CSSProperties}>
      <div className="instrument-titlebar">
        <div><span className="live-dot" /><strong>{device === 'piano' ? '电钢琴' : 'TempoPAD C16'}</strong><small>{midi.status === 'connected' ? 'MIDI 已连接' : '屏幕演奏模式'}</small></div>
        {extra ?? <span>{device === 'piano' ? `${noteName(low)} – ${noteName(high)} · ${high - low + 1} 键 · 点击琴键或连接 MIDI` : '16 个打击垫 · 超出范围自动折回八度'}{!stage.auto && <button className="text-button inline" onClick={stage.reset}>恢复自动高度</button>}</span>}
      </div>
      <div className="stage-box" ref={stageRef}>
        {narrow && device === 'piano'
          ? <div className="instrument-stage flat-stage"><PianoKeys low={low} high={high} active={activeNotes} target={targetNotes} onNote={onNote} keyWidth={38} height={Math.max(120, stage.height - 20)} /></div>
          : <InstrumentStage device={device} activeNotes={activeNotes} targetNotes={targetNotes} onNote={onNote} immersive={immersive} range={range} c16Base={c16Base} />}
        {below.length > 0 && <span className="range-arrow left" role="status">◀ 低于键盘：{below.map(noteName).join(' ')}<small>自动代弹</small></span>}
        {above.length > 0 && <span className="range-arrow right" role="status">高于键盘：{above.map(noteName).join(' ')} ▶<small>自动代弹</small></span>}
      </div>
      <StageResizeHandle height={stage.height} onChange={stage.setHeight} />
    </section>
  )
}

/** Device selector shown on the page in immersive mode (the app bar is hidden there). */
function ImmersiveDevice() {
  const { device, setDevice, immersive } = useStudio()
  if (!immersive) return null
  return (
    <label className="compact-select" title="练习设备">
      <span className="visually-hidden">练习设备</span>
      <select value={device} onChange={(event) => setDevice(event.target.value as 'piano' | 'c16')}>
        <option value="piano">电钢琴</option>
        <option value="c16">TempoPAD C16</option>
      </select>
    </label>
  )
}

/** In immersive mode the controls fade out after a few idle seconds and come back on mouse or key activity. */
function useAutoHide(active: boolean) {
  const [visible, setVisible] = useState(true)
  const timer = useRef(0)
  const hovering = useRef(false)
  useEffect(() => {
    if (!active) return
    const wake = () => {
      setVisible(true)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => { if (!hovering.current) setVisible(false) }, 2500)
    }
    wake()
    window.addEventListener('pointermove', wake)
    window.addEventListener('keydown', wake)
    return () => { window.removeEventListener('pointermove', wake); window.removeEventListener('keydown', wake); window.clearTimeout(timer.current) }
  }, [active])
  return { visible: !active || visible, hover: (value: boolean) => { hovering.current = value } }
}

/* ------------------------------------------------------------------ */
/* Free play: no song, live notes and chord names, last 30 s recorder  */
/* ------------------------------------------------------------------ */

const HISTORY_LIMIT = 48
/** keys struck within this window count as one chord */
const CHORD_WINDOW_MS = 90

function freePlayStep(notes: number[], id: number): PracticeStep {
  const sorted = [...notes].sort((a, b) => a - b)
  const chord = sorted.length >= 3 ? detectChord(sorted) : null
  return {
    id: `free-${id}`,
    notes: sorted,
    label: chord?.name ?? sorted.map(noteName).join(' '),
    numeral: sorted.length > 1 ? sorted.slice(-3).map((note) => jianpuOf(note)).join('·') : jianpuOf(sorted[0]),
    duration: 1,
    ...(chord ? { chord: chord.name } : {}),
  }
}

function FreePlay() {
  const { activeNotes, playNote, immersive, setImmersive, saveSong, libraryStorage } = useStudio()
  const { range, config } = useInstrumentRange()
  const { notify } = useToast()
  const navigate = useNavigate()
  const [history, setHistory] = useState<PracticeStep[]>([])
  const [pickerOpen, setPickerOpen] = useState(false)
  const [metronome, setMetronome] = useState(false)
  const [bpm, setBpm] = useState(90)
  const [replaying, setReplaying] = useState(false)
  const previous = useRef<number[]>([])
  const lastStrike = useRef(0)
  const counter = useRef(0)
  // rolling recording of the last 30 seconds: note on/off times in ms
  const recording = useRef<RecordedNote[]>([])
  const [recordedCount, setRecordedCount] = useState(0)
  const replayTimers = useRef<number[]>([])
  useMetronome(metronome, bpm)
  usePickerShortcut(useCallback(() => setPickerOpen(true), []))

  useEffect(() => {
    const now = performance.now()
    const pressed = activeNotes.filter((note) => !previous.current.includes(note))
    const released = previous.current.filter((note) => !activeNotes.includes(note))
    previous.current = activeNotes
    if (!replaying) {
      released.forEach((note) => {
        const open = [...recording.current].reverse().find((item) => item.note === note && item.end === undefined)
        if (open) open.end = now
      })
      pressed.forEach((note) => recording.current.push({ note, start: now }))
      recording.current = trimRecording(recording.current, now, RECORD_SECONDS * 1000)
      if (pressed.length) setRecordedCount(recording.current.length)
    }
    if (!pressed.length) return
    const merge = now - lastStrike.current < CHORD_WINDOW_MS
    lastStrike.current = now
    setHistory((current) => {
      if (merge && current.length) {
        const last = current.at(-1)!
        return [...current.slice(0, -1), { ...freePlayStep(Array.from(new Set([...last.notes, ...activeNotes])), counter.current) }]
      }
      counter.current += 1
      return [...current, freePlayStep(activeNotes, counter.current)].slice(-HISTORY_LIMIT)
    })
  }, [activeNotes, replaying])
  useEffect(() => () => replayTimers.current.forEach((timer) => window.clearTimeout(timer)), [])

  const replay = () => {
    replayTimers.current.forEach((timer) => window.clearTimeout(timer))
    replayTimers.current = []
    if (replaying) { setReplaying(false); return }
    const notes = trimRecording(recording.current, performance.now(), RECORD_SECONDS * 1000)
    if (!notes.length) return
    const first = notes[0].start
    setReplaying(true)
    notes.forEach((note) => replayTimers.current.push(window.setTimeout(() => playNote(note.note, Math.max(0.15, ((note.end ?? note.start + 400) - note.start) / 1000)), note.start - first)))
    const end = Math.max(...notes.map((note) => (note.end ?? note.start + 400) - first))
    replayTimers.current.push(window.setTimeout(() => setReplaying(false), end + 300))
  }
  const saveRecording = async () => {
    const song = recordingToSong(trimRecording(recording.current, performance.now(), RECORD_SECONDS * 1000), {
      id: `free-${crypto.randomUUID()}`, bpm, title: `自由弹奏 ${new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date())}`,
    })
    if (!song) return
    try {
      const saved = await saveSong(song)
      notify({ message: `已存入曲库：${saved.title}`, detail: `保存在 ${storageLabel(libraryStorage)}`, actions: [{ label: '去练习', onClick: () => navigate(practicePath(saved.id)) }, { label: '在曲库中查看', onClick: () => navigate(`/library?song=${encodeURIComponent(saved.id)}`) }] })
    } catch (error) { notify({ tone: 'error', message: '保存失败', detail: error instanceof Error ? error.message : undefined }) }
  }

  const held = describeHeld(activeNotes)
  const last = history.at(-1)
  const display = held.kind !== 'none' ? held : last ? describeHeld(last.notes) : held
  const sorted = [...activeNotes].sort((a, b) => a - b)

  return (
    <div className="practice-page free-play page-enter">
      <header className="practice-heading">
        <div className="practice-title">
          <button className="song-switch" onClick={() => setPickerOpen(true)} aria-haspopup="dialog" title="选择曲目（⌘K）">
            <h1>自由弹奏</h1><ChevronDown size={18} />
          </button>
          <span className="practice-source">不跟谱，随便弹 · 显示音名与和弦 · 自动记下最后 {RECORD_SECONDS} 秒</span>
        </div>
        <div className="practice-heading-actions">
          <button className="compact-button primary" onClick={() => setPickerOpen(true)}><ListMusic size={14} />选择曲目…<kbd>⌘K</kbd></button>
          <ImmersiveDevice />
          {!immersive && <button className="compact-button" onClick={() => setImmersive(true)}><Expand size={14} />沉浸练习</button>}
        </div>
      </header>

      <section className="practice-score-section free-score">
        <div className="free-ribbon">
          <ScoreRibbon steps={history} currentIndex={history.length - 1} label="实时弹奏" keyLabel="1 = C" />
          {!history.length && <p className="free-ribbon-empty">弹任意键：五线谱、简谱和识别出的和弦会出现在这里。</p>}
        </div>
        <div className="score-navigation free-navigation">
          <span className="free-chord" aria-live="polite">
            {display.kind === 'chord' ? <><strong>{display.chord.name}</strong><small>{display.chord.quality} · {display.chord.inversion}</small></>
              : display.kind === 'interval' ? <><strong>{display.name}</strong><small>{display.notes.map(noteName).join(' – ')}</small></>
                : display.kind === 'note' ? <><strong>{display.notes.map(noteName).join(' ')}</strong><small>单音</small></>
                  : <small>还没有弹奏</small>}
          </span>
          <span className="free-tools">
            <button className={`chip-toggle ${metronome ? 'on' : ''}`} aria-pressed={metronome} onClick={() => setMetronome(!metronome)}><Timer size={14} />节拍器</button>
            <label className="tempo-control mini" title="节拍器速度"><input type="range" min={TEMPO_MIN} max={TEMPO_MAX} value={bpm} onChange={(event) => setBpm(Number(event.target.value))} aria-label="节拍器速度" /><output>{bpm} <small>BPM</small></output></label>
            <button className={`chip-toggle ${replaying ? 'on' : ''}`} onClick={replay} disabled={!recordedCount} title={`回放最后 ${RECORD_SECONDS} 秒`}>{replaying ? <Square size={12} /> : <Circle size={12} />}{replaying ? '停止' : `回放 ${RECORD_SECONDS} 秒`}</button>
            <button className="chip-toggle" onClick={() => void saveRecording()} disabled={!recordedCount || replaying} title="把最后 30 秒存成一首曲目"><Save size={13} />存为曲目</button>
            <button className="text-button" onClick={() => setHistory([])} disabled={!history.length}>清空</button>
          </span>
        </div>
      </section>

      <InstrumentPanel targetNotes={[]} onNote={(note) => playNote(note)} range={range} c16Base={config.c16Base} extra={<span>点击琴键或连接 MIDI · 和弦识别同时按下的音</span>} />

      <section className="practice-feedback free-feedback" aria-live="polite">
        <div className="feedback-main"><span className="feedback-pulse" /><div><small>正在按住</small><p>{sorted.length ? sorted.map(noteName).join(' · ') : '没有按键'}</p></div></div>
        <div className="feedback-target"><small>和弦</small><strong>{held.kind === 'chord' ? held.chord.name : '—'}</strong><span>{held.kind === 'chord' ? held.chord.inversion : ''}</span></div>
        <div className="feedback-stat"><small>简谱（1 = C）</small><strong className="jianpu-value">{sorted.length ? sorted.map((note) => jianpuOf(note)).join(' ') : '—'}</strong></div>
        <div className="feedback-metric"><small>最近 {RECORD_SECONDS} 秒</small><strong>{recordedCount}</strong><span>个音</span></div>
        <div className="feedback-metric"><button className="secondary-button" onClick={() => setPickerOpen(true)}><Play size={14} />选一首跟弹</button></div>
      </section>

      <SongPicker open={pickerOpen} onClose={() => setPickerOpen(false)} onPick={(id, playlistId) => { setPickerOpen(false); if (id) navigate(practicePath(id, { playlist: playlistId })) }} />
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Song practice                                                       */
/* ------------------------------------------------------------------ */

const isTargetFor = (mode: PracticeMode) => (note: ScoreNote) => mode === 'full'
  || (mode === 'tune' ? note.melody === true : mode === 'melody' ? note.hand === 'right' : note.hand === 'left')
const quarterKey = (beat: number) => Math.round(beat * 4)

/**
 * Steps for the chosen rhythm and voice. Step-by-step practice keeps only the
 * notes of the chosen voice at each position (positions without one drop out);
 * timed practice keeps every position and lets the accompaniment play the rest.
 */
function stepsFor(song: Song, rhythm: Rhythm, mode: PracticeMode, score: ScoreNote[]) {
  if (rhythm !== 'step' || mode === 'full') return song.steps
  const own = isTargetFor(mode)
  const byBeat = new Map<number, number[]>()
  score.forEach((note) => { if (own(note)) byBeat.set(quarterKey(note.beat), [...(byBeat.get(quarterKey(note.beat)) ?? []), note.midi]) })
  const beats = stepBeats(song.steps)
  return song.steps.flatMap((step, index) => {
    const notes = Array.from(new Set((byBeat.get(quarterKey(beats[index])) ?? []).filter((note) => step.notes.includes(note))))
    return notes.length ? [{ ...step, notes, beat: beats[index] }] : []
  })
}

function SongPractice({ song }: { song: Song }) {
  const {
    device, hardwareNotes, playNote, immersive, setImmersive, progress, saveProgress,
    sessions, recordSession, playlists, findSong,
  } = useStudio()
  const { settings, updateSettings, updateDevice } = useSettings()
  const letter = useLetterKey()
  const navigate = useNavigate()
  const location = useLocation()
  const query = useMemo(() => parsePracticeQuery(location.search), [location.search])
  const saved = progress.songs[song.id]
  const meter = song.meter ?? 4
  const score = useMemo(() => scoreOf(song), [song])
  const { range, config } = useInstrumentRange(song)
  const playable = useCallback((midi: number) => midi >= range[0] && midi <= range[1], [range])

  const [bpm, setBpm] = useState(saved?.bpm ?? song.bpm)
  const [modeChoice, setMode] = useState<PracticeMode>(query.mode ?? saved?.mode ?? 'full')
  const [rhythm, setRhythm] = useState<Rhythm>(() => query.rhythm ?? (saved ? (saved.version === 'sequence' ? 'step' : saved.timing) : settings.defaultRhythm))
  const version: 'sequence' | 'score' = rhythm === 'step' ? 'sequence' : 'score'
  const timing: PracticeTiming = rhythm === 'rhythm' ? 'rhythm' : 'wait'
  const hasTune = useMemo(() => score.some((note) => note.melody), [score])
  // a song without a flagged melody falls back to both hands
  const mode: PracticeMode = modeChoice === 'tune' && !hasTune ? 'full' : modeChoice
  // a link may preset a loop (?loop=3-4): it wins over the saved position
  const [initialLoop] = useState<LoopRange | null>(() => {
    if (!query.loopBars) return null
    return loopForBars(stepBeats(stepsFor(song, rhythm, mode, score)), meter, query.loopBars[0] - 1, query.loopBars[1] - 1)
  })
  const [currentIndex, setCurrentIndex] = useState(initialLoop?.start ?? saved?.index ?? 0)
  const [demoPlaying, setDemoPlaying] = useState(false)
  const [practicing, setPracticing] = useState(false)
  const [feedback, setFeedback] = useState(initialLoop && query.loopBars ? `循环第 ${query.loopBars[0]}–${query.loopBars[1]} 小节。准备好就开始跟弹。`
    : saved ? `从上次的位置继续（第 ${saved.index + 1} 个位置）。` : '先听一遍示范，再从第一个音开始。')
  const [showHints, setShowHints] = useState(query.hints ?? saved?.hints ?? true)
  const [loop, setLoop] = useState<LoopRange | null>(initialLoop)
  const [loopAnchor, setLoopAnchor] = useState<number | null>(null)
  const [speedUp, setSpeedUp] = useState(false)
  const [pass, setPass] = useState(1)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [result, setResult] = useState<RunResult | null>(null)
  const [liveStats, setLiveStats] = useState({ hit: 0, miss: 0, wrong: 0, streak: 0 })
  const matchedRef = useRef(new Set<number>())
  const previousHardware = useRef<number[]>([])
  const tallyRef = useRef<SessionTally | null>(null)
  const controls = useAutoHide(immersive)
  usePickerShortcut(useCallback(() => setPickerOpen(true), []))

  const steps = useMemo(() => stepsFor(song, rhythm, mode, score), [song, mode, rhythm, score])
  const beats = useMemo(() => stepBeats(steps), [steps])
  const durations = useMemo(() => steps.map((step) => Math.max(0.25, step.duration ?? 1)), [steps])
  const safeIndex = Math.max(0, Math.min(currentIndex, steps.length - 1))

  const isTarget = useMemo(() => isTargetFor(mode), [mode])
  const mapNote = useCallback((note: number) => (device === 'c16' ? foldInto(note, config.c16Base) : note), [device, config.c16Base])

  // ---- practice record ----
  const bump = useCallback(() => {
    const tally = tallyRef.current
    if (tally) setLiveStats({ hit: tally.hit, miss: tally.miss, wrong: tally.wrong, streak: tally.streak })
  }, [])
  const beginTally = useCallback(() => {
    if (!tallyRef.current) tallyRef.current = newTally()
    setLiveStats({ hit: 0, miss: 0, wrong: 0, streak: 0 })
  }, [])
  const sessionContext = useRef({ song, bpm, version, sessions, recordSession, loop, showHints, mode })
  useEffect(() => { sessionContext.current = { song, bpm, version, sessions, recordSession, loop, showHints, mode } })
  /** Close the running tally: store a session and (optionally) show the result card. */
  const endSession = useCallback((completed: boolean, showCard = true) => {
    const tally = tallyRef.current
    tallyRef.current = null
    if (!tally) return
    const { song: current, bpm: tempo, version: currentVersion, sessions: history, recordSession: record, loop: looped, showHints: hints, mode: voice } = sessionContext.current
    const previousBest = songStats(history, current.id).best
    const session = sessionFromTally(tally, {
      id: crypto.randomUUID(), songId: current.id, songTitle: current.title, bpm: tempo, version: currentVersion, completed,
      loop: Boolean(looped), hints, voice: voiceLabels[voice],
    })
    if (session) record(session)
    if (!showCard || (!session && !completed)) return
    setResult({
      accuracy: accuracyOf(tally), hit: tally.hit, miss: tally.miss, wrong: tally.wrong,
      durationSec: Math.round((Date.now() - tally.startedAt) / 1000), avgOffsetMs: session?.avgOffsetMs,
      bestStreak: tally.bestStreak, completed, hardest: hardestBars(tally.barErrors), bpm: tempo, previousBest,
    })
  }, [])
  // leaving the page mid-run still keeps what was played
  useEffect(() => () => endSession(false, false), [endSession])

  const loopRange = useMemo(() => (loop ? loopBeats(beats, durations, loop) : null), [loop, beats, durations])
  const restartRef = useRef<(kind: 'listen' | 'practice', tempo: number) => void>(() => undefined)

  const player = useScorePlayer({
    score, isTarget, bpm, meter, timing, mapNote, playable,
    countInBeats: settings.countInBars * meter,
    metronome: settings.metronome,
    latencyMs: config.latencyMs,
    onJudgement: (judgement) => {
      setFeedback(describeJudgement(judgement))
      const tally = tallyRef.current
      if (!tally) return
      const bar = barOfBeat(judgement.beat, meter)
      if (judgement.type === 'hit') tallyHit(tally, judgement.offsetMs, bar)
      else tallyError(tally, judgement.type, bar)
      bump()
    },
    onFinish: (kind) => {
      if (loopRange) {
        const tempo = speedUp ? nextPassBpm(bpm, LOOP_SPEEDUP_PERCENT, TEMPO_MAX) : bpm
        setPass((count) => count + 1)
        setBpm(tempo)
        setFeedback(speedUp && tempo !== bpm ? `再来一遍，提速到 ${tempo} BPM。` : '再来一遍。')
        window.setTimeout(() => restartRef.current(kind, tempo), 0)
        return
      }
      setCurrentIndex(0)
      if (kind === 'practice') {
        setFeedback('跟弹结束。')
        endSession(true)
      } else {
        setFeedback('示范结束。可以开始跟弹了。')
        markListened(song.id)
        if (query.playlistId && neighbours.next && query.autoplay === 'listen') goToSong(neighbours.next, 'listen')
      }
    },
  })
  const scoreRunning = version === 'score' && player.kind !== null
  const displayIndex = scoreRunning ? indexAtBeat(beats, player.beat) : safeIndex
  useEffect(() => {
    restartRef.current = (kind, tempo) => player.start(kind, loopRange?.from ?? 0, { toBeat: loopRange?.to, bpm: tempo })
  })

  const currentStep = steps[displayIndex] ?? steps[0]
  /** targets in written pitch (mapped for C16), then split by what the keyboard can show */
  const allTargets = useMemo(() => {
    if (!currentStep) return []
    if (version === 'score') {
      const beat = beats[displayIndex] ?? 0
      return Array.from(new Set(score.filter((note) => Math.abs(note.beat - beat) < 1e-6 && isTarget(note)).map((note) => mapNote(note.midi))))
    }
    return Array.from(new Set(currentStep.notes.map(mapNote)))
  }, [currentStep, version, beats, displayIndex, score, isTarget, mapNote])
  const targetNotes = useMemo(() => allTargets.filter(playable), [allTargets, playable])
  const outOfRange = useMemo(() => allTargets.filter((note) => !playable(note)), [allTargets, playable])

  // ---- playlist ----
  const playlist = playlists.find((item) => item.id === query.playlistId)
  const neighbours = playlistNeighbours(playlist, song.id, (id) => Boolean(findSong(id)))
  const goToSong = (id: string, autoplay?: 'listen') => navigate(practicePath(id, { playlist: playlist?.id, autoplay }))

  // ---- remember where we are ----
  useEffect(() => {
    if (scoreRunning) return
    const timer = window.setTimeout(() => saveProgress(song.id, { index: safeIndex, mode: modeChoice, version, timing, bpm, hints: showHints }), 300)
    return () => window.clearTimeout(timer)
  }, [song.id, safeIndex, modeChoice, version, timing, bpm, showHints, scoreRunning, saveProgress])

  // ---- ?autoplay=listen starts the demo (playlist listening, the dashboard's 先听再弹) ----
  const autoplayRef = useRef(query.autoplay === 'listen')
  useEffect(() => {
    if (!autoplayRef.current) return
    const timer = window.setTimeout(() => {
      autoplayRef.current = false
      if (version === 'score') player.start('listen', 0)
      else setDemoPlaying(true)
    }, 400)
    return () => window.clearTimeout(timer)
  // run once on arrival; StrictMode's second mount reschedules the same start
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ---- step-by-step demo ----
  useEffect(() => {
    if (!demoPlaying || !currentStep) return
    const duration = Math.max(0.25, currentStep.duration ?? 1)
    allTargets.forEach((note) => playNote(note, Math.max(0.25, 60 / bpm * duration * 0.8)))
    const timer = window.setTimeout(() => {
      if (loop && safeIndex >= loop.end) {
        setCurrentIndex(loop.start)
      } else if (safeIndex === steps.length - 1) {
        setDemoPlaying(false)
        setCurrentIndex(0)
        setFeedback('示范结束。轮到你弹了。')
        markListened(song.id)
        if (playlist && neighbours.next && query.autoplay === 'listen') goToSong(neighbours.next, 'listen')
      } else {
        setCurrentIndex(safeIndex + 1)
      }
      matchedRef.current.clear()
    }, 60000 / bpm * duration)
    return () => window.clearTimeout(timer)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demoPlaying, safeIndex, currentStep, allTargets, bpm, playNote, steps.length, loop])

  const goTo = useCallback((index: number) => {
    setCurrentIndex(Math.max(0, Math.min(index, steps.length - 1)))
    matchedRef.current.clear()
    setFeedback(`从第 ${Math.min(index + 1, steps.length)} 个位置继续。`)
  }, [steps.length])

  const completeStep = useCallback((message: string) => {
    const next = advanceStep(safeIndex, steps.length, loop)
    setFeedback(next.finished ? '最后一个位置也对了，这一遍完成。' : next.wrapped ? '循环段完成，再来一遍。' : message)
    window.setTimeout(() => {
      matchedRef.current.clear()
      setCurrentIndex(next.index)
      if (next.wrapped) setPass((count) => count + 1)
      if (next.finished) {
        setPracticing(false)
        endSession(true)
      }
    }, 280)
  }, [safeIndex, steps.length, loop, endSession])

  // step-by-step: a position whose notes are all off the keyboard is played for you and skipped
  useEffect(() => {
    if (version !== 'sequence' || !practicing || demoPlaying || !currentStep || targetNotes.length || !outOfRange.length) return
    const timer = window.setTimeout(() => {
      outOfRange.forEach((note) => playNote(note, 0.5))
      completeStep('这一位置超出键盘范围，已自动代弹。')
    }, 150)
    return () => window.clearTimeout(timer)
  }, [version, practicing, demoPlaying, currentStep, targetNotes.length, outOfRange, playNote, completeStep])

  const evaluateNote = useCallback((note: number) => {
    if (version === 'score') {
      const judgement = player.judge(note)
      if (judgement) setFeedback(describeJudgement(judgement))
      return
    }
    if (!practicing || demoPlaying || targetNotes.length === 0) return
    const tally = tallyRef.current
    const bar = barOfBeat(beats[safeIndex] ?? 0, meter)
    if (!targetNotes.includes(note)) {
      if (tally) { tallyError(tally, 'wrong', bar); bump() }
      setFeedback(`听到 ${noteName(note)}。这一位置需要 ${targetNotes.map(noteName).join(' + ')}。`)
      return
    }
    if (matchedRef.current.has(note)) return
    matchedRef.current.add(note)
    if (matchedRef.current.size === targetNotes.length) {
      if (tally) { tallyHit(tally, undefined, bar); bump() }
      completeStep(currentStep.notes.length > 1 ? `${currentStep.label} 和弦完整，继续下一组。` : `${noteName(note)}，音高正确。`)
    } else {
      setFeedback(`已找到 ${matchedRef.current.size} / ${targetNotes.length} 个音，继续保持。`)
    }
  }, [version, player, practicing, demoPlaying, targetNotes, currentStep, safeIndex, beats, meter, bump, completeStep])

  useEffect(() => {
    const pressed = hardwareNotes.filter((note) => !previousHardware.current.includes(note))
    pressed.forEach(evaluateNote)
    previousHardware.current = hardwareNotes
  }, [hardwareNotes, evaluateNote])

  const handleVirtualNote = (note: number) => {
    playNote(note)
    evaluateNote(note)
  }

  // ---- transport ----
  const startScoreRun = (kind: 'listen' | 'practice', tempo = bpm, fromIndex = safeIndex) => {
    const from = loopRange && !inLoop(loop, fromIndex) ? loopRange.from : beats[fromIndex] ?? 0
    if (kind === 'practice') beginTally()
    setResult(null)
    setPass(1)
    player.start(kind, from, { toBeat: loopRange?.to, bpm: tempo })
    setFeedback(kind === 'listen'
      ? loopRange ? '循环播放这一段。' : '按谱上的真实时值播放。'
      : timing === 'wait'
        ? '伴奏照常播放，到你该弹的音会停下来等你，弹对了再继续。'
        : settings.countInBars ? `预备 ${settings.countInBars} 小节后开始，跟着节拍弹，不会停下来等你。` : '直接开始，跟着节拍弹，不会停下来等你。')
  }

  const toggleScoreRun = (kind: 'listen' | 'practice') => {
    if (player.kind === kind) {
      setCurrentIndex(displayIndex)
      player.stop()
      setFeedback(kind === 'listen' ? '已暂停示范。' : '已暂停跟弹。')
      if (kind === 'practice') endSession(false)
      return
    }
    if (player.kind === 'practice') endSession(false, false)
    startScoreRun(kind)
  }

  const toggleSequencePractice = () => {
    if (practicing) {
      setPracticing(false)
      setFeedback('已暂停。')
      endSession(false)
      return
    }
    beginTally()
    setResult(null)
    setPass(1)
    setPracticing(true)
    setDemoPlaying(false)
    if (loop && !inLoop(loop, safeIndex)) setCurrentIndex(loop.start)
    setFeedback('开始吧，弹出当前提示音。')
  }
  const togglePractice = () => (version === 'score' ? toggleScoreRun('practice') : toggleSequencePractice())
  const toggleListen = () => {
    if (version === 'score') { toggleScoreRun('listen'); return }
    if (practicing) { setPracticing(false); endSession(false, false) }
    setDemoPlaying(!demoPlaying)
  }
  const practiceRunning = version === 'score' ? player.kind === 'practice' : practicing
  const listenRunning = version === 'score' ? player.kind === 'listen' : demoPlaying
  // 谱面推进: page turns at your own pace, smooth scroll when time drives the score (自动)
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const advance = resolveAdvance(settings.scoreAdvance, { rhythm, listening: listenRunning, reducedMotion })

  const selectStep = (index: number) => {
    const target = Math.max(0, Math.min(index, steps.length - 1))
    if (loop && !inLoop(loop, target)) { setLoop(null); setLoopAnchor(null) }
    goTo(target)
    if (scoreRunning && player.kind) player.start(player.kind, beats[target] ?? 0, { toBeat: loop && inLoop(loop, target) ? loopRange?.to : undefined })
  }

  const stopEverything = () => {
    if (player.kind === 'practice' || practicing) endSession(false, false)
    player.stop()
    setDemoPlaying(false)
    setPracticing(false)
  }

  const switchRhythm = (next: Rhythm) => {
    stopEverything()
    setRhythm(next)
    setCurrentIndex(0)
    setLoop(null)
    setLoopAnchor(null)
    matchedRef.current.clear()
    setFeedback(next === 'wait' ? '等我弹：伴奏按谱播放，到你的音停下来等你。' : next === 'rhythm' ? '跟节拍：不等你，判断你的节奏。' : '一步一步：一次一个位置，弹对才前进。')
  }

  const switchMode = (next: PracticeMode) => {
    stopEverything()
    setMode(next)
    setLoop(null)
    setLoopAnchor(null)
    goTo(0)
  }

  const changeTempo = (next: number) => {
    const tempo = Math.min(TEMPO_MAX, Math.max(TEMPO_MIN, next))
    setBpm(tempo)
    // takes effect from the current beat; nothing restarts
    if (scoreRunning) player.retime(tempo)
  }

  const restart = () => {
    stopEverything()
    setCurrentIndex(loop?.start ?? 0)
    setLiveStats({ hit: 0, miss: 0, wrong: 0, streak: 0 })
    matchedRef.current.clear()
    setFeedback(loop ? '回到循环段开头。' : '已经回到开头。准备好就开始。')
  }

  // ---- loops ----
  const applyLoop = (range: LoopRange | null, message?: string) => {
    const wasRunning = player.kind
    setLoop(range)
    setLoopAnchor(null)
    setPass(1)
    if (!range) { setFeedback(message ?? '已取消循环。'); return }
    const lb = loopBeats(beats, durations, range)
    setCurrentIndex(range.start)
    const [first, last] = [barOfBeat(lb.from, meter) + 1, barOfBeat(lb.to - 1e-3, meter) + 1]
    setFeedback(message ?? (first === last ? `循环第 ${first} 小节。` : `循环第 ${first}–${last} 小节。`))
    if (version === 'score' && wasRunning) player.start(wasRunning, lb.from, { toBeat: lb.to })
  }
  const loopBar = (bar: number) => {
    const range = loopForBars(beats, meter, bar, bar)
    setResult(null)
    if (range) applyLoop(range, `循环第 ${bar + 1} 小节。准备好就开始跟弹。`)
  }
  const pressLoop = () => {
    const next = pressLoopKey({ anchor: loopAnchor, loop }, displayIndex)
    if (next.loop) applyLoop(next.loop)
    else if (next.anchor !== null) { setLoopAnchor(next.anchor); setFeedback(`循环起点：第 ${next.anchor + 1} 个位置。移到终点再按 L，或在谱面上拖选。`) }
    else applyLoop(null)
  }

  // ---- bar overview ----
  const totalBars = useMemo(() => barCount(beats, meter, version === 'score' ? scoreEnd(score) : 0), [beats, meter, version, score])
  const density = useMemo(() => {
    const counts = Array.from({ length: totalBars }, () => 0)
    beats.forEach((beat, index) => { const bar = barOfBeat(beat, meter); if (bar < totalBars) counts[bar] += steps[index].notes.length })
    return counts
  }, [beats, meter, totalBars, steps])
  const vocalRuns = useMemo(() => vocalBarRuns(song.vocalSections ?? sectionsFromMelody(score, meter), meter), [song.vocalSections, score, meter])
  const currentBar = Math.min(totalBars - 1, barOfBeat(scoreRunning ? player.beat : beats[displayIndex] ?? 0, meter))
  const loopBarsShown: [number, number] | null = loopRange ? [barOfBeat(loopRange.from, meter), barOfBeat(loopRange.to - 1e-3, meter)] : null
  const jumpToBar = (bar: number) => selectStep(stepForBar(beats, meter, bar))

  // ---- keyboard shortcuts (G6) ----
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (isTyping(event.target) || event.metaKey || event.ctrlKey || event.altKey || pickerOpen || result) return
      const key = event.key
      if (key === ' ') toggleListen()
      else if (key === 'Enter') togglePractice()
      else if (key === 'ArrowLeft' || key === 'ArrowRight') {
        const direction = key === 'ArrowRight' ? 1 : -1
        if (event.shiftKey) jumpToBar(Math.max(0, Math.min(totalBars - 1, currentBar + direction)))
        else selectStep(displayIndex + direction)
      } else if (key === '[' || key === ']') changeTempo(bpm + (key === ']' ? 5 : -5))
      else if (letter(event, 'h')) setShowHints((value) => !value)
      else if (letter(event, 'l')) pressLoop()
      else if (letter(event, 'm')) updateSettings({ metronome: !settings.metronome })
      else if (letter(event, 'f')) setImmersive(!immersive)
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // ---- result card actions ----
  const again = (tempo = bpm) => {
    setResult(null)
    setCurrentIndex(loop?.start ?? 0)
    if (version === 'score') startScoreRun('practice', tempo, loop?.start ?? 0)
    else {
      beginTally()
      setPracticing(true)
      setFeedback('再来一遍。')
    }
  }
  const faster = () => {
    const tempo = nextPassBpm(bpm, LOOP_SPEEDUP_PERCENT, TEMPO_MAX)
    setBpm(tempo)
    again(tempo)
  }

  const stats = songStats(sessions, song.id)
  const accuracy = accuracyOf(liveStats)

  const transport = (
    <div className="transport-buttons">
      <button className={`primary-button practice-start ${practiceRunning ? 'running' : ''}`} onClick={togglePractice} title="开始跟弹（Enter）">
        {practiceRunning ? <Pause size={15} fill="currentColor" /> : <span className="record-dot" />}{practiceRunning ? '暂停跟弹' : '开始跟弹'}
      </button>
      <button className="secondary-button listen-button" onClick={toggleListen} aria-pressed={listenRunning} title="听示范（空格）">
        {listenRunning ? <Pause size={14} fill="currentColor" /> : <Headphones size={15} />}{listenRunning ? '暂停示范' : '听示范'}
      </button>
      <button className="icon-button" onClick={restart} aria-label="从头开始" title="从头开始"><RotateCcw size={16} /></button>
    </div>
  )
  const tempoControl = (
    <label className="tempo-control" title="速度：跟弹中也可以调，从当前拍生效（[ ] 键）"><Gauge size={15} /><span className="visually-hidden">速度</span><input type="range" min={TEMPO_MIN} max={TEMPO_MAX} value={bpm} onChange={(event) => changeTempo(Number(event.target.value))} aria-label="速度" /><output>{bpm} <small>BPM</small></output></label>
  )
  const loopControl = loop ? (
    <span className="loop-chip" title="按 L 取消循环">
      <Repeat size={13} />循环 {loopBarsShown ? (loopBarsShown[0] === loopBarsShown[1] ? `第 ${loopBarsShown[0] + 1} 小节` : `${loopBarsShown[0] + 1}–${loopBarsShown[1] + 1} 小节`) : ''}{pass > 1 ? ` · 第 ${pass} 遍` : ''}
      <button className={`chip-toggle ${speedUp ? 'on' : ''}`} aria-pressed={speedUp} onClick={() => setSpeedUp(!speedUp)} title={`每遍提速 ${LOOP_SPEEDUP_PERCENT}%`}>+{LOOP_SPEEDUP_PERCENT}%/遍</button>
      <button className="icon-mini" onClick={() => applyLoop(null)} aria-label="取消循环"><X size={12} /></button>
    </span>
  ) : (
    <button className={`chip-toggle ${loopAnchor !== null ? 'on' : ''}`} onClick={pressLoop} title="在谱面上拖选一段，或按 L 设起点、再按 L 设终点">
      <Repeat size={13} />{loopAnchor !== null ? '设终点' : 'A-B 循环'}<kbd>L</kbd>
    </button>
  )

  return (
    <div className={`practice-page page-enter ${immersive ? 'immersive-practice' : ''}`}>
      {!immersive && <>
        <header className="practice-heading">
          <div className="practice-title">
            <button className="song-switch" onClick={() => setPickerOpen(true)} aria-haspopup="dialog" title="换一首（⌘K）">
              <h1>{song.title}</h1><ChevronDown size={18} />
            </button>
            <span className="practice-source">{song.artist}</span>
            <span className="practice-key">{song.key} · {meter}/4</span>
            {playlist && neighbours.position >= 0 && (
              <span className="playlist-chip" title={`歌单：${playlist.name}`}>
                <button className="icon-mini" onClick={() => neighbours.previous && goToSong(neighbours.previous)} disabled={!neighbours.previous} aria-label="歌单上一首"><SkipBack size={12} /></button>
                <ListMusic size={13} />{playlist.name} · {neighbours.position + 1}/{neighbours.total}
                <button className="icon-mini" onClick={() => neighbours.next && goToSong(neighbours.next)} disabled={!neighbours.next} aria-label="歌单下一首"><SkipForward size={12} /></button>
              </span>
            )}
            <Link className="free-play-link" to="/practice" title="不选曲目，自由弹奏"><X size={13} />自由弹奏</Link>
          </div>
          <div className="practice-heading-actions">
            {song.scoreUrl && <a className="compact-button" href={song.scoreUrl} target="_blank" rel="noreferrer"><FileText size={14} />五线谱 PDF</a>}
            <button className="compact-button" onClick={() => setImmersive(true)} title="沉浸练习（F）"><Expand size={14} />沉浸练习</button>
          </div>
        </header>

        <div className="practice-toolbar">
          {transport}
          <Segmented label="声部" size="sm" value={mode} onChange={switchMode}
            options={[{ value: 'full', label: '双手' }, { value: 'melody', label: '右手' }, { value: 'chords', label: '左手' }, ...(hasTune ? [{ value: 'tune' as const, label: '旋律', title: '只弹人声旋律，伴奏照常播放' }] : [])]} />
          <Segmented label="节奏" size="sm" value={rhythm} onChange={switchRhythm} disabled={practiceRunning}
            options={[{ value: 'wait', label: '等我弹', title: '伴奏按谱走，到你的音停下来等你' }, { value: 'rhythm', label: '跟节拍', title: '不等你，判断节奏' }, { value: 'step', label: '一步一步', title: '一次一个位置，弹对才前进' }]} />
          <div className="toolbar-end">
            {tempoControl}
            <div className="settings-popover-root">
              <button className={`icon-button ${settingsOpen ? 'active' : ''}`} onClick={() => setSettingsOpen(!settingsOpen)} aria-expanded={settingsOpen} aria-label="练习设置" title="练习设置"><Settings2 size={16} /></button>
              {settingsOpen && (
                <div className="practice-settings" role="dialog" aria-label="练习设置" onKeyDown={(event) => { if (event.key === 'Escape') setSettingsOpen(false) }}>
                  <Switch checked={showHints} onChange={setShowHints} icon={<Lightbulb size={14} />} label="目标提示（H）" />
                  <Switch checked={settings.metronome} onChange={(value) => updateSettings({ metronome: value })} icon={<Timer size={14} />} label="节拍器（M）" hint="跟节拍和听示范时打拍子" />
                  <label className="range-field compact"><span className="select-label">节拍器音量</span><input type="range" min={0} max={100} value={Math.round(settings.metronomeVolume * 100)} onChange={(event) => updateSettings({ metronomeVolume: Number(event.target.value) / 100 })} /><output>{Math.round(settings.metronomeVolume * 100)}%</output></label>
                  <div className="settings-field"><span className="select-label">谱面推进</span>
                    <Segmented label="谱面推进" size="sm" value={settings.scoreAdvance} onChange={(value) => updateSettings({ scoreAdvance: value })}
                      options={ADVANCE_CHOICES.map((value) => ({ value, label: ADVANCE_LABELS[value], title: ADVANCE_TITLES[value] }))} />
                  </div>
                  <div className="settings-field"><span className="select-label">预备拍</span>
                    <Segmented label="预备拍" size="sm" value={settings.countInBars} onChange={(value) => updateSettings({ countInBars: value })} options={[{ value: 0, label: '无' }, { value: 1, label: '1 小节' }, { value: 2, label: '2 小节' }]} />
                  </div>
                  {device === 'piano' && (
                    <div className="settings-field"><span className="select-label">键盘范围</span>
                      <Segmented<string> label="键盘范围" size="sm" value={String(config.keys)} onChange={(value) => updateDevice('piano', { keys: value === 'fit' ? 'fit' : Number(value) as 49 | 61 | 76 | 88 })}
                        options={[{ value: '49', label: '49' }, { value: '61', label: '61' }, { value: '76', label: '76' }, { value: '88', label: '88' }, { value: 'fit', label: '按曲目' }]} />
                    </div>
                  )}
                  <p className="settings-hint">更多：<Link to="/settings">设置</Link> · <Link to="/devices">设备</Link> · 按 <kbd>?</kbd> 看快捷键</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </>}

      <section className="practice-score-section">
        <ScoreRibbon
          steps={steps}
          currentIndex={displayIndex}
          onSelect={selectStep}
          keyLabel={song.jianpuKey ?? (song.key === 'C 大调' ? '1 = C' : '调性待校对')}
          keyName={song.key}
          meter={song.meter}
          score={score}
          loop={loop}
          loopAnchor={loopAnchor}
          onLoopSelect={(range) => applyLoop(range)}
          advance={advance}
          playhead={scoreRunning ? Math.max(player.beat, player.startBeat) : null}
          waiting={scoreRunning && player.waiting}
          flowBpm={version === 'sequence' && demoPlaying ? bpm : null}
        />
        <div className="score-navigation">
          <button onClick={() => selectStep(displayIndex - 1)} disabled={displayIndex === 0} aria-label="上一位置"><ChevronLeft size={15} /><span>上一位置</span></button>
          {totalBars > 1
            ? <BarMinimap totalBars={totalBars} currentBar={Math.max(0, currentBar)} density={density} vocalRuns={vocalRuns} loopBars={loopBarsShown}
                onJump={jumpToBar} onLoopBars={(first, last) => applyLoop(loopForBars(beats, meter, first, last))} />
            : <span className="minimap-placeholder" />}
          {!immersive && loopControl}
          {totalBars > 1
            ? <BarCounter currentBar={Math.max(0, currentBar)} totalBars={totalBars} onJump={jumpToBar} />
            : <span className="bar-counter">{String(displayIndex + 1).padStart(2, '0')} / {String(steps.length).padStart(2, '0')}</span>}
          <button onClick={() => selectStep(displayIndex + 1)} disabled={displayIndex === steps.length - 1} aria-label="下一位置"><span>下一位置</span><ChevronRight size={15} /></button>
        </div>
      </section>

      <InstrumentPanel targetNotes={showHints ? targetNotes : []} outOfRange={outOfRange} onNote={handleVirtualNote} range={range} c16Base={config.c16Base} />

      {immersive ? (
        <div className={`immersive-controls ${controls.visible ? '' : 'hidden'}`} onPointerEnter={() => controls.hover(true)} onPointerLeave={() => controls.hover(false)}>
          {transport}
          {loopControl}
          {tempoControl}
          <ImmersiveDevice />
          <span className="immersive-feedback" aria-live="polite">{feedback}</span>
        </div>
      ) : (
        <section className="practice-feedback" aria-live="polite">
          <div className="feedback-main"><span className="feedback-pulse" /><div><small>{version === 'score' && player.waiting ? `等你弹 ${targetNotes.map(noteName).join(' + ')}` : '实时反馈'}</small><p>{feedback}</p></div></div>
          <div className="feedback-target"><small>当前目标</small><strong>{currentStep?.label ?? '暂无'}</strong><span>{targetNotes.map(noteName).join(' + ')}</span></div>
          <div className="feedback-stat"><small>弹准</small><strong>{liveStats.hit}</strong></div>
          <div className="feedback-stat"><small>漏 / 错</small><strong>{liveStats.miss} / {liveStats.wrong}</strong></div>
          <div className="feedback-metric" title={stats.best !== null ? `这首曲子之前最好 ${formatAccuracy(stats.best)}` : '还没有这首曲子的练习记录'}>
            <small>准确率 · 连对</small>
            <strong>{formatAccuracy(accuracy)}</strong><span>连对 {liveStats.streak}{stats.best !== null ? ` · 最好 ${formatAccuracy(stats.best)}` : ''}</span>
          </div>
        </section>
      )}

      {result && (
        <ResultCard
          result={result}
          onClose={() => setResult(null)}
          onAgain={() => again()}
          onFaster={faster}
          onLoopBar={loopBar}
          next={playlist && neighbours.next ? { title: findSong(neighbours.next)?.title ?? '下一首', onNext: () => goToSong(neighbours.next!) } : undefined}
        />
      )}
      <SongPicker
        open={pickerOpen}
        currentSongId={song.id}
        onClose={() => setPickerOpen(false)}
        onPick={(id, playlistId) => { setPickerOpen(false); navigate(id ? practicePath(id, { playlist: playlistId }) : '/practice') }}
      />
    </div>
  )
}

/** Today's plan step 01 ("先听，再弹") is ticked once a demo of the song played to the end. */
function markListened(songId: string) {
  try {
    const today = new Date().toDateString()
    const stored = JSON.parse(localStorage.getItem('motiflab-listened') ?? '{}') as { date?: string; songs?: string[] }
    const songs = stored.date === today ? stored.songs ?? [] : []
    localStorage.setItem('motiflab-listened', JSON.stringify({ date: today, songs: Array.from(new Set([...songs, songId])) }))
  } catch { /* storage blocked */ }
}
