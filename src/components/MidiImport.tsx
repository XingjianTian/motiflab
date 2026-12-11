import { useEffect, useMemo, useRef, useState } from 'react'
import { FileMusic, Headphones, Square } from 'lucide-react'
import { useStudio } from '../context/StudioContext'
import { keySignatureName, type MidiFile } from '../lib/midi'
import { defaultRoles, midiKeyAndMeter, midiToSong, type TrackRole } from '../lib/midiImport'
import { keyOptions } from '../lib/songMeta'
import { noteName, type Song } from '../types'
import { ScoreRibbon } from './ScoreRibbon'
import { Select } from './ui/Select'

/** MIDI tracks -> hands, key and meter from the file (editable), preview of the first bars, save (I4). */
export function MidiImport({ file, parsed, onSave }: { file: File; parsed: MidiFile; onSave: (song: Song) => Promise<void> }) {
  const { playNote } = useStudio()
  const detected = midiKeyAndMeter(parsed)
  const [title, setTitle] = useState(file.name.replace(/\.midi?$/i, ''))
  const [roles, setRoles] = useState<Record<number, TrackRole>>(() => defaultRoles(parsed))
  const [key, setKey] = useState(detected.key ?? '')
  const [meter, setMeter] = useState(detected.meter)
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState('')
  const timers = useRef<number[]>([])
  const stoppers = useRef<Array<() => void>>([])
  useEffect(() => () => { timers.current.forEach((timer) => window.clearTimeout(timer)); stoppers.current.forEach((stop) => stop()) }, [])

  const song = useMemo(() => midiToSong(parsed, roles, { id: 'preview', title, key: key || null, meter }), [parsed, roles, title, key, meter])
  const stopPreview = () => {
    timers.current.forEach((timer) => window.clearTimeout(timer))
    stoppers.current.forEach((stop) => stop())
    timers.current = []
    stoppers.current = []
    setPlaying(false)
  }
  const preview = () => {
    if (playing || !song?.score) { stopPreview(); return }
    const spbMs = 60000 / song.bpm
    const notes = song.score.filter((note) => note.beat < meter * 8)
    const end = Math.max(0, ...notes.map((note) => (note.beat + note.duration) * spbMs))
    notes.forEach((note) => timers.current.push(window.setTimeout(() => stoppers.current.push(playNote(note.midi, Math.max(0.12, note.duration * spbMs / 1000))), note.beat * spbMs)))
    timers.current.push(window.setTimeout(stopPreview, end + 200))
    setPlaying(true)
  }
  const save = async () => {
    const built = midiToSong(parsed, roles, { id: crypto.randomUUID(), title: title.trim() || file.name, key: key || null, meter })
    if (!built) { setError('至少要选一条有音符的轨道。'); return }
    setError('')
    await onSave(built).catch(() => undefined)
  }

  return (
    <section className="import-step">
      <h2 className="step-title">轨道与左右手</h2>
      <div className="track-list" role="table" aria-label="MIDI 轨道">
        {parsed.tracks.map((track) => {
          const pitches = track.notes.map((note) => note.pitch)
          return (
            <div className={`track-row ${track.notes.length ? '' : 'empty'}`} role="row" key={track.index}>
              <span role="cell"><strong>{track.name || `轨道 ${track.index + 1}`}</strong><small>{track.notes.length ? `${track.notes.length} 个音 · ${noteName(Math.min(...pitches))}–${noteName(Math.max(...pitches))}` : '没有音符'}</small></span>
              <span role="cell">
                <Select label={`${track.name || `轨道 ${track.index + 1}`} 的用途`} hideLabel disabled={!track.notes.length} value={roles[track.index] ?? 'off'} onChange={(event) => setRoles((current) => ({ ...current, [track.index]: event.target.value as TrackRole }))}>
                  <option value="off">不用</option><option value="right">右手</option><option value="left">左手</option><option value="split">按 C4 自动分手</option>
                </Select>
              </span>
            </div>
          )
        })}
      </div>
      <div className="import-settings">
        <label>练习名称<input value={title} onChange={(event) => setTitle(event.target.value)} /></label>
        <Select label={`调性（文件里${parsed.keySignature ? `写的是 ${keySignatureName(parsed.keySignature)}` : '没写'}）`} value={key} onChange={(event) => setKey(event.target.value)}>
          <option value="">原曲调性（不标）</option>
          {keyOptions.map((option) => <option key={option.label} value={option.label}>{option.label}</option>)}
        </Select>
        <Select label={`拍号（文件里是 ${detected.timeLabel}）`} value={meter} onChange={(event) => setMeter(Number(event.target.value))}>
          {[2, 3, 4, 5, 6].map((value) => <option key={value} value={value}>{value}/4</option>)}
        </Select>
      </div>
      {song && (
        <div className="midi-preview">
          <div className="midi-preview-head"><strong>前 8 小节预览</strong><small>{song.score?.filter((note) => note.hand === 'right').length} 个右手音 · {song.score?.filter((note) => note.hand === 'left').length} 个左手音 · {song.bpm} BPM</small>
            <button className="secondary-button" onClick={preview}>{playing ? <><Square size={13} fill="currentColor" />停止</> : <><Headphones size={15} />试听</>}</button>
          </div>
          <ScoreRibbon steps={song.steps.filter((step) => (step.beat ?? 0) < meter * 8).slice(0, 16)} currentIndex={-1} compact keyLabel={song.jianpuKey ?? '1 = C'} keyName={song.key} meter={meter} score={song.score} label="MIDI 预览" />
        </div>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="primary-button create-practice" onClick={() => void save()} disabled={!song}><FileMusic size={17} />存入曲库</button>
    </section>
  )
}
