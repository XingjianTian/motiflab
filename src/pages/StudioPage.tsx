import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Download, FilePlus2, Minus, Music2, Pause, Play, Plus, Repeat, Trash2, X } from 'lucide-react'
import { Segmented } from '../components/ui/Segmented'
import { Select } from '../components/ui/Select'
import { useStudio } from '../context/StudioContext'
import { TRACKS, numberedSection } from '../data/stored'
import { errorDetail, tx, useMessages } from '../i18n'
import { arrangementName, keyText, sectionName, shownArrangement, songTitle, storedText, trackName } from '../i18n/display'
import { useToast } from '../hooks/useToast'
import {
  arrangementFromSong, arrangementToMidi, arrangementToMusicXml, chordTones, emptyArrangement, generateEvents, PATTERNS,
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
  const m = useMessages()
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
      saveArrangement(draft).catch((error: unknown) => notify({ tone: 'error', message: tx((m) => m.studio.saveFailed), detail: errorDetail(error) }))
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
    notify({ message: tx((m) => m.studio.deleted(arrangementName(m, snapshot.name))), tone: 'info', duration: 10000, actions: [{ label: tx((m) => m.common.undo), onClick: () => { void saveArrangement(snapshot); setCurrentId(snapshot.id) } }] })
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
    // default names go into the file in the interface language; the stored arrangement keeps its own
    const shown = shownArrangement(m, arrangement)
    if (kind === 'midi') download(`${shown.name}.mid`, arrangementToMidi(shown, song) as BlobPart, 'audio/midi')
    else download(`${shown.name}.musicxml`, arrangementToMusicXml(shown, song), 'application/vnd.recordare.musicxml+xml')
    rememberMilestone('export')
    notify({ message: tx((m) => (kind === 'midi' ? m.studio.exportedMidi : m.studio.exportedXml)), detail: tx((m) => m.studio.exportedHint), tone: 'info' })
  }
  const addTrack = (kind: TrackKind) => update((current) => ({
    ...current,
    tracks: [...current.tracks, {
      id: crypto.randomUUID(), name: `${TRACKS[kind]} ${current.tracks.filter((track) => track.kind === kind).length + 1}`, kind, volume: 0.6, octave: 0,
      cells: Object.fromEntries(current.sections.map((section) => [section.id, PATTERNS[kind][0]])) as Record<string, Pattern>,
    }],
  }))

  return (
    <div className="studio-page page-enter">
      <header className="page-title-row">
        <div><h1>{m.studio.title}</h1><p className="page-subtitle">{m.studio.subtitle}</p></div>
        <div className="studio-head-actions">
          {arrangements.length > 0 && (
            <Select label={m.studio.arrangement} hideLabel value={arrangement?.id ?? ''} onChange={(event) => { player.stop(); setDraft(null); setCurrentId(event.target.value || null) }}>
              <option value="">{m.studio.choose}</option>
              {[...arrangements].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map((item) => <option key={item.id} value={item.id}>{arrangementName(m, item.name)}</option>)}
            </Select>
          )}
          <button className="primary-button" onClick={() => setCreating(true)}><FilePlus2 size={16} />{m.studio.create}</button>
        </div>
      </header>

      {(creating || !arrangement) && <NewArrangement songs={songs} initialSongId={lastSong?.id ?? songs[0]?.id} onCreate={create} onCancel={arrangement ? () => setCreating(false) : undefined} />}

      {arrangement && !creating && (
        <>
          <section className="studio-bar">
            <input className="arrangement-name" value={arrangementName(m, arrangement.name)} aria-label={m.studio.name} onChange={(event) => update((current) => ({ ...current, name: storedText(event.target.value, current.name, (name) => arrangementName(m, name)) }))} />
            <span className="studio-meta">{song ? m.studio.from(songTitle(m, song)) : m.studio.blank} · {keyText(m, arrangement.key)} · {arrangement.meter}/4 · {m.common.bars(arrangement.chords.length)}</span>
            <span className="studio-save">{saveState.pending ? m.common.saving : m.studio.savedTo(storageLabel(libraryStorage, m))}</span>
            <button className="secondary-button" onClick={() => exportFile('midi')}><Download size={15} />MIDI</button>
            <button className="secondary-button" onClick={() => exportFile('xml')}><Download size={15} />MusicXML</button>
            <button className="icon-button" onClick={remove} aria-label={m.studio.delete} title={m.studio.delete}><Trash2 size={15} /></button>
          </section>

          <section className="studio-transport" aria-label={m.studio.playback}>
            <button className={`primary-button ${player.playing ? 'running' : ''}`} onClick={play}>{player.playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}{player.playing ? m.common.stop : m.studio.play}</button>
            <Segmented<string> label={m.studio.loop} size="sm" value={loopSection === null ? 'none' : loopSection} onChange={(value) => setLoopSection(value === 'none' ? null : value)}
              options={[{ value: 'none', label: m.studio.noLoop }, { value: 'all', label: <><Repeat size={13} />{m.studio.loopAll}</> }, ...arrangement.sections.map((section) => ({ value: section.id, label: <><Repeat size={13} />{sectionName(m, section.name)}</> }))]} />
            <label className="tempo-control" title={m.studio.tempoTitle}><span>{m.common.tempo}</span><input type="range" min={40} max={200} value={arrangement.bpm} aria-label={m.common.tempo} onChange={(event) => { const bpm = Number(event.target.value); update((current) => ({ ...current, bpm })); player.retime(bpm) }} /><output>{arrangement.bpm} <small>BPM</small></output></label>
            <span className="studio-position">{player.playing ? m.studio.position(currentBar + 1, sectionName(m, starts.find(({ start, section }) => currentBar >= start && currentBar < start + section.bars)?.section.name ?? '')) : m.studio.stopped}</span>
          </section>

          <section className="studio-chords" aria-label={m.studio.chords}>
            <div className="studio-section-title"><h2>{m.studio.chords}</h2><span className="settings-hint">{m.studio.chordsHint}</span></div>
            <div className="section-blocks">
              {starts.map(({ section, start }) => (
                <div key={section.id} className={`section-block ${loopSection === section.id ? 'looped' : ''}`}>
                  <div className="section-block-head">
                    <input value={sectionName(m, section.name)} aria-label={m.studio.sectionName} onChange={(event) => update((current) => ({ ...current, sections: current.sections.map((item) => (item.id === section.id ? { ...item, name: storedText(event.target.value, item.name, (name) => sectionName(m, name)) } : item)) }))} />
                    <button className="icon-mini" onClick={() => playSection(section.id)} aria-label={m.studio.playSection(sectionName(m, section.name))} title={m.studio.playSectionTitle}><Play size={12} /></button>
                    <button className="icon-mini" disabled={section.bars <= 1} onClick={() => update((current) => { const sections = current.sections.map((item) => (item.id === section.id ? { ...item, bars: item.bars - 1 } : item)); const chords = [...current.chords]; chords.splice(start + section.bars - 1, 1); return { ...current, sections, chords } })} aria-label={m.studio.fewerBars}><Minus size={12} /></button>
                    <button className="icon-mini" disabled={section.bars >= 32} onClick={() => update((current) => { const sections = current.sections.map((item) => (item.id === section.id ? { ...item, bars: item.bars + 1 } : item)); const chords = [...current.chords]; chords.splice(start + section.bars, 0, chords[start + section.bars - 1] ?? 'C'); return { ...current, sections, chords } })} aria-label={m.studio.moreBars}><Plus size={12} /></button>
                    {arrangement.sections.length > 1 && <button className="icon-mini" onClick={() => update((current) => { const chords = [...current.chords]; chords.splice(start, section.bars); return { ...current, sections: current.sections.filter((item) => item.id !== section.id), chords, tracks: current.tracks.map((track) => { const cells = { ...track.cells }; delete cells[section.id]; return { ...track, cells } }) } })} aria-label={m.studio.deleteSection(sectionName(m, section.name))}><X size={12} /></button>}
                  </div>
                  <div className="bar-cells">
                    {Array.from({ length: section.bars }, (_, offset) => {
                      const bar = start + offset
                      const symbol = arrangement.chords[bar] ?? ''
                      const valid = symbol === '' || symbol === '-' || chordTones(symbol) !== null
                      return (
                        <label key={bar} className={`bar-cell ${valid ? '' : 'invalid'} ${player.playing && bar === currentBar ? 'playing' : ''}`}>
                          <small>{bar + 1}</small>
                          <input value={symbol} aria-label={m.studio.barChord(bar + 1)} aria-invalid={!valid} onChange={(event) => update((current) => { const chords = [...current.chords]; chords[bar] = event.target.value.trim(); return { ...current, chords } })} />
                        </label>
                      )
                    })}
                  </div>
                </div>
              ))}
              <button className="secondary-button add-section" onClick={() => update((current) => resizeChords({ ...current, sections: [...current.sections, { id: crypto.randomUUID(), name: numberedSection(current.sections.length + 1), bars: 4 }], tracks: current.tracks.map((track) => ({ ...track, cells: { ...track.cells } })) }))}><Plus size={14} />{m.studio.addSection}</button>
            </div>
          </section>

          <section className="studio-tracks" aria-label={m.studio.tracks}>
            <div className="studio-section-title"><h2>{m.studio.tracksTitle}</h2><span className="settings-hint">{m.studio.tracksHint}</span></div>
            <div className="track-grid" style={{ gridTemplateColumns: `minmax(230px, 280px) repeat(${arrangement.sections.length}, minmax(120px, 1fr))` }}>
              <div className="track-grid-head">{m.studio.tracks}</div>
              {arrangement.sections.map((section) => <div key={section.id} className="track-grid-head">{sectionName(m, section.name)}<small>{m.common.bars(section.bars)}</small></div>)}
              {arrangement.tracks.map((track) => (
                <TrackRow key={track.id} track={track} sections={arrangement.sections} hasSong={Boolean(song)}
                  onChange={(change) => updateTrack(track.id, change)}
                  onDelete={() => update((current) => ({ ...current, tracks: current.tracks.filter((item) => item.id !== track.id) }))} />
              ))}
            </div>
            <div className="add-track">
              <span>{m.studio.addTrack}</span>
              {(['harmony', 'bass', 'drums', ...(song ? ['melody'] as const : [])] as TrackKind[]).map((kind) => <button key={kind} className="secondary-button" onClick={() => addTrack(kind)}><Plus size={14} />{m.studio.kinds[kind]}</button>)}
            </div>
          </section>
        </>
      )}
    </div>
  )
}

