import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Eraser, Headphones, Play, RotateCcw, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { PianoKeys } from '../components/ui/PianoKeys'
import { Segmented } from '../components/ui/Segmented'
import { Select } from '../components/ui/Select'
import { useStudio } from '../context/StudioContext'
import { EAR_TITLES } from '../data/stored'
import { errorDetail, tx, useMessages, type Messages } from '../i18n'
import { keyText, songTitle } from '../i18n/display'
import { useToast } from '../hooks/useToast'
import { describeHeld, pitchName, type DetectedChord } from '../lib/chordDetect'
import { practicePath } from '../lib/progress'
import { formatAccuracy, songStats } from '../lib/sessions'
import {
  CHORD_QUALITIES, chordQuestion, CIRCLE, degreeOf, describeNotes, diatonicChords,
  intervalQuestion, jianpuInKey, keyName, progressionChords, progressionSong, PROGRESSIONS, SCALES, scaleNotes, songChords, songKey, spellPc,
  type EarQuestion, type MusicKey, type ScaleKind,
} from '../lib/theory'
import { chordToNotes } from '../lib/chords'

type Tab = 'detect' | 'key' | 'circle' | 'intervals' | 'scales' | 'progressions' | 'ear' | 'song'
const TABS: Tab[] = ['detect', 'key', 'circle', 'intervals', 'scales', 'progressions', 'ear', 'song']

const keyLabel = (m: Messages, key: MusicKey) => keyText(m, keyName(key))
/** "First inversion", or the bass note when it is outside the chord */
const inversionText = (m: Messages, chord: DetectedChord) => (chord.inversion === null ? m.chords.bass(pitchName(chord.bass)) : m.chords.inversions[chord.inversion])
/** Name of an interval; beyond an octave it is a compound one */
const intervalText = (m: Messages, semitones: number) => (semitones <= 12 ? m.chords.intervals[semitones] : m.chords.compound(m.chords.intervals[semitones % 12]))

/** Play notes one by one, then together. */
function usePlayer() {
  const { playNote } = useStudio()
  const timers = useRef<number[]>([])
  useEffect(() => () => timers.current.forEach((timer) => window.clearTimeout(timer)), [])
  const at = (ms: number, run: () => void) => timers.current.push(window.setTimeout(run, ms))
  return {
    chord: (notes: number[], duration = 1.4) => notes.forEach((note) => playNote(note, duration)),
    arpeggio: (notes: number[], gap = 300, thenChord = true) => {
      notes.forEach((note, index) => at(index * gap, () => playNote(note, 0.9)))
      if (thenChord) at(notes.length * gap + 200, () => notes.forEach((note) => playNote(note, 1.6)))
    },
    sequence: (chords: number[][], gap = 1100) => chords.forEach((notes, index) => at(index * gap, () => notes.forEach((note) => playNote(note, gap / 1000)))),
    stop: () => { timers.current.forEach((timer) => window.clearTimeout(timer)); timers.current = [] },
  }
}

export function TheoryPage() {
  const m = useMessages()
  const [tab, setTab] = useState<Tab>('detect')
  const [key, setKey] = useState<MusicKey>({ tonic: 0, mode: 'major' })
  return (
    <div className="theory-page page-enter">
      <header className="page-title-row">
        <div><h1>{m.theory.title}</h1><p className="page-subtitle">{m.theory.subtitle}</p></div>
        <div className="key-picker">
          <Select label={m.theory.key} value={key.tonic} onChange={(event) => setKey({ ...key, tonic: Number(event.target.value) })}>
            {Array.from({ length: 12 }, (_, pc) => <option key={pc} value={pc}>{spellPc(pc, { tonic: pc, mode: key.mode })}</option>)}
          </Select>
          <Segmented label={m.theory.majorOrMinor} size="sm" value={key.mode} onChange={(mode) => setKey({ ...key, mode })} options={[{ value: 'major', label: m.theory.major }, { value: 'minor', label: m.theory.minor }]} />
        </div>
      </header>
      <div className="theory-tabs"><Segmented label={m.theory.topics} value={tab} onChange={setTab} options={TABS.map((value) => ({ value, label: m.theory.tabs[value] }))} /></div>
      <section className="theory-panel">
        {tab === 'detect' && <DetectPanel musicKey={key} />}
        {tab === 'key' && <KeyPanel musicKey={key} />}
        {tab === 'circle' && <CirclePanel musicKey={key} onKey={setKey} />}
        {tab === 'intervals' && <IntervalPanel />}
        {tab === 'scales' && <ScalePanel musicKey={key} />}
        {tab === 'progressions' && <ProgressionPanel musicKey={key} />}
        {tab === 'ear' && <EarPanel />}
        {tab === 'song' && <SongChordsPanel onKey={setKey} />}
      </section>
    </div>
  )
}

