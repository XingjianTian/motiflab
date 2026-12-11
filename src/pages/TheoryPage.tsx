import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Eraser, Headphones, Play, RotateCcw, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { PianoKeys } from '../components/ui/PianoKeys'
import { Segmented } from '../components/ui/Segmented'
import { Select } from '../components/ui/Select'
import { useStudio } from '../context/StudioContext'
import { useToast } from '../hooks/useToast'
import { describeHeld } from '../lib/chordDetect'
import { practicePath } from '../lib/progress'
import { formatAccuracy, songStats } from '../lib/sessions'
import {
  accidentalLabel, CHORD_QUALITIES, chordQuestion, CIRCLE, degreeOf, describeNotes, diatonicChords, INTERVAL_NAMES, INTERVAL_SONGS,
  intervalQuestion, jianpuInKey, keyName, progressionChords, progressionSong, PROGRESSIONS, SCALES, scaleNotes, songChords, songKey, spellPc,
  type EarQuestion, type MusicKey, type ScaleKind,
} from '../lib/theory'
import { chordToNotes } from '../lib/chords'

type Tab = 'detect' | 'key' | 'circle' | 'intervals' | 'scales' | 'progressions' | 'ear' | 'song'
const TABS: { value: Tab; label: string }[] = [
  { value: 'detect', label: '和弦识别' }, { value: 'key', label: '调内和弦' }, { value: 'circle', label: '五度圈' },
  { value: 'intervals', label: '音程' }, { value: 'scales', label: '音阶与调式' }, { value: 'progressions', label: '和弦进行' },
  { value: 'ear', label: '练耳' }, { value: 'song', label: '曲中和弦' },
]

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
  const [tab, setTab] = useState<Tab>('detect')
  const [key, setKey] = useState<MusicKey>({ tonic: 0, mode: 'major' })
  return (
    <div className="theory-page page-enter">
      <header className="page-title-row">
        <div><h1>乐理</h1><p className="page-subtitle">弹一个和弦看它叫什么，在五度圈里换调，听音程和调式，再把和弦进行拿去跟弹。</p></div>
        <div className="key-picker">
          <Select label="调" value={key.tonic} onChange={(event) => setKey({ ...key, tonic: Number(event.target.value) })}>
            {Array.from({ length: 12 }, (_, pc) => <option key={pc} value={pc}>{spellPc(pc, { tonic: pc, mode: key.mode })}</option>)}
          </Select>
          <Segmented label="大调或小调" size="sm" value={key.mode} onChange={(mode) => setKey({ ...key, mode })} options={[{ value: 'major', label: '大调' }, { value: 'minor', label: '小调' }]} />
        </div>
      </header>
      <div className="theory-tabs"><Segmented label="乐理主题" value={tab} onChange={setTab} options={TABS} /></div>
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
  const { activeNotes, playNote } = useStudio()
  const [latched, setLatched] = useState<number[]>([])
  const held = Array.from(new Set([...activeNotes, ...latched])).sort((a, b) => a - b)
  const detection = describeHeld(held)
  const degree = detection.kind === 'chord' ? degreeOf(detection.chord.root, detection.chord.name, musicKey) : null
  const toggle = (note: number) => {
    playNote(note, 0.6)
    setLatched((current) => (current.includes(note) ? current.filter((item) => item !== note) : [...current, note]))
  }
  return (
    <div className="theory-detect">
      <div className="detect-readout" aria-live="polite">
        {detection.kind === 'chord' ? <>
          <strong className="detect-name">{detection.chord.name}</strong>
          <span>{detection.chord.quality} · {detection.chord.inversion}</span>
          <span className={`degree-badge ${degree?.diatonic ? '' : 'outside'}`}>{keyName(musicKey)}的 {degree?.roman}{degree?.function && degree.function !== '副' ? ` · ${degree.function}` : ''}{degree?.diatonic ? '' : '（调外和弦）'}</span>
        </> : detection.kind === 'interval' ? <><strong className="detect-name">{detection.name}</strong><span>{describeNotes(detection.notes, musicKey)}</span></>
          : detection.kind === 'note' ? <><strong className="detect-name">{describeNotes(detection.notes, musicKey)}</strong><span>{detection.notes.length > 1 ? '认不出这个组合，试试再加一个音' : `简谱 ${jianpuInKey(detection.notes[0], musicKey)}（${keyName(musicKey)}）`}</span></>
            : <><strong className="detect-name muted">弹一个和弦</strong><span>用 MIDI 键盘、电脑键盘，或者点下面的琴键（点一次按住，再点一次松开）。</span></>}
      </div>
      <PianoKeys low={48} high={84} active={held} onNote={toggle} keyWidth={30} height={130} labels="c" />
      <div className="theory-actions">
        <button className="secondary-button" disabled={!held.length} onClick={() => held.forEach((note) => playNote(note, 1.4))}><Play size={14} />听一下</button>
        <button className="text-button" disabled={!latched.length} onClick={() => setLatched([])}><Eraser size={14} />松开所有点选的键</button>
        {held.length > 0 && <span className="settings-hint">简谱：{held.map((note) => jianpuInKey(note, musicKey)).join(' ')}</span>}
      </div>
    </div>
  )
}

