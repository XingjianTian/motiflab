import { useEffect, useId, useRef, useState } from 'react'
import { Cable, ChevronDown, RotateCw, Unplug } from 'lucide-react'
import { useStudio } from '../context/StudioContext'
import { midiInputLabel, midiStatusText } from '../hooks/useMidi'

/** MIDI input select, connect / disconnect, test tone and hints. Shared by the top bar popover and the devices page. */
export function MidiControls({ compact = false }: { compact?: boolean }) {
  const { midi, playNote } = useStudio()
  const selectId = useId()
  const hasAccess = midi.status === 'connected' || midi.status === 'waiting'
  const hint = midi.status === 'waiting'
    ? (midi.inputs.length
      ? '选择一个 MIDI 输入。'
      : `没有找到 MIDI 输入。${midi.rememberedName ? `插上「${midi.rememberedName}」后会自动连接。` : '插上设备后会自动出现。'}`)
    : ''
  return (
    <div className={`midi-controls ${compact ? 'compact' : ''}`}>
      {midi.inputs.length > 0 && (
        <label className="midi-input-select" htmlFor={selectId}>MIDI 输入
          <select id={selectId} value={midi.selectedId} onChange={(event) => midi.setSelectedId(event.target.value)}>
            {!midi.selectedInput && <option value="">选择设备…</option>}
            {midi.inputs.map((input) => <option value={input.id} key={input.id}>{midiInputLabel(input)}</option>)}
          </select>
        </label>
      )}
      {midi.error && <p className={midi.status === 'unsupported' ? 'midi-hint' : 'form-error'}>{midi.error}</p>}
      {midi.denied && (
        <ol className="midi-steps" aria-label="重新允许 MIDI 的步骤">
          <li>点地址栏左侧的 <strong>🔒</strong>（或「网站信息」图标）。</li>
          <li>打开 <strong>网站设置</strong>，找到 <strong>MIDI 设备</strong>（或「MIDI 设备控制和重新编程」）。</li>
          <li>改为 <strong>允许</strong>，然后回到这里点「我已允许，重试」。如果仍然失败，刷新页面。</li>
        </ol>
      )}
      {hint && <p className="midi-hint">{hint}</p>}
      <div className="midi-actions">
        {hasAccess
          ? <button className="secondary-button" onClick={midi.disconnect}><Unplug size={16} />断开</button>
          : midi.supported && (
            <button className="primary-button" onClick={() => { void midi.connect() }} disabled={midi.status === 'connecting'}>
              {midi.status === 'error' ? <RotateCw size={16} /> : <Cable size={16} />}
              {midi.denied ? '我已允许，重试' : midi.status === 'error' ? '重试' : compact ? '连接' : '允许 MIDI 并查找设备'}
            </button>
          )}
        <button className="secondary-button" onClick={() => playNote(60)} title="在这台电脑上播放 C4，不会发送到 MIDI 设备">播放测试音</button>
      </div>
    </div>
  )
}

/** Compact top bar button: one click connects, otherwise opens a small popover. */
export function MidiConnect() {
  const { midi } = useStudio()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const popoverId = useId()
  const deviceName = midiInputLabel(midi.selectedInput)
  const label = midiStatusText(midi.status, deviceName, midi.inputs.length > 0)

  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const onClick = async () => {
    if (open) { setOpen(false); return }
    if (midi.status === 'idle' || midi.status === 'error') {
      const connected = await midi.connect()
      if (connected) return
    }
    setOpen(true)
  }

  return (
    <div className="midi-connect" ref={rootRef}>
      <button
        className={`midi-connect-button ${midi.status}`}
        onClick={() => { void onClick() }}
        aria-expanded={open}
        aria-controls={popoverId}
        aria-label={`MIDI 设备：${label}`}
        title={midi.status === 'connected' ? `MIDI 已连接：${deviceName}` : 'MIDI 设备'}
      >
        <span className="midi-dot" aria-hidden="true" />
        <span className="midi-connect-label">{label}</span>
        <ChevronDown size={14} className="midi-connect-chevron" aria-hidden="true" />
      </button>
      {open && (
        <div className="midi-popover" id={popoverId} role="dialog" aria-label="连接 MIDI 设备">
          <div className="midi-popover-head">
            <strong>MIDI 设备</strong>
            <span className={`connection-status ${midi.status}`}>{midi.status === 'connected' ? '已连接' : label}</span>
          </div>
          <MidiControls compact />
        </div>
      )}
    </div>
  )
}