/** T2: what is being held, from MIDI, the computer keyboard or clicked keys. */
function DetectPanel({ musicKey }: { musicKey: MusicKey }) {
  const m = useMessages()
  const { activeNotes, playNote } = useStudio()
  const [latched, setLatched] = useState<number[]>([])
  const held = Array.from(new Set([...activeNotes, ...latched])).sort((a, b) => a - b)
  const detection = describeHeld(held)
  const degree = detection.kind === 'chord' ? degreeOf(detection.chord.root, detection.chord.name, musicKey) : null
  const role = degree && degree.function !== 'other' ? (degree.function === 'outside' ? m.theory.outsideFunction : m.theory.functions[degree.function]) : null
  const toggle = (note: number) => {
    playNote(note, 0.6)
    setLatched((current) => (current.includes(note) ? current.filter((item) => item !== note) : [...current, note]))
  }
  return (
    <div className="theory-detect">
      <div className="detect-readout" aria-live="polite">
        {detection.kind === 'chord' ? <>
          <strong className="detect-name">{detection.chord.name}</strong>
          <span>{m.chords.quality[detection.chord.quality]} · {inversionText(m, detection.chord)}</span>
          <span className={`degree-badge ${degree?.diatonic ? '' : 'outside'}`}>{degree && m.theory.degreeIn(keyLabel(m, musicKey), degree.roman, role, degree.diatonic)}</span>
        </> : detection.kind === 'interval' ? <><strong className="detect-name">{intervalText(m, detection.semitones)}</strong><span>{describeNotes(detection.notes, musicKey)}</span></>
          : detection.kind === 'note' ? <><strong className="detect-name">{describeNotes(detection.notes, musicKey)}</strong><span>{detection.notes.length > 1 ? m.theory.unknownChord : m.theory.jianpuOf(jianpuInKey(detection.notes[0], musicKey), keyLabel(m, musicKey))}</span></>
            : <><strong className="detect-name muted">{m.theory.playAChord}</strong><span>{m.theory.playAChordHint}</span></>}
      </div>
      <PianoKeys low={48} high={84} active={held} onNote={toggle} keyWidth={30} height={130} labels="c" />
      <div className="theory-actions">
        <button className="secondary-button" disabled={!held.length} onClick={() => held.forEach((note) => playNote(note, 1.4))}><Play size={14} />{m.theory.hear}</button>
        <button className="text-button" disabled={!latched.length} onClick={() => setLatched([])}><Eraser size={14} />{m.theory.releaseAll}</button>
        {held.length > 0 && <span className="settings-hint">{m.theory.jianpu(held.map((note) => jianpuInKey(note, musicKey)).join(' '))}</span>}
      </div>
    </div>
  )
}

