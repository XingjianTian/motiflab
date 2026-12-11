import { useEffect, useRef, useState } from 'react'
import { Cable, CheckCircle2, LayoutGrid, Piano, Timer } from 'lucide-react'
import { MidiControls } from '../components/MidiConnect'
import { PianoKeys } from '../components/ui/PianoKeys'
import { Segmented } from '../components/ui/Segmented'
import { Select } from '../components/ui/Select'
import { useStudio } from '../context/StudioContext'
import { midiInputLabel, midiStatusText } from '../hooks/useMidi'
import { useSettings } from '../hooks/useSettings'
import { audioTime, playClick } from '../lib/audio'
import { keyboardRange, measureLatency, type KeyboardSize } from '../lib/settings'
import { noteName } from '../types'

/** MIDI connection and per-instrument configuration; the top bar only switches devices. */
export function DevicesPage() {
  return (
    <div className="settings-page devices-page page-enter">
      <header className="page-title-row"><div><h1>设备</h1><p className="page-subtitle">配置每台设备并连接 MIDI。切换当前设备用顶栏的下拉框。</p></div></header>
      <DevicesSection />
    </div>
  )
}

function DevicesSection() {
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
            <span><strong>{kind === 'piano' ? '电钢琴' : 'TempoPAD C16'}</strong>
              <small>{kind === 'piano' ? `${settings.devices.piano.keys === 'fit' ? '按曲目自动' : `${settings.devices.piano.keys} 键`} · 移调 ${settings.devices.piano.transpose}` : `4 × 4 打击垫 · 起始 ${noteName(settings.devices.c16.c16Base)}`}</small></span>
            {device === kind ? <em className="current-badge"><CheckCircle2 size={14} />当前</em> : <span className="text-button" role="presentation" onClick={(event) => { event.stopPropagation(); setDevice(kind) }}>设为当前</span>}
          </button>
        ))}
      </div>

      <div className="settings-grid device-options">
        {editing === 'piano' ? (
          <div className="settings-field"><span className="select-label">键盘范围</span>
            <Segmented<string> label="键盘范围" value={String(config.keys)} onChange={(value) => updateDevice('piano', { keys: (value === 'fit' ? 'fit' : Number(value)) as KeyboardSize })}
              options={[{ value: '49', label: '49 键' }, { value: '61', label: '61 键' }, { value: '76', label: '76 键' }, { value: '88', label: '88 键' }, { value: 'fit', label: '按曲目', title: '按每首曲子的音域自动调整' }]} />
          </div>
        ) : (
          <div className="settings-field"><span className="select-label">起始音（垫 1）</span>
            <div className="stepper">
              <button className="icon-button" onClick={() => updateDevice('c16', { c16Base: config.c16Base - 12 })} aria-label="低一个八度">−8</button>
              <button className="icon-button" onClick={() => updateDevice('c16', { c16Base: config.c16Base - 1 })} aria-label="低半音">−</button>
              <output>{noteName(config.c16Base)}</output>
              <button className="icon-button" onClick={() => updateDevice('c16', { c16Base: config.c16Base + 1 })} aria-label="高半音">+</button>
              <button className="icon-button" onClick={() => updateDevice('c16', { c16Base: config.c16Base + 12 })} aria-label="高一个八度">+8</button>
            </div>
          </div>
        )}
        <div className="settings-field"><span className="select-label">移调（半音）</span>
          <div className="stepper">
            <button className="icon-button" onClick={() => updateDevice(editing, { transpose: config.transpose - 1 })} aria-label="降半音">−</button>
            <output>{config.transpose > 0 ? `+${config.transpose}` : config.transpose}</output>
            <button className="icon-button" onClick={() => updateDevice(editing, { transpose: config.transpose + 1 })} aria-label="升半音">+</button>
            {config.transpose !== 0 && <button className="text-button" onClick={() => updateDevice(editing, { transpose: 0 })}>归零</button>}
          </div>
        </div>
        <Select label="力度曲线" value={config.velocityCurve} onChange={(event) => updateDevice(editing, { velocityCurve: event.target.value as typeof config.velocityCurve })}>
          <option value="soft">轻（轻弹也响）</option><option value="normal">标准</option><option value="hard">重（要用力弹才响）</option><option value="fixed">固定力度</option>
        </Select>
        <LatencyTest kind={editing} />
      </div>

      {editing === 'c16' && (
        <div className="c16-map" aria-label="C16 垫位映射">
          {[12, 13, 14, 15, 8, 9, 10, 11, 4, 5, 6, 7, 0, 1, 2, 3].map((offset) => (
            <span key={offset} className={activeNotes.includes(config.c16Base + offset) ? 'active' : ''}><small>垫 {offset + 1}</small>{noteName(config.c16Base + offset)}</span>
          ))}
        </div>
      )}

      <div className="midi-panel">
        <div className="midi-panel-heading"><div><Cable size={21} /><span><strong>连接 MIDI</strong><small>Chrome 或 Edge · USB MIDI</small></span></div><span className={`connection-status ${midi.status}`}>{midi.status === 'connected' ? `已连接 · ${midiInputLabel(midi.selectedInput)}` : midiStatusText(midi.status, '', midi.inputs.length > 0)}</span></div>
        <MidiControls />
      </div>

      <div className="input-monitor">
        <div className="input-monitor-head"><strong>实时输入</strong><small>{activeNotes.length ? activeNotes.map(noteName).join(' · ') : '敲击当前设备、点下面的键，或用电脑键盘弹'}</small></div>
        <PianoKeys low={editing === 'c16' ? config.c16Base : low} high={editing === 'c16' ? config.c16Base + 15 : high} active={activeNotes} velocities={heldVelocity} keyWidth={editing === 'c16' ? 40 : 18} height={70} />
        <table className="input-log">
          <caption className="visually-hidden">最近 10 个输入事件</caption>
          <thead><tr><th>音名</th><th>力度</th><th>通道</th><th>来源</th><th>事件</th></tr></thead>
          <tbody>
            {inputLog.length ? inputLog.map((event) => (
              <tr key={event.id}><td>{noteName(event.note)}</td><td><i className="velocity-inline" style={{ width: `${(event.velocity / 127) * 60}px` }} />{event.velocity}</td><td>{event.channel}</td><td>{event.source === 'midi' ? 'MIDI' : '键盘'}</td><td>{event.pressed ? '按下' : '松开'}</td></tr>
            )) : <tr><td colSpan={5} className="settings-hint">还没有输入。</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  )
}

/** Play 8 clicks, tap along on the device (or the space bar); the mean offset becomes the latency compensation. */
function LatencyTest({ kind }: { kind: 'piano' | 'c16' }) {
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
    <div className="settings-field latency-test"><span className="select-label">延迟补偿：{settings.devices[kind].latencyMs} 毫秒</span>
      <div className="stepper">
        <button className="secondary-button" onClick={run} disabled={state === 'running'}><Timer size={15} />{state === 'running' ? '跟着节拍弹…' : '测一下'}</button>
        {state === 'done' && (result === null
          ? <span className="settings-hint">没测到足够的敲击，再试一次。</span>
          : <><span className="settings-hint">平均{result >= 0 ? '晚' : '早'} {Math.abs(result)} 毫秒</span><button className="text-button" onClick={() => { updateDevice(kind, { latencyMs: result }); setState('idle') }}>使用这个值</button></>)}
      </div>
      <small className="settings-hint">点「测一下」后，跟着 8 下滴答声在设备上弹任意键（或按空格），从第 3 下开始计算。</small>
    </div>
  )
}