/** The seven chords of the chosen key, with sevenths and their notes on the keyboard. */
function KeyPanel({ musicKey }: { musicKey: MusicKey }) {
  const player = usePlayer()
  const chords = diatonicChords(musicKey)
  const [selected, setSelected] = useState(0)
  const [sevenths, setSevenths] = useState(false)
  const chord = chords[selected]
  const notes = sevenths ? chord.seventhNotes : chord.notes
  return (
    <div>
      <div className="panel-head"><h2>{keyName(musicKey)}的顺阶和弦</h2><Segmented label="三和弦或七和弦" size="sm" value={sevenths ? 7 : 3} onChange={(value) => setSevenths(value === 7)} options={[{ value: 3, label: '三和弦' }, { value: 7, label: '七和弦' }]} /></div>
      <div className="chord-cards">
        {chords.map((item, index) => (
          <button key={item.degree} className={`chord-card ${index === selected ? 'active' : ''}`} onClick={() => { setSelected(index); player.chord(sevenths ? item.seventhNotes : item.notes) }}>
            <small>{item.roman}</small><strong>{sevenths ? item.seventh : item.name}</strong><span>{item.quality}</span>
          </button>
        ))}
      </div>
      <PianoKeys low={48} high={84} marked={notes} keyWidth={30} height={120} />
      <div className="theory-actions">
        <button className="secondary-button" onClick={() => player.arpeggio(notes)}><Headphones size={15} />先分解，再合奏</button>
        <span className="settings-hint">构成音 {describeNotes(notes, musicKey)} · 简谱 {notes.map((note) => jianpuInKey(note, musicKey)).join(' ')}</span>
      </div>
    </div>
  )
}

/** Interactive circle of fifths: click a key to choose it; neighbours are the closest keys. */
function CirclePanel({ musicKey, onKey }: { musicKey: MusicKey; onKey: (key: MusicKey) => void }) {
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
      <svg className="circle-of-fifths" viewBox={`0 0 ${size} ${size}`} role="group" aria-label="五度圈">
        <circle cx={center} cy={center} r={160} className="circle-ring" />
        <circle cx={center} cy={center} r={100} className="circle-ring inner" />
        {CIRCLE.map((item, index) => {
          const outer = position(index, 132)
          const inner = position(index, 76)
          const near = neighbours.has(index)
          return (
            <g key={index}>
              <g role="button" tabIndex={0} aria-label={`${spellPc(item.major, { tonic: item.major, mode: 'major' })} 大调`} className={`circle-key major ${musicKey.mode === 'major' && musicKey.tonic === item.major ? 'active' : ''} ${near ? 'near' : ''}`}
                onClick={() => choose(item.major, 'major')} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') choose(item.major, 'major') }}>
                <circle cx={outer.x} cy={outer.y} r={24} />
                <text x={outer.x} y={outer.y + 5}>{spellPc(item.major, { tonic: item.major, mode: 'major' })}</text>
              </g>
              <g role="button" tabIndex={0} aria-label={`${spellPc(item.minor, { tonic: item.minor, mode: 'minor' })} 小调`} className={`circle-key minor ${musicKey.mode === 'minor' && musicKey.tonic === item.minor ? 'active' : ''} ${near ? 'near' : ''}`}
                onClick={() => choose(item.minor, 'minor')} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') choose(item.minor, 'minor') }}>
                <circle cx={inner.x} cy={inner.y} r={18} />
                <text x={inner.x} y={inner.y + 4}>{spellPc(item.minor, { tonic: item.minor, mode: 'minor' })}m</text>
              </g>
            </g>
          )
        })}
      </svg>
      <div className="circle-info">
        <h2>{keyName(musicKey)}</h2>
        <p>{accidentalLabel(current.accidentals)} · 关系{musicKey.mode === 'major' ? '小调' : '大调'}：{musicKey.mode === 'major' ? `${spellPc(current.minor, { tonic: current.minor, mode: 'minor' })} 小调` : `${spellPc(current.major, { tonic: current.major, mode: 'major' })} 大调`}</p>
        <p className="settings-hint">顺时针每一格升高纯五度（多一个升号），逆时针降低纯五度（多一个降号）。高亮的三格是最亲近的调：下属调、主调、属调，它们之间转调最自然。</p>
        <div className="chord-cards compact">
          {[(majorIndex + 11) % 12, majorIndex, (majorIndex + 1) % 12].map((index) => {
            const tonic = musicKey.mode === 'major' ? CIRCLE[index].major : CIRCLE[index].minor
            const chord = diatonicChords({ tonic, mode: musicKey.mode })[0]
            return <button key={index} className="chord-card" onClick={() => player.chord(chord.notes)}><small>{index === majorIndex ? '主' : index === (majorIndex + 1) % 12 ? '属' : '下属'}</small><strong>{chord.name}</strong></button>
          })}
        </div>
      </div>
    </div>
  )
}