/** The seven chords of the chosen key, with sevenths and their notes on the keyboard. */
function KeyPanel({ musicKey }: { musicKey: MusicKey }) {
  const m = useMessages()
  const player = usePlayer()
  const chords = diatonicChords(musicKey)
  const [selected, setSelected] = useState(0)
  const [sevenths, setSevenths] = useState(false)
  const chord = chords[selected]
  const notes = sevenths ? chord.seventhNotes : chord.notes
  return (
    <div>
      <div className="panel-head"><h2>{m.theory.diatonicOf(keyLabel(m, musicKey))}</h2><Segmented label={m.theory.triadsOrSevenths} size="sm" value={sevenths ? 7 : 3} onChange={(value) => setSevenths(value === 7)} options={[{ value: 3, label: m.theory.triads }, { value: 7, label: m.theory.sevenths }]} /></div>
      <div className="chord-cards">
        {chords.map((item, index) => (
          <button key={item.degree} className={`chord-card ${index === selected ? 'active' : ''}`} onClick={() => { setSelected(index); player.chord(sevenths ? item.seventhNotes : item.notes) }}>
            <small>{item.roman}</small><strong>{sevenths ? item.seventh : item.name}</strong><span>{m.chords.quality[item.quality]}</span>
          </button>
        ))}
      </div>
      <PianoKeys low={48} high={84} marked={notes} keyWidth={30} height={120} />
      <div className="theory-actions">
        <button className="secondary-button" onClick={() => player.arpeggio(notes)}><Headphones size={15} />{m.theory.arpeggioThenChord}</button>
        <span className="settings-hint">{m.theory.chordTones(describeNotes(notes, musicKey), notes.map((note) => jianpuInKey(note, musicKey)).join(' '))}</span>
      </div>
    </div>
  )
}

/** Interactive circle of fifths: click a key to choose it; neighbours are the closest keys. */
function CirclePanel({ musicKey, onKey }: { musicKey: MusicKey; onKey: (key: MusicKey) => void }) {
  const m = useMessages()
  const player = usePlayer()
  const size = 340
  const center = size / 2
  const position = (index: number, radius: number) => {
    const angle = (index / 12) * Math.PI * 2 - Math.PI / 2
    return { x: center + Math.cos(angle) * radius, y: center + Math.sin(angle) * radius }
  }
  const majorIndex = CIRCLE.findIndex((item) => (musicKey.mode === 'major' ? item.major : item.minor) === musicKey.tonic)
  const neighbours = new Set([(majorIndex + 11) % 12, majorIndex, (majorIndex + 1) % 12])
  const current = CIRCLE[majorIndex]
  const choose = (tonic: number, mode: 'major' | 'minor') => {
    onKey({ tonic, mode })
    player.chord(diatonicChords({ tonic, mode })[0].notes)
  }
  return (
    <div className="circle-layout">
      <svg className="circle-of-fifths" viewBox={`0 0 ${size} ${size}`} role="group" aria-label={m.theory.tabs.circle}>
        <circle cx={center} cy={center} r={160} className="circle-ring" />
        <circle cx={center} cy={center} r={100} className="circle-ring inner" />
        {CIRCLE.map((item, index) => {
          const outer = position(index, 132)
          const inner = position(index, 76)
          const near = neighbours.has(index)
          return (
            <g key={index}>
              <g role="button" tabIndex={0} aria-label={keyLabel(m, { tonic: item.major, mode: 'major' })} className={`circle-key major ${musicKey.mode === 'major' && musicKey.tonic === item.major ? 'active' : ''} ${near ? 'near' : ''}`}
                onClick={() => choose(item.major, 'major')} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') choose(item.major, 'major') }}>
                <circle cx={outer.x} cy={outer.y} r={24} />
                <text x={outer.x} y={outer.y + 5}>{spellPc(item.major, { tonic: item.major, mode: 'major' })}</text>
              </g>
              <g role="button" tabIndex={0} aria-label={keyLabel(m, { tonic: item.minor, mode: 'minor' })} className={`circle-key minor ${musicKey.mode === 'minor' && musicKey.tonic === item.minor ? 'active' : ''} ${near ? 'near' : ''}`}
                onClick={() => choose(item.minor, 'minor')} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') choose(item.minor, 'minor') }}>
                <circle cx={inner.x} cy={inner.y} r={18} />
                <text x={inner.x} y={inner.y + 4}>{spellPc(item.minor, { tonic: item.minor, mode: 'minor' })}m</text>
              </g>
            </g>
          )
        })}
      </svg>
      <div className="circle-info">
        <h2>{keyLabel(m, musicKey)}</h2>
        <p>{m.theory.relative(m.theory.accidentals(current.accidentals), musicKey.mode === 'major', keyLabel(m, musicKey.mode === 'major' ? { tonic: current.minor, mode: 'minor' } : { tonic: current.major, mode: 'major' }))}</p>
        <p className="settings-hint">{m.theory.circleHint}</p>
        <div className="chord-cards compact">
          {[(majorIndex + 11) % 12, majorIndex, (majorIndex + 1) % 12].map((index) => {
            const tonic = musicKey.mode === 'major' ? CIRCLE[index].major : CIRCLE[index].minor
            const chord = diatonicChords({ tonic, mode: musicKey.mode })[0]
            return <button key={index} className="chord-card" onClick={() => player.chord(chord.notes)}><small>{index === majorIndex ? m.theory.functions.tonic : index === (majorIndex + 1) % 12 ? m.theory.functions.dominant : m.theory.functions.subdominant}</small><strong>{chord.name}</strong></button>
          })}
        </div>
      </div>
    </div>
  )
}

