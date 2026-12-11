import { useEffect, useMemo, useState } from 'react'
import { AudioLines, FileAudio, LoaderCircle, Play, Save } from 'lucide-react'
import { useStudio } from '../context/StudioContext'
import { chordStepsFromAnalysis, chordToNotes, type AudioAnalysis } from '../lib/chords'
import type { PracticeStep, Song } from '../types'

const analysisUrl = `${import.meta.env.BASE_URL}api/audio-analysis`
/** "只要和弦": ChordFlask analysis of the chosen audio file, chord proofreading, save. */
export function AudioImport({ file, onSave }: { file: File; onSave: (song: Song) => Promise<void> }) {
  const [title, setTitle] = useState(file.name.replace(/\.[^.]+$/, ''))
  const [analysis, setAnalysis] = useState<AudioAnalysis | null>(null)
  const [steps, setSteps] = useState<PracticeStep[]>([])
  const [analyzer, setAnalyzer] = useState<'btc' | 'chordino'>('btc')
  const [analyzing, setAnalyzing] = useState(false)
  const [bridgeOnline, setBridgeOnline] = useState<boolean | null>(null)
  const [error, setError] = useState('')
  const { playNote } = useStudio()

  const checkBridge = async () => {
    try {
      const response = await fetch(analysisUrl)
      const result = await response.json() as { ready?: boolean }
      setBridgeOnline(response.ok && result.ready === true)
    } catch { setBridgeOnline(false) }
  }

  useEffect(() => {
    let active = true
    fetch(analysisUrl).then(async (response) => {
      const result = await response.json() as { ready?: boolean }
      if (active) setBridgeOnline(response.ok && result.ready === true)
    }).catch(() => { if (active) setBridgeOnline(false) })
    return () => { active = false }
  }, [])

  // the parent remounts this panel (key) for every new file
  const fileUrl = useMemo(() => URL.createObjectURL(file), [file])
  useEffect(() => () => URL.revokeObjectURL(fileUrl), [fileUrl])

  const analyze = async () => {
    if (!file) return
    setAnalyzing(true)
    setError('')
    setAnalysis(null)
    try {
      const response = await fetch(analysisUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-File-Name': encodeURIComponent(file.name),
          'X-Chord-Analyzer': analyzer,
        },
        body: file,
      })
      const result = await response.json() as AudioAnalysis & { error?: string }
      if (!response.ok) throw new Error(result.error || '本地分析失败。')
      const converted = chordStepsFromAnalysis(result)
      if (!converted.length) throw new Error('没有识别到可练习的和弦，请换一段音乐或改用手动 MIDI 导入。')
      setAnalysis(result)
      setSteps(converted)
      setBridgeOnline(true)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '无法连接本地分析服务。')
    } finally { setAnalyzing(false) }
  }

  const updateChord = (index: number, label: string) => {
    setSteps((current) => current.map((step, stepIndex) => {
      if (stepIndex !== index) return step
      try { return { ...step, label, numeral: label, notes: chordToNotes(label) } }
      catch { return { ...step, label, numeral: label, notes: [] } }
    }))
  }

  const savePractice = async () => {
    if (!analysis) return
    const invalidIndex = steps.findIndex((step) => !step.notes.length)
    if (invalidIndex >= 0) {
      setError(`第 ${invalidIndex + 1} 个和弦无法识别，请修改后再保存。`)
      return
    }
    try {
      await onSave({
        id: crypto.randomUUID(), title: title.trim() || analysis.fileName,
        artist: 'ChordFlask 本地分析', key: '调性待校对',
        bpm: Math.round(analysis.bpm ?? 80), meter: analysis.meter,
        level: '自选曲', source: 'audio', steps,
      })
      setAnalysis(null)
      setSteps([])
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '保存失败。')
    }
  }

  return (
    <div className="audio-import">
      <div className={`integration-status ${bridgeOnline ? 'online' : ''}`}>
        <span className="status-dot" />
        <div><strong>{bridgeOnline === false ? '本地桥接未连接' : 'ChordFlask 本地分析'}</strong><small>{bridgeOnline === false ? '请通过 npm run dev 启动本地系统，再重新连接。' : '自动生成和弦、BPM 与拍点候选。两套引擎都可能误识别，保存前请对照原曲校对。'}</small></div>
        {bridgeOnline === false && <button className="text-button" onClick={() => void checkBridge()}>重新连接</button>}
      </div>

      <div className="audio-source-player"><div><FileAudio size={19} /><strong>原音频对照</strong></div><audio src={fileUrl} controls preload="metadata">你的浏览器不支持音频播放。</audio></div>
      {error && <p className="form-error" role="alert">{error}</p>}

      <label className="midi-input-select">识别引擎
        <select value={analyzer} disabled={analyzing} onChange={(event) => setAnalyzer(event.target.value as 'btc' | 'chordino')}>
          <option value="btc">BTC · Transformer 和弦候选</option>
          <option value="chordino">Chordino · 色度和弦候选</option>
        </select>
      </label>
      {!analysis && <button className="primary-button audio-analyze-button" disabled={analyzing} onClick={() => void analyze()}>
        {analyzing ? <LoaderCircle className="spin" size={18} /> : <AudioLines size={18} />}
        {analyzing ? '正在本机分析和弦与拍点…' : '开始本地分析'}
      </button>}
      {analyzing && <p className="analysis-note">整首歌曲需要更长时间，请保持此页面打开。原音频不会发送到云端。</p>}

      {analysis && (
        <section className="analysis-results">
          <div className="analysis-heading">
            <div><p className="eyebrow">{analysis.engine} · 候选结果</p><h2>先对照原曲校对，再生成练习。</h2></div>
            <div className="analysis-metrics"><span><strong>{Math.round(analysis.bpm ?? 80)}</strong>BPM</span><span><strong>{analysis.meter}/4</strong>拍号候选</span><span><strong>{steps.length}</strong>组和弦</span></div>
          </div>
          <label className="audio-title-field">练习名称<input value={title} onChange={(event) => setTitle(event.target.value)} /></label>
          <div className="chord-editor" aria-label="校对识别和弦">
            {steps.map((step, index) => (
              <div className={`chord-editor-row ${step.notes.length ? '' : 'invalid'}`} key={step.id}>
                <span>{String(index + 1).padStart(2, '0')}</span>
                <input aria-label={`第 ${index + 1} 个和弦`} value={step.label} onChange={(event) => updateChord(index, event.target.value)} />
                <small>{step.duration ?? 1} 拍</small>
                <button className="icon-button" aria-label={`试听第 ${index + 1} 个和弦`} title="试听和弦" disabled={!step.notes.length} onClick={() => step.notes.forEach((note) => playNote(note, Math.min(3, Math.max(0.5, (step.duration ?? 1) * 60 / (analysis.bpm ?? 80)))))}><Play size={15} /></button>
              </div>
            ))}
          </div>
          <div className="analysis-actions">
            <button className="text-button" onClick={() => void analyze()} disabled={analyzing}>重新分析</button>
            <button className="primary-button" onClick={() => void savePractice()}><Save size={17} />存入曲库</button>
          </div>
        </section>
      )}
    </div>
  )
}
