import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { tx, type Messages, type Text } from '../i18n'

export type MidiStatus =
  | 'idle' // no MIDI access requested yet
  | 'connecting' // waiting for the browser's permission answer
  | 'waiting' // access granted, but the chosen input is not plugged in
  | 'connected' // access granted and an input is delivering notes
  | 'unsupported' // browser has no Web MIDI
  | 'error' // permission denied or request failed

type RememberedInput = { id: string; name: string; auto: boolean }

const STORAGE_KEY = 'motiflab-midi-input'

function readRemembered(): RememberedInput | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const value = JSON.parse(raw) as Partial<RememberedInput>
    if (typeof value.id !== 'string' || typeof value.name !== 'string') return null
    return { id: value.id, name: value.name, auto: value.auto !== false }
  } catch { return null }
}

function writeRemembered(value: RememberedInput | null) {
  try {
    if (value) localStorage.setItem(STORAGE_KEY, JSON.stringify(value))
    else localStorage.removeItem(STORAGE_KEY)
  } catch { /* storage blocked: the choice simply is not remembered */ }
}

export function midiInputLabel(m: Messages, input: MIDIInput | undefined) {
  return input?.name || input?.manufacturer || m.midi.device
}

export function midiStatusText(m: Messages, status: MidiStatus, deviceName: string, hasInputs = false) {
  switch (status) {
    case 'connected': return deviceName
    case 'connecting': return m.midi.connecting
    case 'waiting': return hasInputs ? m.midi.chooseDevice : m.midi.waiting
    case 'unsupported': return m.midi.unsupported
    case 'error': return m.midi.denied
    default: return m.midi.idle
  }
}

const UNSUPPORTED_MESSAGE = tx((m) => m.midi.unsupportedMessage)

function findRemembered(inputs: MIDIInput[], remembered: RememberedInput | null) {
  if (!remembered) return undefined
  return inputs.find((input) => input.id === remembered.id)
    ?? inputs.find((input) => remembered.name !== '' && input.name === remembered.name)
}

