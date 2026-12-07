import { Cable, CheckCircle2, Piano, Settings2, Unplug } from 'lucide-react'
import { useStudio } from '../context/StudioContext'

export function DevicesPage() {
  const { device, setDevice, midi, activeNotes, playNote } = useStudio()
  return (
    <div className="devices-page page-enter">
      <header className="page-heading split-heading"><div><p className="eyebrow">MIDI 设备</p><h1>一台设备，一个清晰的画面。</h1></div><p>系统会记住两台设备的配置。<br />练习时只接收当前选中的一台。</p></header>
      <div className="device-config-grid">
        <button className={`device-config ${device === 'piano' ? 'selected' : ''}`} onClick={() => setDevice('piano')}><Piano size={29} /><span><strong>电钢琴</strong><small>61 / 76 / 88 键 MIDI 键盘</small></span>{device === 'piano' && <CheckCircle2 size={20} />}</button>
        <button className={`device-config ${device === 'c16' ? 'selected' : ''}`} onClick={() => setDevice('c16')}><Settings2 size={29} /><span><strong>TempoPAD C16</strong><small>4 × 4 打击垫 · 半音映射</small></span>{device === 'c16' && <CheckCircle2 size={20} />}</button>
      </div>
      <section className="midi-panel">
        <div className="midi-panel-heading"><div><Cable size={21} /><span><strong>连接当前设备</strong><small>Chrome 或 Edge · USB MIDI</small></span></div><span className={`connection-status ${midi.status}`}>{midi.status === 'connected' ? '访问已开启' : '尚未连接'}</span></div>
        {midi.inputs.length > 0 && <label className="midi-input-select">MIDI 输入<select value={midi.selectedId} onChange={(event) => midi.setSelectedId(event.target.value)}>{midi.inputs.map((input) => <option value={input.id} key={input.id}>{input.name || input.manufacturer || 'MIDI 设备'}</option>)}</select></label>}
        {midi.error && <p className="form-error">{midi.error}</p>}
        <div className="midi-actions">{midi.status === 'connected' ? <button className="secondary-button" onClick={midi.disconnect}><Unplug size={16} />断开</button> : <button className="primary-button" onClick={midi.connect}><Cable size={16} />允许 MIDI 并查找设备</button>}<button className="secondary-button" onClick={() => playNote(60)}>发送测试音 C4</button></div>
        <div className="midi-monitor"><span>实时输入</span><div>{activeNotes.length ? activeNotes.join(' · ') : '等待音符'}</div><small>{activeNotes.length ? `${activeNotes.length} 个音符正在发声` : '敲击当前设备，或点击上方测试音。'}</small></div>
      </section>
    </div>
  )
}
