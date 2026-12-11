import { noteName, type PracticeStep, type ScoreNote, type Song } from '../types'
import { detectChord, jianpuOf, pitchName } from './chordDetect'

/** Music theory for the theory page: keys, scales, diatonic chords, progressions, intervals. */

export type KeyMode = 'major' | 'minor'
export type MusicKey = { tonic: number; mode: KeyMode }

const SHARP_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
const FLAT_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B']
/** Keys that are written with flats */
const FLAT_MAJORS = new Set([5, 10, 3, 8, 1, 6])
const FLAT_MINORS = new Set([2, 7, 0, 5, 10, 3])

export const usesFlats = (key: MusicKey) => (key.mode === 'major' ? FLAT_MAJORS : FLAT_MINORS).has(((key.tonic % 12) + 12) % 12)
export const spellPc = (pc: number, key?: MusicKey) => (key && usesFlats(key) ? FLAT_NAMES : SHARP_NAMES)[((pc % 12) + 12) % 12]
export const keyName = (key: MusicKey) => `${spellPc(key.tonic, key)} ${key.mode === 'major' ? '大调' : '小调'}`

export type ScaleKind = 'major' | 'dorian' | 'phrygian' | 'lydian' | 'mixolydian' | 'minor' | 'locrian' | 'harmonic' | 'melodic' | 'pentatonic' | 'minorPentatonic' | 'blues'
export const SCALES: Record<ScaleKind, { name: string; steps: number[]; note: string }> = {
  major: { name: '大调（伊奥尼亚）', steps: [0, 2, 4, 5, 7, 9, 11], note: '全全半全全全半，明亮稳定。' },
  dorian: { name: '多利亚', steps: [0, 2, 3, 5, 7, 9, 10], note: '小调色彩，但第 6 级是大六度，常见于爵士和放克。' },
  phrygian: { name: '弗里几亚', steps: [0, 1, 3, 5, 7, 8, 10], note: '第 2 级是小二度，带西班牙、弗拉门戈的味道。' },
  lydian: { name: '利底亚', steps: [0, 2, 4, 6, 7, 9, 11], note: '升高的第 4 级，梦幻、漂浮，电影配乐常用。' },
  mixolydian: { name: '混合利底亚', steps: [0, 2, 4, 5, 7, 9, 10], note: '大调降低第 7 级，摇滚和布鲁斯的感觉。' },
  minor: { name: '自然小调（爱奥利亚）', steps: [0, 2, 3, 5, 7, 8, 10], note: '全半全全半全全，柔和、忧郁。' },
  locrian: { name: '洛克里亚', steps: [0, 1, 3, 5, 6, 8, 10], note: '主和弦是减三和弦，很不稳定，较少单独使用。' },
  harmonic: { name: '和声小调', steps: [0, 2, 3, 5, 7, 8, 11], note: '升高第 7 级，有了导音，V 成为大和弦。' },
  melodic: { name: '旋律小调（上行）', steps: [0, 2, 3, 5, 7, 9, 11], note: '升高第 6、7 级，上行更顺。' },
  pentatonic: { name: '大调五声', steps: [0, 2, 4, 7, 9], note: '宫商角徵羽，没有半音，怎么弹都好听。' },
  minorPentatonic: { name: '小调五声', steps: [0, 3, 5, 7, 10], note: '即兴最常用的音阶。' },
  blues: { name: '布鲁斯', steps: [0, 3, 5, 6, 7, 10], note: '小调五声加降 5 级（蓝调音）。' },
}

/** Scale notes from a tonic near C4, plus the octave. */
export function scaleNotes(tonic: number, kind: ScaleKind, base = 60) {
  const root = base + (((tonic % 12) + 12) % 12)
  return [...SCALES[kind].steps.map((step) => root + step), root + 12]
}

type Quality = { suffix: string; name: string; roman: (numeral: string) => string; intervals: number[] }
const TRIAD: Record<string, Quality> = {
  '0,4,7': { suffix: '', name: '大三和弦', roman: (n) => n, intervals: [0, 4, 7] },
  '0,3,7': { suffix: 'm', name: '小三和弦', roman: (n) => n.toLowerCase(), intervals: [0, 3, 7] },
  '0,3,6': { suffix: 'dim', name: '减三和弦', roman: (n) => `${n.toLowerCase()}°`, intervals: [0, 3, 6] },
  '0,4,8': { suffix: 'aug', name: '增三和弦', roman: (n) => `${n}+`, intervals: [0, 4, 8] },
}
const SEVENTH: Record<string, string> = { '0,4,7,11': 'maj7', '0,4,7,10': '7', '0,3,7,10': 'm7', '0,3,6,10': 'm7♭5', '0,3,7,11': 'mMaj7', '0,3,6,9': 'dim7', '0,4,8,11': 'augMaj7' }
const NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII']

export type DiatonicChord = { degree: number; roman: string; name: string; quality: string; notes: number[]; seventh: string; seventhNotes: number[] }

