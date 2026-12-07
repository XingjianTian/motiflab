import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Expand, Gauge, Lightbulb, Pause, Play, RotateCcw, Volume2 } from 'lucide-react'
import { InstrumentStage } from '../components/InstrumentStage'
import { ScoreRibbon } from '../components/ScoreRibbon'
import { useStudio } from '../context/StudioContext'
import { noteName } from '../types'

type PracticeMode = 'full' | 'melody' | 'chords'

const foldToPads = (note: number) => {
  let mapped = note
  while (mapped < 60) mapped += 12
  while (mapped > 75) mapped -= 12
  return mapped
}

export function PracticePage() {
  const {
    device, setDevice, selectedSong, activeNotes, hardwareNotes, playNote,
    immersive, setImmersive, midi,
  } = useStudio()
  const [bpm, setBpm] = useState(selectedSong.bpm)
  const [mode, setMode] = useState<PracticeMode>('full')
  const [currentIndex, setCurrentIndex] = useState(0)
  const [demoPlaying, setDemoPlaying] = useState(false)
  const [practicing, setPracticing] = useState(false)
  const [feedback, setFeedback] = useState('先听一遍示范，再从第一个音开始。')
  const [correctCount, setCorrectCount] = useState(0)
  const [mistakeCount, setMistakeCount] = useState(0)
  const [showHints, setShowHints] = useState(true)
  const matchedRef = useRef(new Set<number>())
  const previousHardware = useRef<number[]>([])

  const steps = useMemo(() => selectedSong.steps.flatMap((step) => {
    if (mode === 'melody') return [{ ...step, notes: [Math.max(...step.notes)] }]
    if (mode === 'chords') return step.notes.length > 1 ? [step] : []
    return [step]
  }), [selectedSong, mode])

  const currentStep = steps[currentIndex] ?? steps[0]
  const targetNotes = useMemo(() => {
    if (!currentStep) return []
    const mapped = device === 'c16' ? currentStep.notes.map(foldToPads) : currentStep.notes
    return Array.from(new Set(mapped))
  }, [currentStep, device])

  const goTo = useCallback((index: number) => {
    setCurrentIndex(Math.max(0, Math.min(index, steps.length - 1)))
    matchedRef.current.clear()
    setFeedback(`从第 ${Math.min(index + 1, steps.length)} 个位置继续。`)
  }, [steps.length])

  useEffect(() => {
    if (!demoPlaying || !currentStep) return
    targetNotes.forEach((note) => playNote(note, Math.max(0.25, 60 / bpm * 0.8)))
    const timer = window.setTimeout(() => {
      if (currentIndex === steps.length - 1) {
        setDemoPlaying(false)
        setCurrentIndex(0)
        setFeedback('示范结束。轮到你弹了。')
      } else {
        setCurrentIndex((index) => index + 1)
        matchedRef.current.clear()
      }
    }, 60000 / bpm)
    return () => window.clearTimeout(timer)
  }, [demoPlaying, currentIndex, currentStep, targetNotes, bpm, playNote, steps.length])

  const evaluateNote = useCallback((note: number) => {
    if (!practicing || demoPlaying || targetNotes.length === 0) return
    if (!targetNotes.includes(note)) {
      setMistakeCount((count) => count + 1)
      setFeedback(`听到 ${noteName(note)}。这一位置需要 ${targetNotes.map(noteName).join(' + ')}。`)
      return
    }
    if (matchedRef.current.has(note)) return
    matchedRef.current.add(note)
    if (matchedRef.current.size === targetNotes.length) {
      setCorrectCount((count) => count + 1)
      setFeedback(currentStep.notes.length > 1 ? `${currentStep.label} 和弦完整，继续下一组。` : `${noteName(note)}，音高正确。`)
      window.setTimeout(() => {
        setCurrentIndex((index) => (index + 1) % steps.length)
        matchedRef.current.clear()
      }, 280)
    } else {
      setFeedback(`已找到 ${matchedRef.current.size} / ${targetNotes.length} 个音，继续保持。`)
    }
  }, [practicing, demoPlaying, targetNotes, currentStep, steps.length])

  useEffect(() => {
    const pressed = hardwareNotes.filter((note) => !previousHardware.current.includes(note))
    pressed.forEach(evaluateNote)
    previousHardware.current = hardwareNotes
  }, [hardwareNotes, evaluateNote])

  const handleVirtualNote = (note: number) => {
    playNote(note)
    evaluateNote(note)
  }

  const restart = () => {
    setDemoPlaying(false)
    setCurrentIndex(0)
    setCorrectCount(0)
    setMistakeCount(0)
    matchedRef.current.clear()
    setFeedback('已经回到开头。准备好就开始。')
  }

  return (
    <div className="practice-page page-enter">
      <header className="practice-heading">
        <div>
          <p className="eyebrow">{selectedSong.artist}</p>
          <h1>{selectedSong.title}</h1>
        </div>
        <div className="practice-device-tabs" aria-label="练习设备">
          <button className={device === 'piano' ? 'active' : ''} onClick={() => setDevice('piano')}>电钢琴</button>
          <button className={device === 'c16' ? 'active' : ''} onClick={() => setDevice('c16')}>TempoPAD C16</button>
        </div>
        <button className="secondary-button" onClick={() => setImmersive(!immersive)}><Expand size={16} />{immersive ? '退出专注' : '沉浸练习'}</button>
      </header>

      <div className="practice-toolbar">
        <div className="transport-buttons">
          <button className="primary-button" onClick={() => { setDemoPlaying(!demoPlaying); setPracticing(false) }}>
            {demoPlaying ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}{demoPlaying ? '暂停示范' : '听示范'}
          </button>
          <button className={`practice-start ${practicing ? 'running' : ''}`} onClick={() => { setPracticing(!practicing); setDemoPlaying(false); setFeedback(practicing ? '已暂停。' : '开始吧，弹出当前提示音。') }}>
            <span className="record-dot" />{practicing ? '暂停跟弹' : '开始跟弹'}
          </button>
          <button className="icon-button" onClick={restart} aria-label="从头开始" title="从头开始"><RotateCcw size={18} /></button>
        </div>
        <label className="tempo-control"><Gauge size={17} /><span>速度</span><input type="range" min="40" max="160" value={bpm} onChange={(event) => setBpm(Number(event.target.value))} /><output>{bpm} <small>BPM</small></output></label>
        <label className="hint-toggle"><input type="checkbox" checked={showHints} onChange={(event) => setShowHints(event.target.checked)} /><Lightbulb size={16} />目标提示</label>
      </div>

      <section className="practice-score-section">
        <div className="score-meta">
          <div className="mode-tabs">
            <button className={mode === 'full' ? 'active' : ''} onClick={() => { setMode('full'); goTo(0) }}>完整练习</button>
            <button className={mode === 'melody' ? 'active' : ''} onClick={() => { setMode('melody'); goTo(0) }}>单音简化</button>
            <button className={mode === 'chords' ? 'active' : ''} onClick={() => { setMode('chords'); goTo(0) }}>和弦练习</button>
          </div>
          <span>{selectedSong.key} · 4/4</span>
        </div>
        <ScoreRibbon steps={steps} currentIndex={currentIndex} onSelect={goTo} />
        <div className="score-navigation">
          <button onClick={() => goTo(currentIndex - 1)} disabled={currentIndex === 0}><ChevronLeft size={16} />上一位置</button>
          <span>{String(currentIndex + 1).padStart(2, '0')} / {String(steps.length).padStart(2, '0')}</span>
          <button onClick={() => goTo(currentIndex + 1)} disabled={currentIndex === steps.length - 1}>下一位置<ChevronRight size={16} /></button>
        </div>
      </section>

      <section className="instrument-workspace">
        <div className="instrument-titlebar">
          <div><span className="live-dot" /><strong>{device === 'piano' ? '电钢琴' : 'TempoPAD C16'}</strong><small>{midi.status === 'connected' ? 'MIDI 已连接' : '屏幕演奏模式'}</small></div>
          <span>{device === 'piano' ? 'C3 – B4 · 点击琴键或连接 MIDI' : 'PAD 1–16 · 超出范围自动折回八度'}</span>
        </div>
        <InstrumentStage device={device} activeNotes={activeNotes} targetNotes={showHints ? targetNotes : []} onNote={handleVirtualNote} immersive={immersive} />
      </section>

      <section className="practice-feedback" aria-live="polite">
        <div className="feedback-main"><span className="feedback-pulse" /><div><small>实时反馈</small><p>{feedback}</p></div></div>
        <div className="feedback-target"><small>当前目标</small><strong>{currentStep?.label ?? '暂无'}</strong><span>{targetNotes.map(noteName).join(' + ')}</span></div>
        <div className="feedback-stat"><small>已完成</small><strong>{correctCount}</strong></div>
        <div className="feedback-stat"><small>需调整</small><strong>{mistakeCount}</strong></div>
        <div className="feedback-volume"><Volume2 size={17} /><span>演奏声音由网页总音量统一控制</span></div>
      </section>
    </div>
  )
}
