import { useEffect, useMemo, useRef, useState } from 'react'
import { FileMusic, Headphones, Square } from 'lucide-react'
import { useStudio } from '../context/StudioContext'
import { show, tx, useMessages, type Text } from '../i18n'
import { keyText } from '../i18n/display'
import { keySignatureName, type MidiFile } from '../lib/midi'
import { defaultRoles, midiKeyAndMeter, midiToSong, type TrackRole } from '../lib/midiImport'
import { keyOptions } from '../lib/songMeta'
import { noteName, type Song } from '../types'
import { ScoreRibbon } from './ScoreRibbon'
import { Select } from './ui/Select'

/** MIDI tracks -> hands, key and meter from the file (editable), preview of the first bars, save (I4). */
export function MidiImport({ file, parsed, onSave }: { file: File; parsed: MidiFile; onSave: (song: Song) => Promise<void> }) {
  const m = useMessages()
  const { playNote } = useStudio()
  const detected = midiKeyAndMeter(parsed)
  const [title, setTitle] = useState(file.name.replace(/\.midi?$/i, ''))
  const [roles, setRoles] = useState<Record<number, TrackRole>>(() => defaultRoles(parsed))
  const [key, setKey] = useState(detected.key ?? '')
  const [meter, setMeter] = useState(detected.meter)
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState<Text>('')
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
    if (!built) { setError(tx((m) => m.midiImport.pickTrack)); return }
    setError('')
    await onSave(built).catch(() => undefined)
  }

  return (
    <section className="import-step">
      <h2 className="step-title">{m.midiImport.heading}</h2>
      <div className="track-list" role="table" aria-label={m.midiImport.tracks}>
        {parsed.tracks.map((track) => {
          const pitches = track.notes.map((note) => note.pitch)
          const name = track.name || m.midiImport.track(track.index + 1)
          return (
            <div className={`track-row ${track.notes.length ? '' : 'empty'}`} role="row" key={track.index}>
              <span role="cell"><strong>{name}</strong><small>{track.notes.length ? m.midiImport.trackInfo(track.notes.length, noteName(Math.min(...pitches)), noteName(Math.max(...pitches))) : m.midiImport.noNotes}</small></span>
              <span role="cell">
                <Select label={m.midiImport.use(name)} hideLabel disabled={!track.notes.length} value={roles[track.index] ?? 'off'} onChange={(event) => setRoles((current) => ({ ...current, [track.index]: event.target.value as TrackRole }))}>
                  <option value="off">{m.midiImport.off}</option><option value="right">{m.common.right}</option><option value="left">{m.common.left}</option><option value="split">{m.midiImport.split}</option>
                </Select>
              </span>
            </div>
          )
        })}
      </div>
      <div className="import-settings">
        <label>{m.midiImport.name}<input value={title} onChange={(event) => setTitle(event.target.value)} /></label>
        <Select label={parsed.keySignature ? m.midiImport.keyFound(keyText(m, keySignatureName(parsed.keySignature))) : m.midiImport.keyMissing} value={key} onChange={(event) => setKey(event.target.value)}>
          <option value="">{m.midiImport.keyOriginal}</option>
          {keyOptions.map((option) => <option key={option.label} value={option.label}>{keyText(m, option.label)}</option>)}
        </Select>
        <Select label={detected.timeLabel ? m.midiImport.meterFound(detected.timeLabel) : m.midiImport.meterMissing} value={meter} onChange={(event) => setMeter(Number(event.target.value))}>
          {[2, 3, 4, 5, 6].map((value) => <option key={value} value={value}>{value}/4</option>)}
        </Select>
      </div>
      {song && (
        <div className="midi-preview">
          <div className="midi-preview-head"><strong>{m.midiImport.previewHead}</strong><small>{m.midiImport.previewFacts(song.score?.filter((note) => note.hand === 'right').length ?? 0, song.score?.filter((note) => note.hand === 'left').length ?? 0, song.bpm)}</small>
            <button className="secondary-button" onClick={preview}>{playing ? <><Square size={13} fill="currentColor" />{m.common.stop}</> : <><Headphones size={15} />{m.midiImport.preview}</>}</button>
          </div>
          <ScoreRibbon steps={song.steps.filter((step) => (step.beat ?? 0) < meter * 8).slice(0, 16)} currentIndex={-1} compact keyLabel={song.jianpuKey ?? '1 = C'} keyName={song.key} meter={meter} score={song.score} label={m.midiImport.previewLabel} />
        </div>
      )}
      {error && <p className="form-error" role="alert">{show(m, error)}</p>}
      <button className="primary-button create-practice" onClick={() => void save()} disabled={!song}><FileMusic size={17} />{m.common.addToLibrary}</button>
    </section>
  )
}