function IntervalPanel() {
  const m = useMessages()
  const player = usePlayer()
  const [root, setRoot] = useState(60)
  const [size, setSize] = useState(7)
  return (
    <div>
      <div className="panel-head"><h2>{m.theory.tabs.intervals}</h2>
        <Select label={m.theory.root} value={root} onChange={(event) => setRoot(Number(event.target.value))}>
          {Array.from({ length: 12 }, (_, index) => <option key={index} value={60 + index}>{describeNotes([60 + index])}</option>)}
        </Select>
      </div>
      <div className="interval-grid">
        {m.chords.intervals.map((name, semitones) => (
          <button key={name} className={`chord-card ${semitones === size ? 'active' : ''}`} onClick={() => { setSize(semitones); player.arpeggio([root, root + semitones], 450) }}>
            <small>{m.theory.semitones(semitones)}</small><strong>{name}</strong>{m.theory.intervalSongs[semitones] && <span>{m.theory.intervalSongs[semitones]}</span>}
          </button>
        ))}
      </div>
      <PianoKeys low={48} high={84} marked={[root, root + size]} keyWidth={30} height={110} />
      <div className="theory-actions">
        <button className="secondary-button" onClick={() => player.arpeggio([root, root + size], 450, false)}><Play size={14} />{m.theory.melodic}</button>
        <button className="secondary-button" onClick={() => player.chord([root, root + size])}><Play size={14} />{m.theory.harmonic}</button>
        <span className="settings-hint">{describeNotes([root, root + size])} · {m.chords.intervals[size]}</span>
      </div>
    </div>
  )
}

function ScalePanel({ musicKey }: { musicKey: MusicKey }) {
  const m = useMessages()
  const player = usePlayer()
  const [kind, setKind] = useState<ScaleKind>(musicKey.mode === 'major' ? 'major' : 'minor')
  const notes = scaleNotes(musicKey.tonic, kind)
  return (
    <div>
      <div className="panel-head"><h2>{spellPc(musicKey.tonic, musicKey)} {m.theory.scales[kind].name}</h2></div>
      <div className="scale-list">
        {(Object.keys(SCALES) as ScaleKind[]).map((item) => (
          <button key={item} className={`chord-card ${item === kind ? 'active' : ''}`} onClick={() => { setKind(item); player.arpeggio(scaleNotes(musicKey.tonic, item), 240, false) }}>
            <strong>{m.theory.scales[item].name}</strong><span>{m.theory.scales[item].note}</span>
          </button>
        ))}
      </div>
      <PianoKeys low={48} high={84} marked={notes} keyWidth={30} height={110} />
      <div className="theory-actions">
        <button className="secondary-button" onClick={() => player.arpeggio(notes, 240, false)}><Play size={14} />{m.theory.ascending}</button>
        <button className="secondary-button" onClick={() => player.arpeggio([...notes].reverse(), 240, false)}><Play size={14} />{m.theory.descending}</button>
        <span className="settings-hint">{m.theory.scaleSteps(describeNotes(notes.slice(0, -1), musicKey), SCALES[kind].steps.slice(1).map((step, index) => step - SCALES[kind].steps[index]).concat(12 - SCALES[kind].steps.at(-1)!).map((gap) => (gap === 1 ? m.theory.half : gap === 2 ? m.theory.whole : `${gap / 2}`)).join(' '))}</span>
      </div>
    </div>
  )
}

