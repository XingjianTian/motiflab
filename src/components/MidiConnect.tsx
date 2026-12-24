import { useEffect, useId, useRef, useState } from 'react'
import { Cable, ChevronDown, RotateCw, Unplug } from 'lucide-react'
import { useStudio } from '../context/StudioContext'
import { show, useMessages } from '../i18n'
import { Rich } from '../i18n/Rich'
import { midiInputLabel, midiStatusText } from '../hooks/useMidi'

/** MIDI input select, connect / disconnect, test tone and hints. Shared by the top bar popover and the devices page. */
export function MidiControls({ compact = false }: { compact?: boolean }) {
  const m = useMessages()
  const { midi, playNote } = useStudio()
  const selectId = useId()
  const hasAccess = midi.status === 'connected' || midi.status === 'waiting'
  const hint = midi.status === 'waiting'
    ? (midi.inputs.length
      ? m.midi.chooseInput
      : midi.rememberedName ? m.midi.noInputRemembered(midi.rememberedName) : m.midi.noInput)
    : ''
  return (
    <div className={`midi-controls ${compact ? 'compact' : ''}`}>
      {midi.inputs.length > 0 && (
        <label className="midi-input-select" htmlFor={selectId}>{m.midi.input}
          <select id={selectId} value={midi.selectedId} onChange={(event) => midi.setSelectedId(event.target.value)}>
            {!midi.selectedInput && <option value="">{m.midi.chooseOption}</option>}
            {midi.inputs.map((input) => <option value={input.id} key={input.id}>{midiInputLabel(m, input)}</option>)}
          </select>
        </label>
      )}
      {midi.error && <p className={midi.status === 'unsupported' ? 'midi-hint' : 'form-error'}>{show(m, midi.error)}</p>}
      {midi.denied && (
        <ol className="midi-steps" aria-label={m.midi.steps}>
          <li><Rich text={m.midi.step1} /></li>
          <li><Rich text={m.midi.step2} /></li>
          <li><Rich text={m.midi.step3} /></li>
        </ol>
      )}
      {hint && <p className="midi-hint">{hint}</p>}
      <div className="midi-actions">
        {hasAccess
          ? <button className="secondary-button" onClick={midi.disconnect}><Unplug size={16} />{m.midi.disconnect}</button>
          : midi.supported && (
            <button className="primary-button" onClick={() => { void midi.connect() }} disabled={midi.status === 'connecting'}>
              {midi.status === 'error' ? <RotateCw size={16} /> : <Cable size={16} />}
              {midi.denied ? m.midi.allowedRetry : midi.status === 'error' ? m.common.retry : compact ? m.midi.connect : m.midi.allowAndFind}
            </button>
          )}
        <button className="secondary-button" onClick={() => playNote(60)} title={m.midi.testToneTitle}>{m.midi.testTone}</button>
      </div>
    </div>
  )
}

/** Compact top bar button: one click connects, otherwise opens a small popover. */
export function MidiConnect() {
  const m = useMessages()
  const { midi } = useStudio()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const popoverId = useId()
  const deviceName = midiInputLabel(m, midi.selectedInput)
  const label = midiStatusText(m, midi.status, deviceName, midi.inputs.length > 0)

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
        aria-label={m.midi.buttonLabel(label)}
        title={midi.status === 'connected' ? m.midi.buttonConnected(deviceName) : m.midi.device}
      >
        <span className="midi-dot" aria-hidden="true" />
        <span className="midi-connect-label">{label}</span>
        <ChevronDown size={14} className="midi-connect-chevron" aria-hidden="true" />
      </button>
      {open && (
        <div className="midi-popover" id={popoverId} role="dialog" aria-label={m.midi.dialog}>
          <div className="midi-popover-head">
            <strong>{m.midi.device}</strong>
            <span className={`connection-status ${midi.status}`}>{midi.status === 'connected' ? m.midi.connected : label}</span>
          </div>
          <MidiControls compact />
        </div>
      )}
    </div>
  )
}
