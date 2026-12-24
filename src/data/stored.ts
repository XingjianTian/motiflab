/**
 * Text the app writes into the owner's library, playlists and practice
 * records. These values are data: they stay exactly as they are, whatever
 * language the interface uses, and must not be changed. What the page shows
 * for them comes from i18n/display.ts.
 */

export const MAJOR = '大调'
export const MINOR = '小调'
export const storedKey = (tonic: string, minor: boolean) => `${tonic} ${minor ? MINOR : MAJOR}`
export const C_MAJOR = storedKey('C', false)
/** placeholders of songs whose key is not known */
export const KEY_TO_CHECK = '调性待校对'
export const KEY_ORIGINAL = '原曲调性'
/** "G 大调", "E♭ 小调", also "F# major", "Am" */
export const KEY_PATTERN = /^\s*([A-G])\s*([#♯b♭]?)\s*(大调|小调|major|minor|maj|min|m)?/i
/** the same, only as the app writes it */
export const STORED_KEY_PATTERN = /^\s*([A-G])\s*([#♯b♭]?)\s*(大调|小调)/
export const MINOR_PATTERN = /小调|minor|min|^m$/i
export const MINOR_KEY_PATTERN = /小调|minor|m\b/i

export const ARTISTS = {
  original: 'MotifLab 原创练习',
  reading: '识谱与垫位',
  stage2: '学习地图 · 第二阶段',
  stage3: '学习地图 · 第三阶段 · C16',
  piano: '钢琴扒谱 · 伴奏 + 人声旋律',
  simple: '旋律 + 和弦钢琴谱',
  midi: '我的 MIDI 导入',
  recording: '自由弹奏录音',
  audio: 'ChordFlask 本地分析',
  progression: '乐理 · 和弦进行',
} as const
export type ArtistId = keyof typeof ARTISTS

export const LEVELS = {
  own: '自选曲', piano: '自选曲 · 钢琴扒谱', simple: '自选曲 · 柱式和弦', recording: '我的录音', progression: '和弦进行',
} as const
/** marks the simplified version in songs saved before `arrangement` existed */
export const SIMPLE_LEVEL_MARK = '柱式'

export const TAGS = { recording: '录音', theory: '乐理', progression: '和弦进行' } as const
export type TagId = keyof typeof TAGS

export const VOICES = { full: '双手', melody: '右手', chords: '左手', tune: '旋律' } as const

export const NEW_PLAYLIST = '新歌单'
export const FREE_PLAY = '自由弹奏'
export const recordingTitle = (date: Date) => `${FREE_PLAY} ${new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(date)}`

export const copyTitle = (title: string, index = 1) => `${title}（副本${index > 1 ? ` ${index}` : ''}）`
export const COPY_TITLE_PATTERN = /^(.*)（副本(?: (\d+))?）$/s
export const COPY_ARTIST_SUFFIX = ' · 副本'
export const versionTitle = (title: string, version: number) => `${title}（版本 ${version}）`
export const VERSION_TITLE_PATTERN = /^(.*)（版本 (\d+)）$/s

/** names of the progressions as they appear in saved song titles */
export const PROGRESSION_TITLES: Record<string, string> = {
  pop: '流行万能进行', fifties: '五十年代进行', sad: '小调感伤进行', jazz: '爵士 ii–V–I', canon: '卡农进行', blues: '12 小节布鲁斯',
}

export const EAR_TITLES = { interval: '练耳 · 音程', chord: '练耳 · 和弦性质' } as const

export const NEW_ARRANGEMENT = '新的编配'
export const ARRANGEMENT_SUFFIX = ' · 编配'
export const SECTIONS = { intro: '前奏', verse: '主歌', chorus: '副歌', interlude: '间奏', verse2: '主歌 2', chorus2: '副歌 2', bridge: '桥段', outro: '尾声' } as const
export type SectionId = keyof typeof SECTIONS
export const numberedSection = (number: number) => `段落 ${number}`
export const NUMBERED_SECTION_PATTERN = /^段落 (\d+)$/
export const TRACKS = { melody: '旋律', harmony: '和声', bass: '低音', drums: '鼓组', piano: '钢琴伴奏' } as const
export type TrackId = keyof typeof TRACKS

/** step labels of the built-in drum lessons */
export const DRUM_LABELS = { kick: '底鼓', snare: '军鼓', tom: '嗵鼓' } as const
export type DrumId = keyof typeof DRUM_LABELS
export const PAD_LABEL_PATTERN = /^垫 (\d+)$/
