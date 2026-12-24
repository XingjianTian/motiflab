import { useRef, useState } from 'react'
import { AudioLines, Check, FolderInput, Piano, Sparkles } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { AudioImport } from '../components/AudioImport'
import { chordAudioPattern } from '../lib/chords'
import { GeneratedLeadsheets, LeadsheetGenerate } from '../components/LeadsheetImport'
import { MidiImport } from '../components/MidiImport'
import { errorDetail, show, tx, useMessages, type Text } from '../i18n'
import { songTitle } from '../i18n/display'
import { useLeadsheetBridge } from '../hooks/useLeadsheetBridge'
import { useToast } from '../hooks/useToast'
import { useStudio } from '../context/StudioContext'
import { storageLabel } from '../lib/library'
import { parseMidi, type MidiFile } from '../lib/midi'
import { practicePath } from '../lib/progress'
import type { Song } from '../types'

const audioPattern = /\.(mp3|m4a|flac|wav|ogg|mp4|webm)$/i
const midiPattern = /\.midi?$/i

type Output = 'piano' | 'simple' | 'chords'
type Picked = { file: File; kind: 'audio' } | { file: File; kind: 'midi'; parsed: MidiFile }

/** One import entry: drop any file, MotifLab detects the type and offers what it can make from it. */
export function ImportPage() {
  const m = useMessages()
  const [picked, setPicked] = useState<Picked | null>(null)
  const [output, setOutput] = useState<Output>('piano')
  const [error, setError] = useState<Text>('')
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const { saveSong, libraryStorage } = useStudio()
  const { notify } = useToast()
  const navigate = useNavigate()
  const leadsheet = useLeadsheetBridge()

  /** Save, then say where it went and offer the next step; the page stays here for the next import. */
  const save = async (song: Song) => {
    try {
      const saved = await saveSong(song)
      notify({
        message: tx((m) => m.common.savedToLibrary(songTitle(m, saved))),
        detail: tx((m) => m.common.savedIn(storageLabel(libraryStorage, m))),
        duration: 10000,
        actions: [
          { label: tx((m) => m.common.practiceIt), onClick: () => navigate(practicePath(saved.id)) },
          { label: tx((m) => m.common.viewInLibrary), onClick: () => navigate(`/library?song=${encodeURIComponent(saved.id)}`) },
        ],
      })
      setPicked(null)
      void leadsheet.refresh()
    } catch (cause) {
      notify({ tone: 'error', message: tx((m) => m.common.saveFailed), detail: errorDetail(cause) })
      throw cause
    }
  }

  const readFile = async (file?: File) => {
    if (!file) return
    setError('')
    if (midiPattern.test(file.name)) {
      try {
        const parsed = parseMidi(new Uint8Array(await file.arrayBuffer()))
        setPicked({ file, kind: 'midi', parsed })
      } catch (cause) {
        setPicked(null)
        setError(tx((m) => m.import.midiUnreadable(cause instanceof Error ? cause.message : '')))
      }
      return
    }
    if (audioPattern.test(file.name)) {
      setPicked({ file, kind: 'audio' })
      // keep the chosen output when it works for this file
      setOutput((current) => current === 'chords' && !chordAudioPattern.test(file.name) ? 'piano' : current)
      return
    }
    setPicked(null)
    setError(tx((m) => m.import.unknownType))
  }

  const chordsPossible = picked?.kind === 'audio' && chordAudioPattern.test(picked.file.name)
  const outputs: { id: Output; name: string; summary: string; icon: typeof Piano; ready: boolean; note: string }[] = [
    { id: 'piano', name: m.variants.piano.name, summary: m.variants.piano.summary, icon: Piano, ready: !leadsheet.offline && leadsheet.variantReady('piano'), note: m.import.recommended(m.variants.piano.time) },
    { id: 'simple', name: m.variants.simple.name, summary: m.variants.simple.summary, icon: Sparkles, ready: !leadsheet.offline && leadsheet.variantReady('simple'), note: m.variants.simple.time },
    { id: 'chords', name: m.import.chordsOnly, summary: m.import.chordsSummary, icon: AudioLines, ready: chordsPossible, note: chordsPossible ? m.import.chordsNote : m.import.chordsFormats },
  ]

  return (
    <div className="import-page page-enter">
      <header className="page-title-row">
        <div><h1>{m.import.title}</h1><p className="page-subtitle">{m.import.subtitle}</p></div>
      </header>

      <div
        className={`drop-zone ${dragging ? 'dragging' : ''} ${picked ? 'has-file' : ''}`}
        onDragOver={(event) => { event.preventDefault(); setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => { event.preventDefault(); setDragging(false); void readFile(event.dataTransfer.files[0]) }}
      >
        <input ref={inputRef} type="file" accept=".mid,.midi,audio/midi,.mp3,.m4a,.flac,.wav,.ogg,.mp4,.webm,audio/*" onChange={(event) => { void readFile(event.target.files?.[0]); event.target.value = '' }} hidden />
        {picked ? <>
          <span className="drop-icon success"><Check size={27} /></span>
          <h2>{picked.file.name}</h2>
          <p>{picked.kind === 'midi'
            ? m.import.midiFile(picked.parsed.tracks.filter((track) => track.notes.length).length)
            : m.import.audioFile((picked.file.size / 1048576).toFixed(1))}</p>
          <button className="text-button" onClick={() => inputRef.current?.click()}>{m.import.changeFile}</button>
        </> : <>
          <span className="drop-icon"><FolderInput size={29} /></span>
          <h2>{m.import.dropTitle}</h2>
          <p>{m.import.dropFormats}</p>
          <button className="secondary-button" onClick={() => inputRef.current?.click()}>{m.import.chooseFile}</button>
        </>}
      </div>
      {error && <p className="form-error" role="alert">{show(m, error)}</p>}

      {picked?.kind === 'audio' && (
        <section className="import-step">
          <h2 className="step-title">{m.import.whatDoYouWant}</h2>
          <div className="output-cards" role="radiogroup" aria-label={m.import.outputs}>
            {outputs.map(({ id, name, summary, icon: Icon, ready, note }) => (
              <button key={id} role="radio" aria-checked={output === id} className={`output-card ${output === id ? 'active' : ''} ${ready ? '' : 'unavailable'}`} onClick={() => setOutput(id)}>
                <span className="output-icon"><Icon size={20} /></span>
                <strong>{name}</strong>
                <small>{summary}</small>
                <em>{ready ? note : id === 'chords' ? note : leadsheet.offline ? m.import.serviceOffline : m.import.notInstalled}</em>
              </button>
            ))}
          </div>
          {output === 'chords'
            ? chordsPossible
              ? <AudioImport key={picked.file.name} file={picked.file} onSave={save} />
              : <p className="analysis-note">{m.import.chordsUnsupported}</p>
            : <LeadsheetGenerate key={picked.file.name} file={picked.file} variant={output} ready={outputs.find((item) => item.id === output)!.ready}
                offline={leadsheet.offline} onRetry={() => void leadsheet.refresh()} />}
        </section>
      )}

      {picked?.kind === 'midi' && <MidiImport key={picked.file.name} file={picked.file} parsed={picked.parsed} onSave={save} />}

      <GeneratedLeadsheets bridge={leadsheet.bridge} onSave={save} onChanged={() => void leadsheet.refresh()} />
    </div>
  )
}
