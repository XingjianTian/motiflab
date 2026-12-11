import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Download, FilePlus2, Minus, Music2, Pause, Play, Plus, Repeat, Trash2, X } from 'lucide-react'
import { Segmented } from '../components/ui/Segmented'
import { Select } from '../components/ui/Select'
import { useStudio } from '../context/StudioContext'
import { useToast } from '../hooks/useToast'
import {
  arrangementFromSong, arrangementToMidi, arrangementToMusicXml, chordTones, emptyArrangement, generateEvents, KIND_LABELS, PATTERNS,
  resizeChords, sectionStarts, totalBeats, type Arrangement, type ArrangementTrack, type Pattern, type TrackKind,
} from '../lib/arrange'
import { audioTime, playDrum, playTone } from '../lib/audio'
import { storageLabel } from '../lib/library'
import type { Song } from '../types'

const CURRENT_KEY = 'motiflab-studio-current'
const TRACK_COLORS: Record<TrackKind, string> = { melody: '#b94527', harmony: '#5d6b8a', bass: '#6f7a63', drums: '#8a6d4d' }

function rememberMilestone(id: string) {
  try {
    const list = new Set(JSON.parse(localStorage.getItem('motiflab-studio-milestones') ?? '[]') as string[])
    list.add(id)
    localStorage.setItem('motiflab-studio-milestones', JSON.stringify(Array.from(list)))
  } catch { /* storage blocked */ }
}

