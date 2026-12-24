import { useEffect, useMemo, useState } from 'react'
import { AudioLines, FileAudio, LoaderCircle, Play, Save } from 'lucide-react'
import { ARTISTS, KEY_TO_CHECK, LEVELS } from '../data/stored'
import { useStudio } from '../context/StudioContext'
import { errorTx, show, tx, useMessages, type Text } from '../i18n'
import { chordStepsFromAnalysis, chordToNotes, type AudioAnalysis } from '../lib/chords'
import { CodedError, errorFromBody, type ErrorBody } from '../lib/codedError.ts'
import type { PracticeStep, Song } from '../types'

const analysisUrl = `${import.meta.env.BASE_URL}api/audio-analysis`
/** Chords only: ChordFlask analysis of the chosen audio file, chord proofreading, save. */
export function AudioImport({ file, onSave }: { file: File; onSave: (song: Song) => Promise<void> }) {
  const m = useMessages()
  const [title, setTitle] = useState(file.name.replace(/\.[^.]+$/, ''))
  const [analysis, setAnalysis] = useState<AudioAnalysis | null>(null)
  const [steps, setSteps] = useState<PracticeStep[]>([])
  const [analyzer, setAnalyzer] = useState<'btc' | 'chordino'>('btc')
  const [analyzing, setAnalyzing] = useState(false)
  const [bridgeOnline, setBridgeOnline] = useState<boolean | null>(null)
  const [error, setError] = useState<Text>('')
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
      const result = await response.json() as AudioAnalysis & ErrorBody
      if (!response.ok) throw errorFromBody(result, 'analysisLocal')
      const converted = chordStepsFromAnalysis(result)
      if (!converted.length) throw new CodedError('analysisNoChords')
      setAnalysis(result)
      setSteps(converted)
      setBridgeOnline(true)
    } catch (cause) {
      setError(errorTx(cause, 'analysisOffline'))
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
      setError(tx((m) => m.audio.invalidChord(invalidIndex + 1)))
      return
    }
    try {
      await onSave({
        id: crypto.randomUUID(), title: title.trim() || analysis.fileName,
        artist: ARTISTS.audio, key: KEY_TO_CHECK,
        bpm: Math.round(analysis.bpm ?? 80), meter: analysis.meter,
        level: LEVELS.own, source: 'audio', steps,
      })
      setAnalysis(null)
      setSteps([])
    } catch (cause) {
      setError(errorTx(cause, 'saveFailed'))
    }
  }

  return (
    <div className="audio-import">
      <div className={`integration-status ${bridgeOnline ? 'online' : ''}`}>
        <span className="status-dot" />
        <div><strong>{bridgeOnline === false ? m.audio.offline : m.audio.ready}</strong><small>{bridgeOnline === false ? m.audio.offlineHint : m.audio.readyHint}</small></div>
        {bridgeOnline === false && <button className="text-button" onClick={() => void checkBridge()}>{m.common.reconnect}</button>}
      </div>

      <div className="audio-source-player"><div><FileAudio size={19} /><strong>{m.audio.original}</strong></div><audio src={fileUrl} controls preload="metadata">{m.audio.noAudio}</audio></div>
      {error && <p className="form-error" role="alert">{show(m, error)}</p>}

      <label className="midi-input-select">{m.audio.engine}
        <select value={analyzer} disabled={analyzing} onChange={(event) => setAnalyzer(event.target.value as 'btc' | 'chordino')}>
          <option value="btc">{m.audio.btc}</option>
          <option value="chordino">{m.audio.chordino}</option>
        </select>
      </label>
      {!analysis && <button className="primary-button audio-analyze-button" disabled={analyzing} onClick={() => void analyze()}>
        {analyzing ? <LoaderCircle className="spin" size={18} /> : <AudioLines size={18} />}
        {analyzing ? m.audio.analyzing : m.audio.analyze}
      </button>}
      {analyzing && <p className="analysis-note">{m.audio.analyzingNote}</p>}

      {analysis && (
        <section className="analysis-results">
          <div className="analysis-heading">
            <div><p className="eyebrow">{m.audio.candidates(analysis.engine)}</p><h2>{m.audio.checkFirst}</h2></div>
            <div className="analysis-metrics"><span><strong>{Math.round(analysis.bpm ?? 80)}</strong>BPM</span><span><strong>{analysis.meter}/4</strong>{m.audio.meterCandidate}</span><span><strong>{steps.length}</strong>{m.audio.chordCount(steps.length)}</span></div>
          </div>
          <label className="audio-title-field">{m.audio.practiceName}<input value={title} onChange={(event) => setTitle(event.target.value)} /></label>
          <div className="chord-editor" aria-label={m.audio.editor}>
            {steps.map((step, index) => (
              <div className={`chord-editor-row ${step.notes.length ? '' : 'invalid'}`} key={step.id}>
                <span>{String(index + 1).padStart(2, '0')}</span>
                <input aria-label={m.audio.chord(index + 1)} value={step.label} onChange={(event) => updateChord(index, event.target.value)} />
                <small>{m.audio.beats(step.duration ?? 1)}</small>
                <button className="icon-button" aria-label={m.audio.playChord(index + 1)} title={m.audio.playChordTitle} disabled={!step.notes.length} onClick={() => step.notes.forEach((note) => playNote(note, Math.min(3, Math.max(0.5, (step.duration ?? 1) * 60 / (analysis.bpm ?? 80)))))}><Play size={15} /></button>
              </div>
            ))}
          </div>
          <div className="analysis-actions">
            <button className="text-button" onClick={() => void analyze()} disabled={analyzing}>{m.audio.again}</button>
            <button className="primary-button" onClick={() => void savePractice()}><Save size={17} />{m.common.addToLibrary}</button>
          </div>
        </section>
      )}
    </div>
  )
}