/** Common progressions: hear them, then save as a practice song and practise with the follow-along page. */
function ProgressionPanel({ musicKey }: { musicKey: MusicKey }) {
  const m = useMessages()
  const player = usePlayer()
  const { saveSong } = useStudio()
  const { notify } = useToast()
  const navigate = useNavigate()
  const tonic = musicKey.mode === 'major' ? musicKey.tonic : (musicKey.tonic + 3) % 12
  const practise = async (index: number) => {
    const song = progressionSong(PROGRESSIONS[index], tonic)
    try {
      const saved = await saveSong(song)
      navigate(practicePath(saved.id, { rhythm: 'wait' }))
    } catch (error) { notify({ tone: 'error', message: tx((m) => m.theory.saveFailed), detail: errorDetail(error) }) }
  }
  return (
    <div>
      <div className="panel-head"><h2>{m.theory.progressionsIn(keyLabel(m, { tonic, mode: 'major' }))}</h2>{musicKey.mode === 'minor' && <span className="settings-hint">{m.theory.minorUsesRelative}</span>}</div>
      <div className="progression-list">
        {PROGRESSIONS.map((progression, index) => {
          const chords = progressionChords(progression, tonic)
          return (
            <div key={progression.id} className="progression-row">
              <div><strong>{m.theory.progressions[progression.id].name}</strong><small>{m.theory.progressions[progression.id].note}</small></div>
              <div className="progression-chords">{chords.map((chord, position) => <span key={position}><small>{progression.numerals[position]}</small>{chord.name}</span>)}</div>
              <div className="progression-actions">
                <button className="secondary-button" onClick={() => player.sequence(chords.map((chord) => [...chord.notes, chord.notes[0] + 24]))}><Headphones size={14} />{m.theory.listen}</button>
                <button className="primary-button" onClick={() => void practise(index)}><Play size={14} fill="currentColor" />{m.theory.playAlong}</button>
              </div>
            </div>
          )
        })}
      </div>
      <p className="settings-hint">{m.theory.playAlongHint}</p>
    </div>
  )
}

/** Interval and chord-quality drills; every finished round is a practice session. */
function EarPanel() {
  const m = useMessages()
  const { playNote, sessions, recordSession } = useStudio()
  const [drill, setDrill] = useState<'interval' | 'chord'>('interval')
  const [question, setQuestion] = useState<EarQuestion | null>(null)
  const [answered, setAnswered] = useState<EarQuestion['answer'] | null>(null)
  const [round, setRound] = useState(() => ({ asked: 0, right: 0, startedAt: Date.now() }))
  const ROUND = 10
  const songId = drill === 'interval' ? 'ear-interval' : 'ear-chord'
  const stats = songStats(sessions, songId)
  const play = (q: EarQuestion) => {
    if (q.harmonic) q.notes.forEach((note) => playNote(note, 1.4))
    else q.notes.forEach((note, index) => window.setTimeout(() => playNote(note, 0.9), index * 550))
  }
  const next = () => {
    const q = drill === 'interval' ? intervalQuestion([2, 3, 4, 5, 7, 9, 12]) : chordQuestion(CHORD_QUALITIES.map((item) => item.id))
    setQuestion(q)
    setAnswered(null)
    play(q)
  }
  const optionText = (option: EarQuestion['answer']) => (typeof option === 'number' ? m.chords.intervals[option] : m.theory.earQualities[option])
  const answer = (option: EarQuestion['answer']) => {
    if (!question || answered !== null) return
    setAnswered(option)
    const right = option === question.answer
    const updated = { ...round, asked: round.asked + 1, right: round.right + (right ? 1 : 0) }
    if (updated.asked >= ROUND) {
      recordSession({
        id: crypto.randomUUID(), songId, songTitle: EAR_TITLES[drill],
        startedAt: new Date(updated.startedAt).toISOString(), durationSec: Math.round((Date.now() - updated.startedAt) / 1000),
        accuracy: updated.right / updated.asked, hit: updated.right, miss: 0, wrong: updated.asked - updated.right, bpm: 0, version: 'sequence', completed: true,
      })
      setRound({ asked: 0, right: 0, startedAt: Date.now() })
      setFinished(updated)
    } else setRound(updated)
  }
  const [finished, setFinished] = useState<typeof round | null>(null)
  const switchDrill = (value: 'interval' | 'chord') => { setDrill(value); setQuestion(null); setAnswered(null); setRound({ asked: 0, right: 0, startedAt: Date.now() }); setFinished(null) }
  return (
    <div className="ear-panel">
      <div className="panel-head"><h2>{m.theory.tabs.ear}</h2><Segmented label={m.theory.drill} size="sm" value={drill} onChange={switchDrill} options={[{ value: 'interval', label: m.theory.drillInterval }, { value: 'chord', label: m.theory.drillChord }]} /></div>
      <p className="settings-hint">{m.theory.roundInfo(ROUND)}{stats.count ? m.theory.roundStats(stats.count, formatAccuracy(stats.best), formatAccuracy(stats.last?.accuracy)) : m.theory.roundNone}</p>
      {finished && <p className="ear-result">{m.theory.roundResult(finished.right, finished.asked, formatAccuracy(finished.right / finished.asked))}</p>}
      {!question ? <button className="primary-button" onClick={next}><Play size={15} fill="currentColor" />{m.theory.start}</button> : (
        <>
          <div className="ear-question">
            <span>{m.theory.question(round.asked + (answered !== null ? 0 : 1), ROUND, round.right)}</span>
            <button className="secondary-button" onClick={() => play(question)}><RotateCcw size={14} />{m.theory.hearAgain}</button>
          </div>
          <div className="ear-options">
            {question.options.map((option) => (
              <button key={option} className={`chord-card ${answered !== null ? (option === question.answer ? 'right' : option === answered ? 'wrong' : '') : ''}`} onClick={() => answer(option)} disabled={answered !== null}>
                <strong>{optionText(option)}</strong>{answered !== null && option === question.answer && <Check size={14} />}{option === answered && option !== question.answer && <X size={14} />}
              </button>
            ))}
          </div>
          {answered !== null && <div className="theory-actions"><span className={answered === question.answer ? 'ear-feedback right' : 'ear-feedback wrong'}>{answered === question.answer ? m.theory.right : m.theory.itWas(optionText(question.answer))}{describeNotes(question.notes)}</span><button className="primary-button" onClick={next} autoFocus>{m.theory.next}</button></div>}
        </>
      )}
    </div>
  )
}

