let context: AudioContext | undefined
let master: GainNode | undefined
let volume = 0.35

/*
 * Piano samples rendered from MuseScore's bundled soundfont
 * (scripts/render_piano_samples.py): one every minor third from A0 to C8,
 * pitch-shifted at most 1.5 semitones to cover the notes in between.
 */
const SAMPLE_NOTES = Array.from({ length: 30 }, (_, index) => 21 + index * 3)
const samples = new Map<number, AudioBuffer>()
let samplesLoading: Promise<void> | undefined

function createContext() {
  if (!context) {
    context = new AudioContext()
    master = context.createGain()
    master.gain.value = volume
    master.connect(context.destination)
  }
  return context
}

function ensureAudio() {
  const audio = createContext()
  if (audio.state === 'suspended') void audio.resume()
  void preloadPiano()
  return { context: audio, master: master! }
}

/** Fetch and decode the piano samples once; until they arrive notes use the synth voice. */
export function preloadPiano() {
  if (samplesLoading) return samplesLoading
  const audio = createContext()
  samplesLoading = Promise.all(SAMPLE_NOTES.map(async (note) => {
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}samples/piano/${note}.mp3`)
      if (!response.ok) return
      samples.set(note, await audio.decodeAudioData(await response.arrayBuffer()))
    } catch { /* missing sample: that range falls back to the synth voice */ }
  })).then(() => undefined)
  return samplesLoading
}

function nearestSample(note: number) {
  const index = Math.max(0, Math.min(SAMPLE_NOTES.length - 1, Math.round((note - 21) / 3)))
  const sampleNote = SAMPLE_NOTES[index]
  const buffer = samples.get(sampleNote)
  return buffer ? { sampleNote, buffer } : undefined
}

function playSample(audio: AudioContext, output: GainNode, note: number, velocity: number, duration: number, now: number) {
  const sample = nearestSample(note)
  if (!sample) return undefined
  const source = audio.createBufferSource()
  const gain = audio.createGain()
  source.buffer = sample.buffer
  source.playbackRate.value = 2 ** ((note - sample.sampleNote) / 12)
  const level = 0.2 + velocity * 0.9
  gain.gain.setValueAtTime(level, now)
  // key released: let the damper bring the string down quickly but not abruptly
  gain.gain.setTargetAtTime(0, now + duration, 0.09)
  source.connect(gain)
  gain.connect(output)
  source.start(now)
  source.stop(now + duration + 0.6)
  return () => {
    try {
      gain.gain.cancelScheduledValues(audio.currentTime)
      gain.gain.setTargetAtTime(0, audio.currentTime, 0.03)
      source.stop(audio.currentTime + 0.15)
    } catch { /* already stopped */ }
  }
}

export function setMasterVolume(value: number) {
  volume = value
  if (context && master) master.gain.setTargetAtTime(value, context.currentTime, 0.02)
}

/** Current audio clock in seconds (starts the audio context if needed). */
export function audioTime() {
  return ensureAudio().context.currentTime
}

export function playTone(note: number, velocity = 0.75, duration = 0.42, when?: number) {
  const { context: audio, master: output } = ensureAudio()
  const now = Math.max(when ?? 0, audio.currentTime)
  const stopSample = playSample(audio, output, note, velocity, duration, now)
  if (stopSample) return stopSample

  // synth fallback while samples load (or if they are unavailable)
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

let clickVolume = 0.6
/** Metronome loudness, 0–1 (settings). */
export function setClickVolume(value: number) { clickVolume = Math.min(1, Math.max(0, value)) }

export function playClick(accent = false, when?: number) {
  if (clickVolume <= 0) return
  const { context: audio, master: output } = ensureAudio()
  const start = Math.max(when ?? 0, audio.currentTime)
  const oscillator = audio.createOscillator()
  const gain = audio.createGain()
  oscillator.frequency.value = accent ? 1320 : 880
  gain.gain.setValueAtTime(Math.max(0.0002, 0.14 * clickVolume), start)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.055)
  oscillator.connect(gain)
  gain.connect(output)
  oscillator.start(start)
  oscillator.stop(start + 0.06)
}

let noiseBuffer: AudioBuffer | null = null
/** Small synthesized drum kit for the studio: kick, snare, closed hi-hat. */
export function playDrum(kind: 'kick' | 'snare' | 'hat', velocity = 0.8, when?: number) {
  const { context: audio, master: output } = ensureAudio()
  const start = Math.max(when ?? 0, audio.currentTime)
  const gain = audio.createGain()
  gain.connect(output)
  if (kind === 'kick') {
    const oscillator = audio.createOscillator()
    oscillator.frequency.setValueAtTime(140, start)
    oscillator.frequency.exponentialRampToValueAtTime(45, start + 0.12)
    gain.gain.setValueAtTime(0.9 * velocity, start)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.3)
    oscillator.connect(gain)
    oscillator.start(start)
    oscillator.stop(start + 0.32)
    return
  }
  if (!noiseBuffer || noiseBuffer.sampleRate !== audio.sampleRate) {
    noiseBuffer = audio.createBuffer(1, audio.sampleRate * 0.3, audio.sampleRate)
    const data = noiseBuffer.getChannelData(0)
    for (let index = 0; index < data.length; index += 1) data[index] = Math.random() * 2 - 1
  }
  const source = audio.createBufferSource()
  source.buffer = noiseBuffer
  const filter = audio.createBiquadFilter()
  filter.type = kind === 'hat' ? 'highpass' : 'bandpass'
  filter.frequency.value = kind === 'hat' ? 7000 : 1800
  const length = kind === 'hat' ? 0.05 : 0.18
  gain.gain.setValueAtTime((kind === 'hat' ? 0.25 : 0.6) * velocity, start)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length)
  source.connect(filter)
  filter.connect(gain)
  source.start(start)
  source.stop(start + length + 0.02)
}
