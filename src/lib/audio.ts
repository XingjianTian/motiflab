let context: AudioContext | undefined
let master: GainNode | undefined
let volume = 0.35

function ensureAudio() {
  if (!context) {
    context = new AudioContext()
    master = context.createGain()
    master.gain.value = volume
    master.connect(context.destination)
  }
  if (context.state === 'suspended') void context.resume()
  return { context, master: master! }
}

export function setMasterVolume(value: number) {
  volume = value
  if (context && master) master.gain.setTargetAtTime(value, context.currentTime, 0.02)
}

export function playTone(note: number, velocity = 0.75, duration = 0.42) {
  const { context: audio, master: output } = ensureAudio()
  const now = audio.currentTime
  const gain = audio.createGain()
  const filter = audio.createBiquadFilter()
  const fundamental = 440 * 2 ** ((note - 69) / 12)

  filter.type = 'lowpass'
  filter.frequency.setValueAtTime(2600, now)
  filter.frequency.exponentialRampToValueAtTime(900, now + duration)
  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.exponentialRampToValueAtTime(Math.max(0.015, velocity * 0.22), now + 0.012)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
  filter.connect(gain)
  gain.connect(output)

  const oscillators = [1, 2].map((ratio, index) => {
    const oscillator = audio.createOscillator()
    oscillator.type = index === 0 ? 'triangle' : 'sine'
    oscillator.frequency.value = fundamental * ratio
    const partial = audio.createGain()
    partial.gain.value = index === 0 ? 0.8 : 0.16
    oscillator.connect(partial)
    partial.connect(filter)
    oscillator.start(now)
    oscillator.stop(now + duration + 0.03)
    return oscillator
  })

  return () => oscillators.forEach((oscillator) => {
    try { oscillator.stop() } catch { /* already stopped */ }
  })
}

export function playClick(accent = false) {
  const { context: audio, master: output } = ensureAudio()
  const oscillator = audio.createOscillator()
  const gain = audio.createGain()
  oscillator.frequency.value = accent ? 1320 : 880
  gain.gain.setValueAtTime(0.08, audio.currentTime)
  gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.055)
  oscillator.connect(gain)
  gain.connect(output)
  oscillator.start()
  oscillator.stop(audio.currentTime + 0.06)
}
