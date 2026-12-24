import { useEffect, useRef, useState } from 'react'
import { Cable, CheckCircle2, LayoutGrid, Piano, Timer } from 'lucide-react'
import { MidiControls } from '../components/MidiConnect'
import { PianoKeys } from '../components/ui/PianoKeys'
import { Segmented } from '../components/ui/Segmented'
import { Select } from '../components/ui/Select'
import { useStudio } from '../context/StudioContext'
import { useMessages } from '../i18n'
import { midiInputLabel, midiStatusText } from '../hooks/useMidi'
import { useSettings } from '../hooks/useSettings'
import { audioTime, playClick } from '../lib/audio'
import { keyboardRange, measureLatency, type KeyboardSize } from '../lib/settings'
import { noteName } from '../types'

/** MIDI connection and per-instrument configuration; the top bar only switches devices. */
export function DevicesPage() {
  const m = useMessages()
  return (
    <div className="settings-page devices-page page-enter">
      <header className="page-title-row"><div><h1>{m.devices.title}</h1><p className="page-subtitle">{m.devices.subtitle}</p></div></header>
      <DevicesSection />
    </div>
  )
}

function DevicesSection() {
  const m = useMessages()
  const { device, setDevice, midi, activeNotes, heldVelocity, inputLog } = useStudio()
  const { settings, updateDevice } = useSettings()
  const [editing, setEditing] = useState<'piano' | 'c16'>(device)
  const config = settings.devices[editing]
  const [low, high] = keyboardRange(config.keys === 'fit' ? 88 : config.keys)
  return (
    <section className="settings-section" id="settings-devices">
      <div className="device-config-grid">
        {(['piano', 'c16'] as const).map((kind) => (
          <button key={kind} className={`device-config ${editing === kind ? 'selected' : ''}`} onClick={() => setEditing(kind)} aria-pressed={editing === kind}>
            {kind === 'piano' ? <Piano size={26} /> : <LayoutGrid size={26} />}
            <span><strong>{kind === 'piano' ? m.common.piano : 'TempoPAD C16'}</strong>
              <small>{kind === 'piano' ? m.devices.pianoSummary(settings.devices.piano.keys === 'fit' ? m.devices.autoKeys : m.devices.keys(settings.devices.piano.keys), settings.devices.piano.transpose) : m.devices.padSummary(noteName(settings.devices.c16.c16Base))}</small></span>
            {device === kind ? <em className="current-badge"><CheckCircle2 size={14} />{m.common.current}</em> : <span className="text-button" role="presentation" onClick={(event) => { event.stopPropagation(); setDevice(kind) }}>{m.devices.makeCurrent}</span>}
          </button>
        ))}
      </div>

      <div className="settings-grid device-options">
        {editing === 'piano' ? (
          <div className="settings-field"><span className="select-label">{m.common.keyRange}</span>
            <Segmented<string> label={m.common.keyRange} value={String(config.keys)} onChange={(value) => updateDevice('piano', { keys: (value === 'fit' ? 'fit' : Number(value)) as KeyboardSize })}
              options={[...[49, 61, 76, 88].map((keys) => ({ value: String(keys), label: m.devices.keys(keys) })), { value: 'fit', label: m.common.fitSong, title: m.devices.fitTitle }]} />
          </div>
        ) : (
          <div className="settings-field"><span className="select-label">{m.devices.firstPad}</span>
            <div className="stepper">
              <button className="icon-button" onClick={() => updateDevice('c16', { c16Base: config.c16Base - 12 })} aria-label={m.devices.octaveDown}>−8</button>
              <button className="icon-button" onClick={() => updateDevice('c16', { c16Base: config.c16Base - 1 })} aria-label={m.devices.semitoneDown}>−</button>
              <output>{noteName(config.c16Base)}</output>
              <button className="icon-button" onClick={() => updateDevice('c16', { c16Base: config.c16Base + 1 })} aria-label={m.devices.semitoneUp}>+</button>
              <button className="icon-button" onClick={() => updateDevice('c16', { c16Base: config.c16Base + 12 })} aria-label={m.devices.octaveUp}>+8</button>
            </div>
          </div>
        )}
        <div className="settings-field"><span className="select-label">{m.devices.transpose}</span>
          <div className="stepper">
            <button className="icon-button" onClick={() => updateDevice(editing, { transpose: config.transpose - 1 })} aria-label={m.devices.transposeDown}>−</button>
            <output>{config.transpose > 0 ? `+${config.transpose}` : config.transpose}</output>
            <button className="icon-button" onClick={() => updateDevice(editing, { transpose: config.transpose + 1 })} aria-label={m.devices.transposeUp}>+</button>
            {config.transpose !== 0 && <button className="text-button" onClick={() => updateDevice(editing, { transpose: 0 })}>{m.devices.reset}</button>}
          </div>
        </div>
        <Select label={m.devices.velocity} value={config.velocityCurve} onChange={(event) => updateDevice(editing, { velocityCurve: event.target.value as typeof config.velocityCurve })}>
          <option value="soft">{m.devices.velocitySoft}</option><option value="normal">{m.devices.velocityNormal}</option><option value="hard">{m.devices.velocityHard}</option><option value="fixed">{m.devices.velocityFixed}</option>
        </Select>
        <LatencyTest kind={editing} />
      </div>

      {editing === 'c16' && (
        <div className="c16-map" aria-label={m.devices.padMap}>
          {[12, 13, 14, 15, 8, 9, 10, 11, 4, 5, 6, 7, 0, 1, 2, 3].map((offset) => (
            <span key={offset} className={activeNotes.includes(config.c16Base + offset) ? 'active' : ''}><small>{m.devices.pad(offset + 1)}</small>{noteName(config.c16Base + offset)}</span>
          ))}
        </div>
      )}

      <div className="midi-panel">
        <div className="midi-panel-heading"><div><Cable size={21} /><span><strong>{m.devices.connectMidi}</strong><small>{m.devices.connectHint}</small></span></div><span className={`connection-status ${midi.status}`}>{midi.status === 'connected' ? m.devices.connected(midiInputLabel(m, midi.selectedInput)) : midiStatusText(m, midi.status, '', midi.inputs.length > 0)}</span></div>
        <MidiControls />
      </div>

      <div className="input-monitor">
        <div className="input-monitor-head"><strong>{m.devices.liveInput}</strong><small>{activeNotes.length ? activeNotes.map(noteName).join(' · ') : m.devices.liveHint}</small></div>
        <PianoKeys low={editing === 'c16' ? config.c16Base : low} high={editing === 'c16' ? config.c16Base + 15 : high} active={activeNotes} velocities={heldVelocity} keyWidth={editing === 'c16' ? 40 : 18} height={70} />
        <table className="input-log">
          <caption className="visually-hidden">{m.devices.logCaption}</caption>
          <thead><tr><th>{m.devices.log.note}</th><th>{m.devices.log.velocity}</th><th>{m.devices.log.channel}</th><th>{m.devices.log.source}</th><th>{m.devices.log.event}</th></tr></thead>
          <tbody>
            {inputLog.length ? inputLog.map((event) => (
              <tr key={event.id}><td>{noteName(event.note)}</td><td><i className="velocity-inline" style={{ width: `${(event.velocity / 127) * 60}px` }} />{event.velocity}</td><td>{event.channel}</td><td>{event.source === 'midi' ? 'MIDI' : m.devices.keyboard}</td><td>{event.pressed ? m.devices.pressed : m.devices.released}</td></tr>
            )) : <tr><td colSpan={5} className="settings-hint">{m.devices.noInput}</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  )
}

/** Play 8 clicks, tap along on the device (or the space bar); the mean offset becomes the latency compensation. */
function LatencyTest({ kind }: { kind: 'piano' | 'c16' }) {
  const m = useMessages()
  const { hardwareNotes } = useStudio()
  const { settings, updateDevice } = useSettings()
  const [state, setState] = useState<'idle' | 'running' | 'done'>('idle')
  const [result, setResult] = useState<number | null>(null)
  const beats = useRef<number[]>([])
  const taps = useRef<number[]>([])
  const previous = useRef<number[]>([])

  useEffect(() => {
    const pressed = hardwareNotes.filter((note) => !previous.current.includes(note))
    previous.current = hardwareNotes
    if (state === 'running' && pressed.length) taps.current.push(audioTime())
  }, [hardwareNotes, state])
  useEffect(() => {
    if (state !== 'running') return
    const onKey = (event: KeyboardEvent) => { if (event.code === 'Space') { event.preventDefault(); taps.current.push(audioTime()) } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [state])

  const run = () => {
    const start = audioTime() + 0.6
    beats.current = Array.from({ length: 8 }, (_, index) => start + index * (60 / 90))
    beats.current.forEach((time, index) => playClick(index % 4 === 0, time))
    taps.current = []
    setState('running')
    window.setTimeout(() => {
      const measured = measureLatency(beats.current.slice(2), taps.current)
      setResult(measured)
      setState('done')
    }, (0.6 + 8 * (60 / 90) + 0.4) * 1000)
  }
  return (
    <div className="settings-field latency-test"><span className="select-label">{m.devices.latency(settings.devices[kind].latencyMs)}</span>
      <div className="stepper">
        <button className="secondary-button" onClick={run} disabled={state === 'running'}><Timer size={15} />{state === 'running' ? m.devices.tapping : m.devices.measure}</button>
        {state === 'done' && (result === null
          ? <span className="settings-hint">{m.devices.tooFewTaps}</span>
          : <><span className="settings-hint">{m.devices.average(result >= 0, Math.abs(result))}</span><button className="text-button" onClick={() => { updateDevice(kind, { latencyMs: result }); setState('idle') }}>{m.devices.useValue}</button></>)}
      </div>
      <small className="settings-hint">{m.devices.latencyHint}</small>
    </div>
  )
}