/** Chords of a library song (T2 tie-in): which ones, how often, their degree in the song's key. */
function SongChordsPanel({ onKey }: { onKey: (key: MusicKey) => void }) {
  const m = useMessages()
  const { songs, lastSong } = useStudio()
  const player = usePlayer()
  const [songId, setSongId] = useState(lastSong?.id ?? songs[0]?.id ?? '')
  const song = songs.find((item) => item.id === songId)
  const chords = useMemo(() => (song ? songChords(song) : []), [song])
  const key = song ? songKey(song) : null
  const [selected, setSelected] = useState<number[]>([])
  const notesFor = (symbol: string, fallback: number[]) => { try { return chordToNotes(symbol) } catch { return fallback } }
  return (
    <div>
      <div className="panel-head">
        <h2>{m.theory.tabs.song}</h2>
        <Select label={m.theory.song} value={songId} onChange={(event) => { setSongId(event.target.value); setSelected([]) }}>
          {songs.map((item) => <option key={item.id} value={item.id}>{songTitle(m, item)}</option>)}
        </Select>
        {key && <button className="text-button" onClick={() => onKey(key)}>{m.theory.useKey(keyLabel(m, key))}</button>}
      </div>
      {!chords.length ? <p className="settings-hint">{m.theory.noChords}</p> : (
        <div className="chord-cards">
          {chords.map((item) => {
            const notes = notesFor(item.symbol, item.notes)
            const detected = describeHeld(notes)
            const degree = key && detected.kind === 'chord' ? degreeOf(detected.chord.root, item.symbol, key) : null
            return (
              <button key={item.symbol} className="chord-card" onClick={() => { setSelected(notes); player.chord(notes) }}>
                <small>{degree?.roman ?? ''}{degree && !degree.diatonic ? m.theory.outside : ''}</small><strong>{item.symbol}</strong><span>{m.theory.times(item.count)}</span>
              </button>
            )
          })}
        </div>
      )}
      <PianoKeys low={36} high={84} marked={selected} keyWidth={24} height={100} />
    </div>
  )
}