function TrackRow({ track, sections, hasSong, onChange, onDelete }: { track: ArrangementTrack; sections: Arrangement['sections']; hasSong: boolean; onChange: (change: Partial<ArrangementTrack>) => void; onDelete: () => void }) {
  const m = useMessages()
  const color = TRACK_COLORS[track.kind]
  const name = trackName(m, track.name)
  return (
    <>
      <div className={`track-info ${track.muted ? 'muted' : ''}`} style={{ borderLeftColor: color }}>
        <input value={name} aria-label={m.studio.trackName} onChange={(event) => onChange({ name: storedText(event.target.value, track.name, (value) => trackName(m, value)) })} />
        <small>{m.studio.kinds[track.kind]}{track.kind === 'melody' && !hasSong ? m.studio.noSource : ''}</small>
        <div className="track-controls">
          <button className={`chip-toggle ${track.muted ? 'on' : ''}`} aria-pressed={Boolean(track.muted)} onClick={() => onChange({ muted: !track.muted })} title={m.studio.mute}>M</button>
          <button className={`chip-toggle ${track.solo ? 'on' : ''}`} aria-pressed={Boolean(track.solo)} onClick={() => onChange({ solo: !track.solo })} title={m.studio.solo}>S</button>
          <input type="range" min={0} max={100} value={Math.round(track.volume * 100)} aria-label={m.studio.volumeOf(name)} onChange={(event) => onChange({ volume: Number(event.target.value) / 100 })} />
          {track.kind !== 'drums' && <span className="octave"><button className="icon-mini" onClick={() => onChange({ octave: Math.max(-2, track.octave - 1) })} aria-label={m.studio.octaveDown}><Minus size={11} /></button>{track.octave > 0 ? `+${track.octave}` : track.octave}<button className="icon-mini" onClick={() => onChange({ octave: Math.min(2, track.octave + 1) })} aria-label={m.studio.octaveUp}><Plus size={11} /></button></span>}
          <button className="icon-mini" onClick={onDelete} aria-label={m.studio.deleteTrack(name)}><Trash2 size={12} /></button>
        </div>
      </div>
      {sections.map((section) => {
        const pattern = track.cells[section.id] ?? 'off'
        const on = pattern !== 'off'
        return (
          <label key={section.id} className={`texture-cell ${on ? 'on' : 'off'}`} style={on ? { background: color, borderColor: color } : undefined}>
            <span className="visually-hidden">{m.studio.cell(name, sectionName(m, section.name))}</span>
            <select value={pattern} onChange={(event) => onChange({ cells: { ...track.cells, [section.id]: event.target.value as Pattern } })}>
              <option value="off">{m.studio.patterns.off}</option>
              {PATTERNS[track.kind].map((item) => <option key={item} value={item}>{m.studio.patterns[item]}</option>)}
            </select>
          </label>
        )
      })}
    </>
  )
}