function download(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Plays an arrangement on the audio clock with a look-ahead scheduler; loops a beat range; tempo can change live. */
function useArrangementPlayer(arrangement: Arrangement | null, song: Song | null) {
  const [playing, setPlaying] = useState(false)
  const [beat, setBeat] = useState(0)
  const run = useRef<{ zero: number; spb: number; from: number; to: number; loop: boolean; next: number; timer: number; frame: number; stops: (() => void)[] } | null>(null)
  const events = useMemo(() => (arrangement ? generateEvents(arrangement, song) : []), [arrangement, song])
  const eventsRef = useRef(events)
  useEffect(() => { eventsRef.current = events }, [events])

  const stop = useCallback(() => {
    const current = run.current
    if (!current) return
    window.clearInterval(current.timer)
    window.cancelAnimationFrame(current.frame)
    current.stops.forEach((stopTone) => stopTone())
    run.current = null
    setPlaying(false)
  }, [])
  useEffect(() => stop, [stop])

  const start = useCallback((from: number, to: number, loop: boolean, bpm: number) => {
    stop()
    const spb = 60 / bpm
    const current = { zero: audioTime() + 0.1 - from * spb, spb, from, to, loop, next: 0, timer: 0, frame: 0, stops: [] as (() => void)[] }
    current.next = eventsRef.current.findIndex((event) => event.beat >= from - 1e-6)
    if (current.next < 0) current.next = eventsRef.current.length
    run.current = current
    setPlaying(true)
    current.timer = window.setInterval(() => {
      const list = eventsRef.current
      const horizon = audioTime() + 0.25
      for (;;) {
        const event = list[current.next]
        const endOfRange = !event || event.beat >= current.to - 1e-6
        if (endOfRange) {
          const endTime = current.zero + current.to * current.spb
          if (endTime >= horizon) break
          if (!current.loop) {
            if (audioTime() > endTime + 0.3) { stop(); setBeat(current.from) }
            break
          }
          // wrap: the loop starts again right where it ended
          current.zero = endTime - current.from * current.spb
          current.next = list.findIndex((item) => item.beat >= current.from - 1e-6)
          if (current.next < 0) break
          continue
        }
        const when = current.zero + event.beat * current.spb
        if (when >= horizon) break
        current.next += 1
        if (event.drum) playDrum(event.drum, event.velocity, when)
        else current.stops.push(playTone(event.midi, Math.min(1, event.velocity), Math.max(0.1, event.duration * current.spb * 0.95), when))
      }
      if (current.stops.length > 400) current.stops.splice(0, 200)
    }, 30)
    const animate = () => {
      if (run.current !== current) return
      setBeat(Math.max(current.from, (audioTime() - current.zero) / current.spb))
      current.frame = window.requestAnimationFrame(animate)
    }
    current.frame = window.requestAnimationFrame(animate)
  }, [stop])

  const retime = useCallback((bpm: number) => {
    const current = run.current
    if (!current) return
    const now = audioTime()
    const position = (now - current.zero) / current.spb
    current.spb = 60 / bpm
    current.zero = now - position * current.spb
  }, [])

  return { playing, beat, start, stop, retime }
}

export function StudioPage() {
  const { arrangements, saveArrangement, deleteArrangement, songs, findSong, lastSong, libraryStorage, saveState } = useStudio()
  const { notify } = useToast()
  const [currentId, setCurrentId] = useState<string | null>(() => { try { return localStorage.getItem(CURRENT_KEY) } catch { return null } })
  const [draft, setDraft] = useState<Arrangement | null>(null)
  const [creating, setCreating] = useState(false)
  const [loopSection, setLoopSection] = useState<string | 'all' | null>(null)
  const stored = arrangements.find((item) => item.id === currentId) ?? null
  const arrangement = draft && draft.id === currentId ? draft : stored
  const song = arrangement?.songId ? findSong(arrangement.songId) ?? null : null
  const player = useArrangementPlayer(arrangement, song)

  useEffect(() => { try { if (currentId) localStorage.setItem(CURRENT_KEY, currentId) } catch { /* storage blocked */ } }, [currentId])

  // autosave edits after a short pause
  useEffect(() => {
    if (!draft) return
    const timer = window.setTimeout(() => {
      saveArrangement(draft).catch((error: unknown) => notify({ tone: 'error', message: '保存编配失败', detail: error instanceof Error ? error.message : undefined }))
      const harmony = new Set(draft.tracks.filter((track) => track.kind === 'harmony').flatMap((track) => Object.values(track.cells)).filter((pattern) => pattern !== 'off'))
      if (harmony.size >= 2) rememberMilestone('texture')
      if (draft.tracks.some((track) => new Set(Object.values(track.cells)).size >= 2)) rememberMilestone('sections')
    }, 700)
    return () => window.clearTimeout(timer)
  }, [draft, saveArrangement, notify])

  const update = (change: (current: Arrangement) => Arrangement) => {
    if (!arrangement) return
    setDraft({ ...change(arrangement), updatedAt: new Date().toISOString() })
  }
  const updateTrack = (trackId: string, change: Partial<ArrangementTrack>) => update((current) => ({ ...current, tracks: current.tracks.map((track) => (track.id === trackId ? { ...track, ...change } : track)) }))

  const create = (next: Arrangement) => {
    player.stop()
    setDraft(next)
    setCurrentId(next.id)
    setCreating(false)
    void saveArrangement(next)
  }
  const remove = () => {
    if (!arrangement) return
    player.stop()
    const snapshot = arrangement
    deleteArrangement(arrangement.id)
    setCurrentId(null)
    setDraft(null)
    notify({ message: `已删除编配「${snapshot.name}」`, tone: 'info', duration: 10000, actions: [{ label: '撤销', onClick: () => { void saveArrangement(snapshot); setCurrentId(snapshot.id) } }] })
  }

  const starts = arrangement ? sectionStarts(arrangement.sections) : []
  const currentBar = arrangement ? Math.floor(player.beat / arrangement.meter) : 0
  const play = () => {
    if (!arrangement) return
    if (player.playing) { player.stop(); return }
    const looped = starts.find(({ section }) => section.id === loopSection)
    const from = looped ? looped.start * arrangement.meter : 0
    const to = looped ? (looped.start + looped.section.bars) * arrangement.meter : totalBeats(arrangement)
    player.start(from, to, loopSection !== null, arrangement.bpm)
  }
  const playSection = (sectionId: string) => {
    if (!arrangement) return
    const entry = starts.find(({ section }) => section.id === sectionId)!
    player.start(entry.start * arrangement.meter, (entry.start + entry.section.bars) * arrangement.meter, loopSection === sectionId, arrangement.bpm)
  }
  const exportFile = (kind: 'midi' | 'xml') => {
    if (!arrangement) return
    if (kind === 'midi') download(`${arrangement.name}.mid`, arrangementToMidi(arrangement, song) as BlobPart, 'audio/midi')
    else download(`${arrangement.name}.musicxml`, arrangementToMusicXml(arrangement, song), 'application/vnd.recordare.musicxml+xml')
    rememberMilestone('export')
    notify({ message: kind === 'midi' ? '已导出 MIDI' : '已导出 MusicXML', detail: '在浏览器的下载文件夹里', tone: 'info' })
  }
  const addTrack = (kind: TrackKind) => update((current) => ({
    ...current,
    tracks: [...current.tracks, {
      id: crypto.randomUUID(), name: `${KIND_LABELS[kind]} ${current.tracks.filter((track) => track.kind === kind).length + 1}`, kind, volume: 0.6, octave: 0,
      cells: Object.fromEntries(current.sections.map((section) => [section.id, PATTERNS[kind][0].id])) as Record<string, Pattern>,
    }],
  }))

  return (
    <div className="studio-page page-enter">
      <header className="page-title-row">
        <div><h1>创作</h1><p className="page-subtitle">从一首歌的和弦（或空白）开始，给每个段落配伴奏织体，播放、循环，导出 MIDI 或 MusicXML。编配保存在曲库文件里。</p></div>
        <div className="studio-head-actions">
          {arrangements.length > 0 && (
            <Select label="编配" hideLabel value={arrangement?.id ?? ''} onChange={(event) => { player.stop(); setDraft(null); setCurrentId(event.target.value || null) }}>
              <option value="">选择编配…</option>
              {[...arrangements].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </Select>
          )}
          <button className="primary-button" onClick={() => setCreating(true)}><FilePlus2 size={16} />新建编配</button>
        </div>
      </header>

      {(creating || !arrangement) && <NewArrangement songs={songs} initialSongId={lastSong?.id ?? songs[0]?.id} onCreate={create} onCancel={arrangement ? () => setCreating(false) : undefined} />}

      {arrangement && !creating && (
        <>
          <section className="studio-bar">
            <input className="arrangement-name" value={arrangement.name} aria-label="编配名称" onChange={(event) => update((current) => ({ ...current, name: event.target.value }))} />
            <span className="studio-meta">{song ? <>来自「{song.title}」</> : '空白编配'} · {arrangement.key} · {arrangement.meter}/4 · {arrangement.chords.length} 小节</span>
            <span className="studio-save">{saveState.pending ? '保存中…' : `已保存到 ${storageLabel(libraryStorage)}`}</span>
            <button className="secondary-button" onClick={() => exportFile('midi')}><Download size={15} />MIDI</button>
            <button className="secondary-button" onClick={() => exportFile('xml')}><Download size={15} />MusicXML</button>
            <button className="icon-button" onClick={remove} aria-label="删除这个编配" title="删除这个编配"><Trash2 size={15} /></button>
          </section>

          <section className="studio-transport" aria-label="播放">
            <button className={`primary-button ${player.playing ? 'running' : ''}`} onClick={play}>{player.playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}{player.playing ? '停止' : '播放'}</button>
            <Segmented<string> label="循环" size="sm" value={loopSection === null ? 'none' : loopSection} onChange={(value) => setLoopSection(value === 'none' ? null : value)}
              options={[{ value: 'none', label: '不循环' }, { value: 'all', label: <><Repeat size={13} />全曲</> }, ...arrangement.sections.map((section) => ({ value: section.id, label: <><Repeat size={13} />{section.name}</> }))]} />
            <label className="tempo-control" title="速度：播放中也可以调"><span>速度</span><input type="range" min={40} max={200} value={arrangement.bpm} aria-label="速度" onChange={(event) => { const bpm = Number(event.target.value); update((current) => ({ ...current, bpm })); player.retime(bpm) }} /><output>{arrangement.bpm} <small>BPM</small></output></label>
            <span className="studio-position">{player.playing ? `第 ${currentBar + 1} 小节 · ${starts.find(({ start, section }) => currentBar >= start && currentBar < start + section.bars)?.section.name ?? ''}` : '停止'}</span>
          </section>

          <section className="studio-chords" aria-label="和弦进行">
            <div className="studio-section-title"><h2>和弦进行</h2><span className="settings-hint">每格一小节；空着表示沿用前一个和弦，「-」表示这一小节不弹。</span></div>
            <div className="section-blocks">
              {starts.map(({ section, start }) => (
                <div key={section.id} className={`section-block ${loopSection === section.id ? 'looped' : ''}`}>
                  <div className="section-block-head">
                    <input value={section.name} aria-label="段落名称" onChange={(event) => update((current) => ({ ...current, sections: current.sections.map((item) => (item.id === section.id ? { ...item, name: event.target.value } : item)) }))} />
                    <button className="icon-mini" onClick={() => playSection(section.id)} aria-label={`播放${section.name}`} title="播放这一段"><Play size={12} /></button>
                    <button className="icon-mini" disabled={section.bars <= 1} onClick={() => update((current) => { const sections = current.sections.map((item) => (item.id === section.id ? { ...item, bars: item.bars - 1 } : item)); const chords = [...current.chords]; chords.splice(start + section.bars - 1, 1); return { ...current, sections, chords } })} aria-label="少一小节"><Minus size={12} /></button>
                    <button className="icon-mini" disabled={section.bars >= 32} onClick={() => update((current) => { const sections = current.sections.map((item) => (item.id === section.id ? { ...item, bars: item.bars + 1 } : item)); const chords = [...current.chords]; chords.splice(start + section.bars, 0, chords[start + section.bars - 1] ?? 'C'); return { ...current, sections, chords } })} aria-label="多一小节"><Plus size={12} /></button>
                    {arrangement.sections.length > 1 && <button className="icon-mini" onClick={() => update((current) => { const chords = [...current.chords]; chords.splice(start, section.bars); return { ...current, sections: current.sections.filter((item) => item.id !== section.id), chords, tracks: current.tracks.map((track) => { const cells = { ...track.cells }; delete cells[section.id]; return { ...track, cells } }) } })} aria-label={`删除段落${section.name}`}><X size={12} /></button>}
                  </div>
                  <div className="bar-cells">
                    {Array.from({ length: section.bars }, (_, offset) => {
                      const bar = start + offset
                      const symbol = arrangement.chords[bar] ?? ''
                      const valid = symbol === '' || symbol === '-' || chordTones(symbol) !== null
                      return (
                        <label key={bar} className={`bar-cell ${valid ? '' : 'invalid'} ${player.playing && bar === currentBar ? 'playing' : ''}`}>
                          <small>{bar + 1}</small>
                          <input value={symbol} aria-label={`第 ${bar + 1} 小节和弦`} aria-invalid={!valid} onChange={(event) => update((current) => { const chords = [...current.chords]; chords[bar] = event.target.value.trim(); return { ...current, chords } })} />
                        </label>
                      )
                    })}
                  </div>
                </div>
              ))}
              <button className="secondary-button add-section" onClick={() => update((current) => resizeChords({ ...current, sections: [...current.sections, { id: crypto.randomUUID(), name: `段落 ${current.sections.length + 1}`, bars: 4 }], tracks: current.tracks.map((track) => ({ ...track, cells: { ...track.cells } })) }))}><Plus size={14} />加一个段落</button>
            </div>
          </section>

          <section className="studio-tracks" aria-label="轨道">
            <div className="studio-section-title"><h2>轨道与织体</h2><span className="settings-hint">每个格子选这一段用什么织体；织体按上面的和弦自动生成。</span></div>
            <div className="track-grid" style={{ gridTemplateColumns: `minmax(230px, 280px) repeat(${arrangement.sections.length}, minmax(120px, 1fr))` }}>
              <div className="track-grid-head">轨道</div>
              {arrangement.sections.map((section) => <div key={section.id} className="track-grid-head">{section.name}<small>{section.bars} 小节</small></div>)}
              {arrangement.tracks.map((track) => (
                <TrackRow key={track.id} track={track} sections={arrangement.sections} hasSong={Boolean(song)}
                  onChange={(change) => updateTrack(track.id, change)}
                  onDelete={() => update((current) => ({ ...current, tracks: current.tracks.filter((item) => item.id !== track.id) }))} />
              ))}
            </div>
            <div className="add-track">
              <span>添加轨道：</span>
              {(['harmony', 'bass', 'drums', ...(song ? ['melody'] as const : [])] as TrackKind[]).map((kind) => <button key={kind} className="secondary-button" onClick={() => addTrack(kind)}><Plus size={14} />{KIND_LABELS[kind]}</button>)}
            </div>
          </section>
        </>
      )}
    </div>
  )
}

function TrackRow({ track, sections, hasSong, onChange, onDelete }: { track: ArrangementTrack; sections: Arrangement['sections']; hasSong: boolean; onChange: (change: Partial<ArrangementTrack>) => void; onDelete: () => void }) {
  const color = TRACK_COLORS[track.kind]
  return (
    <>
      <div className={`track-info ${track.muted ? 'muted' : ''}`} style={{ borderLeftColor: color }}>
        <input value={track.name} aria-label="轨道名称" onChange={(event) => onChange({ name: event.target.value })} />
        <small>{KIND_LABELS[track.kind]}{track.kind === 'melody' && !hasSong ? '（没有来源曲目）' : ''}</small>
        <div className="track-controls">
          <button className={`chip-toggle ${track.muted ? 'on' : ''}`} aria-pressed={Boolean(track.muted)} onClick={() => onChange({ muted: !track.muted })} title="静音">M</button>
          <button className={`chip-toggle ${track.solo ? 'on' : ''}`} aria-pressed={Boolean(track.solo)} onClick={() => onChange({ solo: !track.solo })} title="独奏">S</button>
          <input type="range" min={0} max={100} value={Math.round(track.volume * 100)} aria-label={`${track.name} 音量`} onChange={(event) => onChange({ volume: Number(event.target.value) / 100 })} />
          {track.kind !== 'drums' && <span className="octave"><button className="icon-mini" onClick={() => onChange({ octave: Math.max(-2, track.octave - 1) })} aria-label="降八度"><Minus size={11} /></button>{track.octave > 0 ? `+${track.octave}` : track.octave}<button className="icon-mini" onClick={() => onChange({ octave: Math.min(2, track.octave + 1) })} aria-label="升八度"><Plus size={11} /></button></span>}
          <button className="icon-mini" onClick={onDelete} aria-label={`删除轨道 ${track.name}`}><Trash2 size={12} /></button>
        </div>
      </div>
      {sections.map((section) => {
        const pattern = track.cells[section.id] ?? 'off'
        const on = pattern !== 'off'
        return (
          <label key={section.id} className={`texture-cell ${on ? 'on' : 'off'}`} style={on ? { background: color, borderColor: color } : undefined}>
            <span className="visually-hidden">{track.name}在{section.name}</span>
            <select value={pattern} onChange={(event) => onChange({ cells: { ...track.cells, [section.id]: event.target.value as Pattern } })}>
              <option value="off">休止</option>
              {PATTERNS[track.kind].map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
        )
      })}
    </>
  )
}

function NewArrangement({ songs, initialSongId, onCreate, onCancel }: { songs: Song[]; initialSongId?: string; onCreate: (arrangement: Arrangement) => void; onCancel?: () => void }) {
  const [from, setFrom] = useState<'song' | 'empty'>('song')
  const [songId, setSongId] = useState(initialSongId ?? '')
  const [chords, setChords] = useState('C G Am F C G F C')
  const [bpm, setBpm] = useState(90)
  const [meter, setMeter] = useState(4)
  const song = songs.find((item) => item.id === songId)
  const list = chords.split(/[\s,，|]+/).filter(Boolean)
  const invalid = list.filter((symbol) => symbol !== '-' && chordTones(symbol) === null)
  return (
    <section className="new-arrangement">
      <div className="studio-section-title"><h2>新建编配</h2>{onCancel && <button className="text-button" onClick={onCancel}>取消</button>}</div>
      <Segmented label="从哪里开始" value={from} onChange={setFrom} options={[{ value: 'song', label: <><Music2 size={14} />从曲库的一首歌</> }, { value: 'empty', label: '空白开始' }]} />
      {from === 'song' ? (
        <div className="new-arrangement-body">
          <Select label="曲目" value={songId} onChange={(event) => setSongId(event.target.value)}>
            {songs.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
          </Select>
          <p className="settings-hint">会读出每小节的和弦，按 8 小节分段，并配好旋律、钢琴伴奏、低音和鼓组四条轨道，之后都能改。</p>
          <button className="primary-button" disabled={!song} onClick={() => song && onCreate(arrangementFromSong(song))}><FilePlus2 size={15} />开始编配</button>
        </div>
      ) : (
        <div className="new-arrangement-body">
          <label className="audio-title-field">和弦（每小节一个，用空格分开）<input value={chords} onChange={(event) => setChords(event.target.value)} aria-invalid={invalid.length > 0} /></label>
          {invalid.length > 0 && <p className="form-error">认不出：{invalid.join('、')}</p>}
          <div className="settings-grid">
            <label className="range-field"><span className="select-label">速度 {bpm} BPM</span><input type="range" min={40} max={200} value={bpm} onChange={(event) => setBpm(Number(event.target.value))} /></label>
            <Select label="拍号" value={meter} onChange={(event) => setMeter(Number(event.target.value))}>{[3, 4, 6].map((value) => <option key={value} value={value}>{value}/4</option>)}</Select>
          </div>
          <button className="primary-button" disabled={!list.length || invalid.length > 0} onClick={() => onCreate(emptyArrangement({ chords: list, bpm, meter }))}><FilePlus2 size={15} />开始编配</button>
        </div>
      )}
    </section>
  )
}
