import { useRef, useState } from 'react'
import { ArrowRight, AudioLines, Check, FileMusic, FolderInput, Info, Music2 } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useStudio } from '../context/StudioContext'
import { parseMidi, type MidiFile } from '../lib/midi'
import { noteName, type PracticeStep } from '../types'

const numerals: Record<number, string> = { 0: '1', 2: '2', 4: '3', 5: '4', 7: '5', 9: '6', 11: '7' }

export function ImportPage() {
  const [tab, setTab] = useState<'midi' | 'audio'>('midi')
  const [parsed, setParsed] = useState<MidiFile | null>(null)
  const [fileName, setFileName] = useState('')
  const [title, setTitle] = useState('')
  const [trackIndex, setTrackIndex] = useState(0)
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const { addSong } = useStudio()
  const navigate = useNavigate()

  const readFile = async (file?: File) => {
    if (!file) return
    setError('')
    setParsed(null)
    if (!/\.midi?$/i.test(file.name)) {
      setError('请选择 .mid 或 .midi 文件。')
      return
    }
    try {
      const result = parseMidi(new Uint8Array(await file.arrayBuffer()))
      const firstTrack = result.tracks.find((track) => track.notes.length > 0)?.index ?? 0
      setParsed(result)
      setTrackIndex(firstTrack)
      setFileName(file.name)
      setTitle(file.name.replace(/\.midi?$/i, ''))
    } catch (cause) {
      setError(`无法读取这份 MIDI。${cause instanceof Error ? cause.message : ''}`)
    }
  }

  const createPractice = () => {
    if (!parsed) return
    const track = parsed.tracks[trackIndex]
    if (!track?.notes.length) {
      setError('这条轨道没有可练习的音符。')
      return
    }
    const groups = new Map<number, typeof track.notes>()
    track.notes.forEach((note) => groups.set(note.startTick, [...(groups.get(note.startTick) ?? []), note]))
    const steps: PracticeStep[] = Array.from(groups.entries()).sort(([a], [b]) => a - b).map(([, notes], index) => ({
      id: `import-${index}`,
      notes: notes.map((note) => note.pitch),
      label: notes.map((note) => noteName(note.pitch)).join(' + '),
      numeral: notes.map((note) => numerals[note.pitch % 12] ?? noteName(note.pitch % 12)).join(' · '),
      duration: Math.max(...notes.map((note) => note.durationTicks)) / parsed.ticksPerBeat,
    }))
    const initialTempo = parsed.tempoMap[0]?.microsecondsPerBeat ?? 500000
    addSong({
      id: crypto.randomUUID(), title: title.trim() || fileName, artist: '我的 MIDI 导入',
      key: '原曲调性', bpm: Math.round(60000000 / initialTempo), level: '自选曲',
      source: 'midi', steps,
    })
    navigate('/practice')
  }

  return (
    <div className="import-page page-enter">
      <header className="page-heading"><p className="eyebrow">创建自己的练习</p><h1>把喜欢的音乐，带到指尖。</h1><p>MIDI 直接在浏览器中解析，文件不会上传。</p></header>
      <div className="import-layout">
        <section className="import-main">
          <div className="import-tabs"><button className={tab === 'midi' ? 'active' : ''} onClick={() => setTab('midi')}><FileMusic size={18} />MIDI 文件</button><button className={tab === 'audio' ? 'active' : ''} onClick={() => setTab('audio')}><AudioLines size={18} />音频 AI 分析</button></div>
          {tab === 'midi' ? (
            <>
              <div
                className={`drop-zone ${dragging ? 'dragging' : ''} ${parsed ? 'has-file' : ''}`}
                onDragOver={(event) => { event.preventDefault(); setDragging(true) }}
                onDragLeave={() => setDragging(false)}
                onDrop={(event) => { event.preventDefault(); setDragging(false); void readFile(event.dataTransfer.files[0]) }}
              >
                <input ref={inputRef} type="file" accept=".mid,.midi,audio/midi" onChange={(event) => void readFile(event.target.files?.[0])} hidden />
                {parsed ? <><span className="drop-icon success"><Check size={27} /></span><h2>{fileName}</h2><p>{parsed.tracks.filter((track) => track.notes.length).length} 条含音符轨道 · {parsed.ticksPerBeat} ticks / beat</p><button className="text-button" onClick={() => inputRef.current?.click()}>换一份文件</button></> : <><span className="drop-icon"><FolderInput size={29} /></span><h2>把 MIDI 放在这里</h2><p>支持标准格式 0 与格式 1</p><button className="secondary-button" onClick={() => inputRef.current?.click()}>选择本机文件</button></>}
              </div>
              {error && <p className="form-error" role="alert">{error}</p>}
              {parsed && (
                <div className="import-settings">
                  <label>练习名称<input value={title} onChange={(event) => setTitle(event.target.value)} /></label>
                  <label>选择音轨<select value={trackIndex} onChange={(event) => setTrackIndex(Number(event.target.value))}>{parsed.tracks.map((track) => <option key={track.index} value={track.index} disabled={!track.notes.length}>{track.name || `轨道 ${track.index + 1}`} · {track.notes.length} 个音符</option>)}</select></label>
                  <div className="import-summary"><Info size={17} /><p>同一时刻起奏的音会组成一组。练习时可切换单音简化或完整和弦，C16 会自动处理超出十六垫的八度。</p></div>
                  <button className="primary-button create-practice" onClick={createPractice}>生成练习<ArrowRight size={17} /></button>
                </div>
              )}
            </>
          ) : (
            <div className="audio-integration">
              <span className="audio-illustration"><AudioLines size={42} /></span>
              <p className="eyebrow">ChordFlask · 本地分析</p>
              <h2>从音频提取和弦，再生成练习。</h2>
              <p>ChordFlask 读取本机授权目录中的 MP3、MP4 或 WebM，通过本地任务队列生成结果。MotifLab 需要配套的本地桥接服务来传递文件与读取分析版本。</p>
              <ol><li><span>01</span>把音频放入 ChordFlask 已授权的目录</li><li><span>02</span>启动本地服务并完成和弦分析</li><li><span>03</span>由桥接服务把校对结果送回曲库</li></ol>
              <div className="integration-status"><span className="status-dot" /><div><strong>桥接接口已预留</strong><small>当前版本请先导入 MIDI。音频分析尚未连接，不会上传或假装识别文件。</small></div></div>
            </div>
          )}
        </section>
        <aside className="import-aside"><Music2 size={24} /><h2>一份文件，多种练法。</h2><ul><li>选出旋律或伴奏轨</li><li>把同时起奏的音组成和弦</li><li>保留原始音高与 MIDI 速度</li><li>在电钢琴和 C16 间随时切换</li></ul><p>自动转换提供练习起点。复杂节奏与和弦仍建议对照原谱调整。</p></aside>
      </div>
    </div>
  )
}