/** The seven chords built on each degree of a major or natural-minor key (triads and sevenths). */
export function diatonicChords(key: MusicKey, base = 60): DiatonicChord[] {
  const steps = SCALES[key.mode === 'major' ? 'major' : 'minor'].steps
  const root = ((key.tonic % 12) + 12) % 12
  return steps.map((_, degree) => {
    const pick = (offset: number) => {
      const index = degree + offset
      return steps[index % 7] + 12 * Math.floor(index / 7)
    }
    const tones = [0, 2, 4, 6].map(pick)
    const intervals = tones.map((tone) => tone - tones[0])
    const triad = TRIAD[intervals.slice(0, 3).join(',')]
    const seventhSuffix = SEVENTH[intervals.join(',')] ?? ''
    const chordRoot = (root + tones[0]) % 12
    const notes = tones.slice(0, 3).map((tone) => base + root + tone)
    return {
      degree: degree + 1,
      roman: triad.roman(NUMERALS[degree]),
      name: `${spellPc(chordRoot, key)}${triad.suffix}`,
      quality: triad.name,
      notes,
      seventh: `${spellPc(chordRoot, key)}${seventhSuffix}`,
      seventhNotes: tones.map((tone) => base + root + tone),
    }
  })
}

const qualityOfSymbol = (symbol: string) => (symbol.includes('dim') || symbol.includes('♭5') ? 'dim'
  : symbol.includes('aug') ? 'aug'
    : /^[A-G][♯♭#b]?m(?!aj|Maj)/.test(symbol) ? 'minor' : 'major')
const qualityOfName: Record<string, string> = { 大三和弦: 'major', 小三和弦: 'minor', 减三和弦: 'dim', 增三和弦: 'aug' }

/** Roman-numeral degree of a detected chord in a key ("V", "ii", "♭VII"), whether it belongs to the key, and its function. */
export function degreeOf(chordRoot: number, symbol: string, key: MusicKey) {
  const interval = (((chordRoot - key.tonic) % 12) + 12) % 12
  const scale = SCALES[key.mode === 'major' ? 'major' : 'minor'].steps
  const index = scale.indexOf(interval)
  const quality = qualityOfSymbol(symbol)
  let numeral = index >= 0 ? NUMERALS[index] : (() => {
    const above = scale.indexOf((interval + 1) % 12)
    return above >= 0 ? `♭${NUMERALS[above]}` : `♯${NUMERALS[scale.indexOf((interval + 11) % 12)]}`
  })()
  if (quality === 'minor' || quality === 'dim') numeral = numeral.toLowerCase()
  if (quality === 'dim') numeral += '°'
  if (quality === 'aug') numeral += '+'
  const expected = index >= 0 ? diatonicChords(key)[index] : null
  const diatonic = Boolean(expected && qualityOfName[expected.quality] === quality)
  const fn = !diatonic ? '调外' : index === 0 ? '主' : index === 4 ? '属' : index === 3 ? '下属' : index === 6 ? '导' : '副'
  return { roman: numeral, diatonic, function: fn }
}

/** The 12 keys around the circle of fifths (C at the top, sharps clockwise). */
export const CIRCLE = Array.from({ length: 12 }, (_, step) => {
  const major = (step * 7) % 12
  const minor = (major + 9) % 12
  const accidentals = step <= 6 ? step : step - 12
  return { major, minor, accidentals }
})

export const accidentalLabel = (count: number) => (count === 0 ? '无升降号' : count > 0 ? `${count} 个升号` : `${-count} 个降号`)

export const INTERVAL_NAMES = ['纯一度', '小二度', '大二度', '小三度', '大三度', '纯四度', '三全音', '纯五度', '小六度', '大六度', '小七度', '大七度', '纯八度']
export const INTERVAL_SONGS: Record<number, string> = {
  1: '《大白鲨》主题', 2: '《生日快乐》开头两音', 3: '《绿袖子》开头', 4: '《欢乐颂》第 1–3 音', 5: '《婚礼进行曲》开头',
  6: '《辛普森一家》开头', 7: '《小星星》开头', 8: '《爱的故事》', 9: '《我的太阳》开头', 10: '《星际迷航》主题', 11: '《Take On Me》副歌', 12: '《彩虹之上》开头',
}

export type Progression = { id: string; name: string; numerals: string[]; note: string }
export const PROGRESSIONS: Progression[] = [
  { id: 'pop', name: '流行万能进行', numerals: ['I', 'V', 'vi', 'IV'], note: '无数流行歌的副歌都是它。' },
  { id: 'fifties', name: '五十年代进行', numerals: ['I', 'vi', 'IV', 'V'], note: '老式情歌与 doo-wop。' },
  { id: 'sad', name: '小调感伤进行', numerals: ['vi', 'IV', 'I', 'V'], note: '从关系小调开始，更感伤。' },
  { id: 'jazz', name: '爵士 ii–V–I', numerals: ['ii', 'V', 'I', 'I'], note: '爵士乐最核心的终止。' },
  { id: 'canon', name: '卡农进行', numerals: ['I', 'V', 'vi', 'iii', 'IV', 'I', 'IV', 'V'], note: '帕赫贝尔《卡农》，也叫「大三和弦下行」。' },
  { id: 'blues', name: '12 小节布鲁斯', numerals: ['I', 'I', 'I', 'I', 'IV', 'IV', 'I', 'I', 'V', 'IV', 'I', 'V'], note: '布鲁斯与早期摇滚的骨架。' },
]

/** Chords of a progression in a major key (numerals map onto the diatonic triads). */
export function progressionChords(progression: Progression, tonic: number) {
  const chords = diatonicChords({ tonic, mode: 'major' }, 48)
  return progression.numerals.map((numeral) => {
    const degree = NUMERALS.indexOf(numeral.replace('°', '').toUpperCase())
    return chords[degree]
  })
}

/** A practice song for a progression: left-hand triad, right-hand chord tone on top, one bar per chord. */
export function progressionSong(progression: Progression, tonic: number): Song {
  const key: MusicKey = { tonic, mode: 'major' }
  const chords = progressionChords(progression, tonic)
  const score: ScoreNote[] = []
  const steps: PracticeStep[] = chords.map((chord, index) => {
    const beat = index * 4
    const top = chord.notes[0] + 12
    chord.notes.forEach((midi) => score.push({ beat, duration: 4, midi, hand: 'left' }))
    score.push({ beat, duration: 4, midi: top + 12, hand: 'right', melody: true })
    return { id: `pg-${index}`, notes: [...chord.notes, top + 12], label: chord.name, numeral: progression.numerals[index], beat, duration: 4, hand: 'both', chord: chord.name }
  })
  return {
    id: `theory-${progression.id}-${tonic}`,
    title: `${progression.name} ${progression.numerals.join('–')}（${keyName(key)}）`,
    artist: '乐理 · 和弦进行',
    key: keyName(key),
    jianpuKey: `1 = ${spellPc(tonic, key)}`,
    bpm: 72,
    meter: 4,
    level: '和弦进行',
    difficulty: 2,
    source: 'midi',
    tags: ['乐理', '和弦进行'],
    steps,
    score,
  }
}

/** Chord symbols used in a song with how often each appears (from chord marks, else detected from the notes). */
export function songChords(song: Song) {
  const counts = new Map<string, { count: number; notes: number[] }>()
  song.steps.forEach((step) => {
    const symbol = step.chord ?? (step.notes.length >= 3 ? detectChord(step.notes)?.name : undefined)
    if (!symbol) return
    const entry = counts.get(symbol) ?? { count: 0, notes: step.notes }
    entry.count += 1
    counts.set(symbol, entry)
  })
  return Array.from(counts.entries()).sort((a, b) => b[1].count - a[1].count).map(([symbol, entry]) => ({ symbol, ...entry }))
}

/** Key of a song as a MusicKey, from labels like "G 大调" / "E 小调". */
export function songKey(song: Song): MusicKey | null {
  const match = /^\s*([A-G])\s*([#♯b♭]?)\s*(大调|小调)/.exec(song.key)
  if (!match) return null
  const letters: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
  const accidental = match[2] === '#' || match[2] === '♯' ? 1 : match[2] ? -1 : 0
  return { tonic: (letters[match[1]] + accidental + 12) % 12, mode: match[3] === '小调' ? 'minor' : 'major' }
}

export const describeNotes = (notes: number[], key?: MusicKey) => notes.map((note) => `${spellPc(note % 12, key)}${Math.floor(note / 12) - 1}`).join(' ')
export const jianpuInKey = (note: number, key: MusicKey) => jianpuOf(note, key.mode === 'major' ? key.tonic : (key.tonic + 3) % 12)
export { noteName, pitchName }

/* ---- ear training ---- */

export type EarQuestion = { notes: number[]; answer: string; options: string[]; harmonic: boolean }
export const CHORD_QUALITIES: { id: string; name: string; intervals: number[] }[] = [
  { id: 'major', name: '大三', intervals: [0, 4, 7] },
  { id: 'minor', name: '小三', intervals: [0, 3, 7] },
  { id: 'dim', name: '减三', intervals: [0, 3, 6] },
  { id: 'aug', name: '增三', intervals: [0, 4, 8] },
  { id: 'maj7', name: '大七', intervals: [0, 4, 7, 11] },
  { id: 'dom7', name: '属七', intervals: [0, 4, 7, 10] },
  { id: 'm7', name: '小七', intervals: [0, 3, 7, 10] },
]

/** A random interval question (within an octave) using the given interval sizes. */
export function intervalQuestion(sizes: number[], random = Math.random): EarQuestion {
  const size = sizes[Math.floor(random() * sizes.length)]
  const root = 55 + Math.floor(random() * 12)
  return { notes: [root, root + size], answer: INTERVAL_NAMES[size], options: sizes.map((value) => INTERVAL_NAMES[value]), harmonic: random() < 0.3 }
}

/** A random chord-quality question. */
export function chordQuestion(qualities: string[], random = Math.random): EarQuestion {
  const pool = CHORD_QUALITIES.filter((quality) => qualities.includes(quality.id))
  const quality = pool[Math.floor(random() * pool.length)]
  const root = 52 + Math.floor(random() * 12)
  return { notes: quality.intervals.map((interval) => root + interval), answer: quality.name, options: pool.map((item) => item.name), harmonic: true }
}