function NewArrangement({ songs, initialSongId, onCreate, onCancel }: { songs: Song[]; initialSongId?: string; onCreate: (arrangement: Arrangement) => void; onCancel?: () => void }) {
  const m = useMessages()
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
      <div className="studio-section-title"><h2>{m.studio.create}</h2>{onCancel && <button className="text-button" onClick={onCancel}>{m.common.cancel}</button>}</div>
      <Segmented label={m.studio.startFrom} value={from} onChange={setFrom} options={[{ value: 'song', label: <><Music2 size={14} />{m.studio.fromSong}</> }, { value: 'empty', label: m.studio.fromBlank }]} />
      {from === 'song' ? (
        <div className="new-arrangement-body">
          <Select label={m.studio.song} value={songId} onChange={(event) => setSongId(event.target.value)}>
            {songs.map((item) => <option key={item.id} value={item.id}>{songTitle(m, item)}</option>)}
          </Select>
          <p className="settings-hint">{m.studio.fromSongHint}</p>
          <button className="primary-button" disabled={!song} onClick={() => song && onCreate(arrangementFromSong(song))}><FilePlus2 size={15} />{m.studio.begin}</button>
        </div>
      ) : (
        <div className="new-arrangement-body">
          <label className="audio-title-field">{m.studio.chordsInput}<input value={chords} onChange={(event) => setChords(event.target.value)} aria-invalid={invalid.length > 0} /></label>
          {invalid.length > 0 && <p className="form-error">{m.studio.unknown(invalid.join(m.common.separator))}</p>}
          <div className="settings-grid">
            <label className="range-field"><span className="select-label">{m.studio.tempo(bpm)}</span><input type="range" min={40} max={200} value={bpm} onChange={(event) => setBpm(Number(event.target.value))} /></label>
            <Select label={m.common.meter} value={meter} onChange={(event) => setMeter(Number(event.target.value))}>{[3, 4, 6].map((value) => <option key={value} value={value}>{value}/4</option>)}</Select>
          </div>
          <button className="primary-button" disabled={!list.length || invalid.length > 0} onClick={() => onCreate(emptyArrangement({ chords: list, bpm, meter }))}><FilePlus2 size={15} />{m.studio.begin}</button>
        </div>
      )}
    </section>
  )
}
