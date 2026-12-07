import { useCallback, useEffect, useRef, useState } from 'react'

export function useMidi(onNote: (note: number, velocity: number, pressed: boolean) => void) {
  const [inputs, setInputs] = useState<MIDIInput[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [status, setStatus] = useState<'idle' | 'connected' | 'unsupported' | 'error'>('idle')
  const [error, setError] = useState('')
  const accessRef = useRef<MIDIAccess | null>(null)
  const callbackRef = useRef(onNote)
  useEffect(() => { callbackRef.current = onNote }, [onNote])

  const refreshInputs = useCallback(() => {
    const next = Array.from(accessRef.current?.inputs.values() ?? [])
    setInputs(next)
    setSelectedId((current) => current || next[0]?.id || '')
  }, [])

  useEffect(() => {
    const access = accessRef.current
    if (!access) return
    access.inputs.forEach((input) => {
      input.onmidimessage = input.id === selectedId ? (event) => {
        if (!event.data) return
        const [command, note, velocity] = event.data
        const type = command & 0xf0
        if (type === 0x90 || type === 0x80) callbackRef.current(note, velocity, type === 0x90 && velocity > 0)
      } : null
    })
  }, [selectedId, inputs])

  const connect = useCallback(async () => {
    setError('')
    if (!navigator.requestMIDIAccess) {
      setStatus('unsupported')
      setError('请使用 Chrome 或 Edge，或先用屏幕乐器练习。')
      return
    }
    try {
      const access = await navigator.requestMIDIAccess()
      accessRef.current = access
      access.onstatechange = refreshInputs
      refreshInputs()
      setStatus('connected')
    } catch {
      setStatus('error')
      setError('浏览器没有开放 MIDI 权限。可以在网站设置中重新允许。')
    }
  }, [refreshInputs])

  const disconnect = useCallback(() => {
    accessRef.current?.inputs.forEach((input) => { input.onmidimessage = null })
    accessRef.current = null
    setInputs([])
    setSelectedId('')
    setStatus('idle')
  }, [])

  useEffect(() => () => {
    accessRef.current?.inputs.forEach((input) => { input.onmidimessage = null })
  }, [])

  return { inputs, selectedId, setSelectedId, status, error, connect, disconnect }
}