export function useMidi(onNote: (note: number, velocity: number, pressed: boolean, channel: number) => void) {
  const supported = typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function'
  const [inputs, setInputs] = useState<MIDIInput[]>([])
  const [selectedId, setSelectedIdState] = useState('')
  const [hasAccess, setHasAccess] = useState(false)
  const [phase, setPhase] = useState<'idle' | 'connecting' | 'error'>('idle')
  const [error, setError] = useState<Text>('')
  /** the browser refused permission (as opposed to another failure) */
  const [denied, setDenied] = useState(false)
  const [remembered, setRemembered] = useState<RememberedInput | null>(readRemembered)
  const accessRef = useRef<MIDIAccess | null>(null)
  const callbackRef = useRef(onNote)
  const rememberedRef = useRef(remembered)
  useEffect(() => { callbackRef.current = onNote }, [onNote])
  useEffect(() => { rememberedRef.current = remembered }, [remembered])

  const remember = useCallback((value: RememberedInput | null) => {
    rememberedRef.current = value
    setRemembered(value)
    writeRemembered(value)
  }, [])

  const refreshInputs = useCallback(() => {
    const access = accessRef.current
    const next = Array.from(access?.inputs.values() ?? []).filter((input) => input.state !== 'disconnected')
    setInputs(next)
    setSelectedIdState((current) => {
      if (current && next.some((input) => input.id === current)) return current
      // a remembered device that was just plugged in (or present at load) takes over
      const match = findRemembered(next, rememberedRef.current)
      if (match) return match.id
      if (current) return current // keep the choice while the device is unplugged
      return next.length === 1 ? next[0].id : ''
    })
  }, [])

  // route note messages from the selected input only
  useEffect(() => {
    const access = accessRef.current
    if (!access) return
    access.inputs.forEach((input) => {
      input.onmidimessage = input.id === selectedId ? (event) => {
        if (!event.data) return
        const [command, note, velocity] = event.data
        const type = command & 0xf0
        if (type === 0x90 || type === 0x80) callbackRef.current(note, velocity, type === 0x90 && velocity > 0, (command & 0x0f) + 1)
      } : null
    })
  }, [selectedId, inputs])

  const requestAccess = useCallback(async () => {
    if (!supported) return null
    if (accessRef.current) return accessRef.current
    setPhase('connecting')
    setDenied(false)
    try {
      const access = await navigator.requestMIDIAccess()
      accessRef.current = access
      access.onstatechange = refreshInputs
      setHasAccess(true)
      setPhase('idle')
      refreshInputs()
      return access
    } catch (cause) {
      setPhase('error')
      const refused = cause instanceof DOMException && (cause.name === 'SecurityError' || cause.name === 'NotAllowedError')
      setDenied(refused)
      setError(tx((m) => (refused ? m.midi.refused : m.midi.openFailed(cause instanceof Error ? cause.message : m.midi.unknownError))))
      return null
    }
  }, [supported, refreshInputs])

  /**
   * Ask for MIDI access and pick an input. Resolves true when an input is
   * connected (one device, or the remembered one), false when the user still
   * needs to choose or access failed.
   */
  const connect = useCallback(async () => {
    setError('')
    if (!supported) { setError(UNSUPPORTED_MESSAGE); return false }
    const access = await requestAccess()
    if (!access) return false
    const available = Array.from(access.inputs.values()).filter((input) => input.state !== 'disconnected')
    const pick = findRemembered(available, rememberedRef.current) ?? (available.length === 1 ? available[0] : undefined)
    if (!pick) return false
    setSelectedIdState(pick.id)
    remember({ id: pick.id, name: pick.name ?? '', auto: true })
    return true
  }, [supported, requestAccess, remember])

  const setSelectedId = useCallback((id: string) => {
    setSelectedIdState(id)
    const input = accessRef.current?.inputs.get(id)
    if (input) remember({ id, name: input.name ?? '', auto: true })
  }, [remember])

  const disconnect = useCallback(() => {
    accessRef.current?.inputs.forEach((input) => { input.onmidimessage = null })
    if (accessRef.current) accessRef.current.onstatechange = null
    accessRef.current = null
    setHasAccess(false)
    setInputs([])
    setSelectedIdState('')
    setPhase('idle')
    setError('')
    // keep the device name for one-click reconnect, but stop reconnecting on load
    const current = rememberedRef.current
    if (current) remember({ ...current, auto: false })
  }, [remember])

  // Reconnect silently on load when the browser already granted MIDI access.
  useEffect(() => {
    if (!supported || !rememberedRef.current?.auto) return
    let cancelled = false
    const permissions = navigator.permissions
    if (!permissions?.query) return
    permissions.query({ name: 'midi' as PermissionName })
      .then((result) => { if (!cancelled && result.state === 'granted') void requestAccess() })
      .catch(() => { /* permission query unsupported: wait for a click */ })
    return () => { cancelled = true }
  }, [supported, requestAccess])

  useEffect(() => () => {
    accessRef.current?.inputs.forEach((input) => { input.onmidimessage = null })
  }, [])

  const selectedInput = inputs.find((input) => input.id === selectedId)
  const status: MidiStatus = !supported ? 'unsupported'
    : phase === 'connecting' ? 'connecting'
      : phase === 'error' ? 'error'
        : !hasAccess ? 'idle'
          : selectedInput ? 'connected' : 'waiting'

  return useMemo(() => ({
    supported, inputs, selectedId, setSelectedId, selectedInput, status,
    error: error || (supported ? '' : UNSUPPORTED_MESSAGE),
    denied: status === 'error' && denied,
    rememberedName: remembered?.name ?? '', connect, disconnect,
  }), [supported, inputs, selectedId, setSelectedId, selectedInput, status, error, denied, remembered, connect, disconnect])
}
