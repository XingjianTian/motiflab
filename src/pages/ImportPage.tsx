import { useRef, useState } from 'react'
import { AudioLines, Check, FolderInput, Piano, Sparkles } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { AudioImport } from '../components/AudioImport'
import { chordAudioPattern } from '../lib/chords'
import { GeneratedLeadsheets, LeadsheetGenerate } from '../components/LeadsheetImport'
import { MidiImport } from '../components/MidiImport'
import { useLeadsheetBridge, variantInfo } from '../hooks/useLeadsheetBridge'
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
  const [picked, setPicked] = useState<Picked | null>(null)
  const [output, setOutput] = useState<Output>('piano')
  const [error, setError] = useState('')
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
        message: `已存入曲库：${saved.title}`,
        detail: `保存在 ${storageLabel(libraryStorage)}`,
        duration: 10000,
        actions: [
          { label: '去练习', onClick: () => navigate(practicePath(saved.id)) },
          { label: '在曲库中查看', onClick: () => navigate(`/library?song=${encodeURIComponent(saved.id)}`) },
        ],
      })
      setPicked(null)
      void leadsheet.refresh()
    } catch (cause) {
      notify({ tone: 'error', message: '保存失败', detail: cause instanceof Error ? cause.message : undefined })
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
        setError(`无法读取这份 MIDI。${cause instanceof Error ? cause.message : ''}`)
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
    setError('不认识这种文件。请选择歌曲音频（MP3、M4A、FLAC、WAV、OGG、MP4、WebM）或 MIDI（.mid）。')
  }

  const chordsPossible = picked?.kind === 'audio' && chordAudioPattern.test(picked.file.name)
  const outputs: { id: Output; name: string; summary: string; icon: typeof Piano; ready: boolean; note: string }[] = [
    { id: 'piano', name: '钢琴扒谱', summary: variantInfo.piano.summary, icon: Piano, ready: !leadsheet.offline && leadsheet.variantReady('piano'), note: `推荐 · ${variantInfo.piano.time}` },
    { id: 'simple', name: '简易版', summary: variantInfo.simple.summary, icon: Sparkles, ready: !leadsheet.offline && leadsheet.variantReady('simple'), note: variantInfo.simple.time },
    { id: 'chords', name: '只要和弦', summary: '用 ChordFlask 识别和弦、BPM 和拍点，校对后作为和弦练习。', icon: AudioLines, ready: chordsPossible, note: chordsPossible ? '可逐个校对和弦' : '只支持 MP3、MP4、WebM' },
  ]

  return (
    <div className="import-page page-enter">
      <header className="page-title-row">
        <div><h1>导入</h1><p className="page-subtitle">放入一首歌或一份 MIDI，选择想要的练习方式。所有处理都在这台电脑上完成。</p></div>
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
            ? `MIDI · ${picked.parsed.tracks.filter((track) => track.notes.length).length} 条含音符的轨道`
            : `歌曲音频 · ${(picked.file.size / 1048576).toFixed(1)} MB`}</p>
          <button className="text-button" onClick={() => inputRef.current?.click()}>换一份文件</button>
        </> : <>
          <span className="drop-icon"><FolderInput size={29} /></span>
          <h2>把歌曲或 MIDI 放在这里</h2>
          <p>歌曲：MP3、M4A、FLAC、WAV、OGG、MP4、WebM（最大 150 MB）· MIDI：.mid / .midi</p>
          <button className="secondary-button" onClick={() => inputRef.current?.click()}>选择本机文件</button>
        </>}
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}

      {picked?.kind === 'audio' && (
        <section className="import-step">
          <h2 className="step-title">想得到什么？</h2>
          <div className="output-cards" role="radiogroup" aria-label="产出方式">
            {outputs.map(({ id, name, summary, icon: Icon, ready, note }) => (
              <button key={id} role="radio" aria-checked={output === id} className={`output-card ${output === id ? 'active' : ''} ${ready ? '' : 'unavailable'}`} onClick={() => setOutput(id)}>
                <span className="output-icon"><Icon size={20} /></span>
                <strong>{name}</strong>
                <small>{summary}</small>
                <em>{ready ? note : id === 'chords' ? note : leadsheet.offline ? '本地服务未连接' : '生成环境未安装'}</em>
              </button>
            ))}
          </div>
          {output === 'chords'
            ? chordsPossible
              ? <AudioImport key={picked.file.name} file={picked.file} onSave={save} />
              : <p className="analysis-note">和弦分析只支持 MP3、MP4、WebM。可以选钢琴扒谱或简易版，它们也会识别和弦。</p>
            : <LeadsheetGenerate key={picked.file.name} file={picked.file} variant={output} ready={outputs.find((item) => item.id === output)!.ready}
                offline={leadsheet.offline} onRetry={() => void leadsheet.refresh()} />}
        </section>
      )}

      {picked?.kind === 'midi' && <MidiImport key={picked.file.name} file={picked.file} parsed={picked.parsed} onSave={save} />}

      <GeneratedLeadsheets bridge={leadsheet.bridge} onSave={save} onChanged={() => void leadsheet.refresh()} />
    </div>
  )
}