function IntervalPanel() {
  const player = usePlayer()
  const [root, setRoot] = useState(60)
  const [size, setSize] = useState(7)
  return (
    <div>
      <div className="panel-head"><h2>音程</h2>
        <Select label="根音" value={root} onChange={(event) => setRoot(Number(event.target.value))}>
          {Array.from({ length: 12 }, (_, index) => <option key={index} value={60 + index}>{describeNotes([60 + index])}</option>)}
        </Select>
      </div>
      <div className="interval-grid">
        {INTERVAL_NAMES.map((name, semitones) => (
          <button key={name} className={`chord-card ${semitones === size ? 'active' : ''}`} onClick={() => { setSize(semitones); player.arpeggio([root, root + semitones], 450) }}>
            <small>{semitones} 个半音</small><strong>{name}</strong>{INTERVAL_SONGS[semitones] && <span>{INTERVAL_SONGS[semitones]}</span>}
          </button>
        ))}
      </div>
      <PianoKeys low={48} high={84} marked={[root, root + size]} keyWidth={30} height={110} />
      <div className="theory-actions">
        <button className="secondary-button" onClick={() => player.arpeggio([root, root + size], 450, false)}><Play size={14} />旋律音程</button>
        <button className="secondary-button" onClick={() => player.chord([root, root + size])}><Play size={14} />和声音程</button>
        <span className="settings-hint">{describeNotes([root, root + size])} · {INTERVAL_NAMES[size]}</span>
      </div>
    </div>
  )
}

function ScalePanel({ musicKey }: { musicKey: MusicKey }) {
  const player = usePlayer()
  const [kind, setKind] = useState<ScaleKind>(musicKey.mode === 'major' ? 'major' : 'minor')
  const notes = scaleNotes(musicKey.tonic, kind)
  return (
    <div>
      <div className="panel-head"><h2>{spellPc(musicKey.tonic, musicKey)} {SCALES[kind].name}</h2></div>
      <div className="scale-list">
        {(Object.keys(SCALES) as ScaleKind[]).map((item) => (
          <button key={item} className={`chord-card ${item === kind ? 'active' : ''}`} onClick={() => { setKind(item); player.arpeggio(scaleNotes(musicKey.tonic, item), 240, false) }}>
            <strong>{SCALES[item].name}</strong><span>{SCALES[item].note}</span>
          </button>
        ))}
      </div>
      <PianoKeys low={48} high={84} marked={notes} keyWidth={30} height={110} />
      <div className="theory-actions">
        <button className="secondary-button" onClick={() => player.arpeggio(notes, 240, false)}><Play size={14} />上行</button>
        <button className="secondary-button" onClick={() => player.arpeggio([...notes].reverse(), 240, false)}><Play size={14} />下行</button>
        <span className="settings-hint">{describeNotes(notes.slice(0, -1), musicKey)} · 音程：{SCALES[kind].steps.slice(1).map((step, index) => step - SCALES[kind].steps[index]).concat(12 - SCALES[kind].steps.at(-1)!).map((gap) => (gap === 1 ? '半' : gap === 2 ? '全' : `${gap / 2}`)).join(' ')}</span>
      </div>
    </div>
  )
}

/** Common progressions: hear them, then save as a practice song and practise with the follow-along page. */
function ProgressionPanel({ musicKey }: { musicKey: MusicKey }) {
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
    } catch (error) { notify({ tone: 'error', message: '保存练习失败', detail: error instanceof Error ? error.message : undefined }) }
  }
  return (
    <div>
      <div className="panel-head"><h2>常用和弦进行 · {keyName({ tonic, mode: 'major' })}</h2>{musicKey.mode === 'minor' && <span className="settings-hint">小调用它的关系大调来写这些进行。</span>}</div>
      <div className="progression-list">
        {PROGRESSIONS.map((progression, index) => {
          const chords = progressionChords(progression, tonic)
          return (
            <div key={progression.id} className="progression-row">
              <div><strong>{progression.name}</strong><small>{progression.note}</small></div>
              <div className="progression-chords">{chords.map((chord, position) => <span key={position}><small>{progression.numerals[position]}</small>{chord.name}</span>)}</div>
              <div className="progression-actions">
                <button className="secondary-button" onClick={() => player.sequence(chords.map((chord) => [...chord.notes, chord.notes[0] + 24]))}><Headphones size={14} />听</button>
                <button className="primary-button" onClick={() => void practise(index)}><Play size={14} fill="currentColor" />跟弹</button>
              </div>
            </div>
          )
        })}
      </div>
      <p className="settings-hint">「跟弹」会把这个进行存进曲库（标签「乐理」），然后打开练习页。</p>
    </div>
  )
}

/** Interval and chord-quality drills; every finished round is a practice session. */
function EarPanel() {
  const { playNote, sessions, recordSession } = useStudio()
  const [drill, setDrill] = useState<'interval' | 'chord'>('interval')
  const [question, setQuestion] = useState<EarQuestion | null>(null)
  const [answered, setAnswered] = useState<string | null>(null)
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
  const answer = (option: string) => {
    if (!question || answered) return
    setAnswered(option)
    const right = option === question.answer
    const updated = { ...round, asked: round.asked + 1, right: round.right + (right ? 1 : 0) }
    if (updated.asked >= ROUND) {
      recordSession({
        id: crypto.randomUUID(), songId, songTitle: drill === 'interval' ? '练耳 · 音程' : '练耳 · 和弦性质',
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
      <div className="panel-head"><h2>练耳</h2><Segmented label="练习类型" size="sm" value={drill} onChange={switchDrill} options={[{ value: 'interval', label: '听音程' }, { value: 'chord', label: '听和弦性质' }]} /></div>
      <p className="settings-hint">每轮 {ROUND} 题，结束后记入练习记录。{stats.count ? `已练 ${stats.count} 轮，最好 ${formatAccuracy(stats.best)}，上次 ${formatAccuracy(stats.last?.accuracy)}。` : '还没有练过。'}</p>
      {finished && <p className="ear-result">这一轮答对 {finished.right} / {finished.asked}（{formatAccuracy(finished.right / finished.asked)}），已记录。</p>}
      {!question ? <button className="primary-button" onClick={next}><Play size={15} fill="currentColor" />开始</button> : (
        <>
          <div className="ear-question">
            <span>第 {round.asked + (answered ? 0 : 1)} / {ROUND} 题 · 答对 {round.right}</span>
            <button className="secondary-button" onClick={() => play(question)}><RotateCcw size={14} />再听一遍</button>
          </div>
          <div className="ear-options">
            {question.options.map((option) => (
              <button key={option} className={`chord-card ${answered ? (option === question.answer ? 'right' : option === answered ? 'wrong' : '') : ''}`} onClick={() => answer(option)} disabled={Boolean(answered)}>
                <strong>{option}</strong>{answered && option === question.answer && <Check size={14} />}{answered && option === answered && option !== question.answer && <X size={14} />}
              </button>
            ))}
          </div>
          {answered && <div className="theory-actions"><span className={answered === question.answer ? 'ear-feedback right' : 'ear-feedback wrong'}>{answered === question.answer ? '对了！' : `是${question.answer}。`}{describeNotes(question.notes)}</span><button className="primary-button" onClick={next} autoFocus>下一题</button></div>}
        </>
      )}
    </div>
  )
}

/** Chords of a library song (T2 tie-in): which ones, how often, their degree in the song's key. */
function SongChordsPanel({ onKey }: { onKey: (key: MusicKey) => void }) {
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
        <h2>曲中和弦</h2>
        <Select label="曲目" value={songId} onChange={(event) => { setSongId(event.target.value); setSelected([]) }}>
          {songs.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
        </Select>
        {key && <button className="text-button" onClick={() => onKey(key)}>用 {keyName(key)} 作为当前调</button>}
      </div>
      {!chords.length ? <p className="settings-hint">这首曲子没有标出和弦，也认不出三个音以上的和弦。</p> : (
        <div className="chord-cards">
          {chords.map((item) => {
            const notes = notesFor(item.symbol, item.notes)
            const detected = describeHeld(notes)
            const degree = key && detected.kind === 'chord' ? degreeOf(detected.chord.root, item.symbol, key) : null
            return (
              <button key={item.symbol} className="chord-card" onClick={() => { setSelected(notes); player.chord(notes) }}>
                <small>{degree?.roman ?? ''}{degree && !degree.diatonic ? ' 调外' : ''}</small><strong>{item.symbol}</strong><span>出现 {item.count} 次</span>
              </button>
            )
          })}
        </div>
      )}
      <PianoKeys low={36} high={84} marked={selected} keyWidth={24} height={100} />
    </div>
  )
}
