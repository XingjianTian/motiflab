import { afterEach, describe, expect, it, vi } from 'vitest'
import { builtInSongs } from '../data/songs'
import * as stored from '../data/stored'
import { CodedError, errorBody, errorFromBody } from '../lib/codedError'
import { arrangementName, keyText, playlistName, sectionName, sessionTitle, songArtist, songTitle, stepLabel, storedTag, storedText, tagText, trackName } from './display'
import { en } from './en'
import { enErrors } from './errors.en'
import { zhErrors } from './errors.zh'
import { errorText } from './index'
import { langFromUrl, parseChoice, parseLang, resolveLang, systemLang, withoutLang } from './language'
import { zh } from './zh'

const HAN = /\p{Script=Han}/u

type Entry = { path: string; value: unknown }
const entries = (value: unknown, path = ''): Entry[] => (value !== null && typeof value === 'object'
  ? Object.entries(value).flatMap(([key, child]) => entries(child, path ? `${path}.${key}` : key))
  : [{ path, value }])

/** What an entry writes; functions are called with numbers, else with text. */
function written(value: unknown): string {
  if (typeof value !== 'function') return String(value)
  for (const sample of [2, 'x']) {
    try {
      const text: unknown = value(sample, sample, sample, sample, sample)
      if (typeof text === 'string') return text
    } catch { /* wants the other kind of argument */ }
  }
  try { return String(value({}, 'x')) } catch { return '' }
}

describe('dictionaries', () => {
  it('have the same entries in both languages', () => {
    const shape = (dictionary: unknown) => entries(dictionary).map(({ path, value }) => `${path}: ${typeof value}`).sort()
    expect(shape(en)).toEqual(shape(zh))
    expect(Object.keys(enErrors).sort()).toEqual(Object.keys(zhErrors).sort())
  })

  it('have no empty entries', () => {
    for (const [name, dictionary] of Object.entries({ zh, en })) {
      const empty = entries(dictionary).filter(({ value }) => !written(value).trim()).map(({ path }) => `${name}.${path}`)
      expect(empty).toEqual([])
    }
  })

  it('have no Chinese in the English entries', () => {
    expect(entries(en).filter(({ value }) => HAN.test(written(value))).map(({ path }) => path)).toEqual([])
  })
})

describe('language choice', () => {
  it('takes the address first, then the saved choice, then the browser', () => {
    expect(resolveLang({ url: 'en', choice: 'zh', browser: 'zh-CN' })).toBe('en')
    expect(resolveLang({ url: 'zh', choice: 'en', browser: 'en-US' })).toBe('zh')
    expect(resolveLang({ url: null, choice: 'en', browser: 'zh-CN' })).toBe('en')
    expect(resolveLang({ url: null, choice: 'zh', browser: 'en-US' })).toBe('zh')
    expect(resolveLang({ url: null, choice: 'system', browser: 'zh-Hans-CN' })).toBe('zh')
    expect(resolveLang({ url: null, choice: 'system', browser: 'en-GB' })).toBe('en')
  })

  it('shows Chinese to Chinese browsers and English to all others', () => {
    expect(['zh', 'zh-CN', 'zh-TW', 'ZH-hk'].map(systemLang)).toEqual(['zh', 'zh', 'zh', 'zh'])
    expect(['en', 'ja-JP', 'de', undefined].map(systemLang)).toEqual(['en', 'en', 'en', 'en'])
  })

  it('reads the language before the hash and inside the route, and ignores anything else', () => {
    expect(langFromUrl('?lang=en', '#/library')).toBe('en')
    expect(langFromUrl('', '#/practice/morning-motif?lang=zh')).toBe('zh')
    expect(langFromUrl('?lang=en', '#/library?lang=zh')).toBe('zh')
    expect(langFromUrl('?lang=fr', '#/library')).toBeNull()
    expect(langFromUrl('?lang=', '')).toBeNull()
    expect(parseLang('english')).toBeNull()
    expect(parseChoice('klingon')).toBe('system')
    expect(parseChoice(null)).toBe('system')
  })

  it('removes only the language from an address', () => {
    expect(withoutLang('/motiflab/', '?lang=en', '#/library')).toBe('/motiflab/#/library')
    expect(withoutLang('/motiflab/', '?a=1&lang=en', '#/practice/x?lang=zh&b=2')).toBe('/motiflab/?a=1#/practice/x?b=2')
  })
})

describe('language in the browser', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules() })

  async function start({ search = '', saved, browser = 'en-US' }: { search?: string; saved?: string; browser?: string }) {
    const storage = new Map<string, string>(saved ? [['motiflab-language', saved]] : [])
    const setItem = vi.fn((key: string, value: string) => { storage.set(key, value) })
    const documentElement = { lang: '' }
    const replaceState = vi.fn()
    vi.stubGlobal('window', { location: { pathname: '/motiflab/', search, hash: '#/library' }, addEventListener: () => {}, history: { state: null, replaceState } })
    vi.stubGlobal('document', { documentElement, title: '', querySelector: () => null })
    vi.stubGlobal('navigator', { language: browser })
    vi.stubGlobal('localStorage', { getItem: (key: string) => storage.get(key) ?? null, setItem })
    vi.resetModules()
    return { i18n: await import('./index'), storage, setItem, documentElement, replaceState }
  }

  it('does not save a language that came from the address', async () => {
    const { i18n, setItem, documentElement } = await start({ search: '?lang=en', saved: 'zh', browser: 'zh-CN' })
    expect(i18n.messages().lang).toBe('en')
    expect(documentElement.lang).toBe(en.locale)
    expect(setItem).not.toHaveBeenCalled()
  })

  it('saves a pick, switches at once and drops the language from the address', async () => {
    const { i18n, storage, documentElement, replaceState } = await start({ search: '?lang=en' })
    i18n.setLanguageChoice('zh')
    expect(i18n.messages().lang).toBe('zh')
    expect(documentElement.lang).toBe(zh.locale)
    expect([...storage]).toEqual([['motiflab-language', 'zh']])
    expect(replaceState).toHaveBeenCalledWith(null, '', '/motiflab/#/library')
  })

  it('follows the browser when an invalid value was saved', async () => {
    expect((await start({ saved: 'xx', browser: 'zh-CN' })).i18n.messages().lang).toBe('zh')
    expect((await start({ search: '?lang=fr', browser: 'en-US' })).i18n.messages().lang).toBe('en')
  })
})

describe('data saved before there was an English interface', () => {
  const old = {
    songs: [{ ...builtInSongs[0], id: 'custom-1', title: '诗与娴', artist: stored.ARTISTS.piano, key: 'G 大调', tags: ['录音', '我的标签'] }],
    playlists: [{ id: 'p1', name: '新歌单 2', songIds: ['custom-1'] }, { id: 'p2', name: '睡前', songIds: [] }],
    sessions: [{ id: 's1', songId: 'morning-motif', songTitle: '晨光动机', startedAt: '2026-01-01T00:00:00.000Z', durationSeconds: 60, mode: 'step', tempo: 1 }],
  }

  it('shows unchanged in Chinese', () => {
    for (const song of [...builtInSongs, ...old.songs]) {
      expect(songTitle(zh, song)).toBe(song.title)
      expect(songArtist(zh, song)).toBe(song.artist)
      expect(keyText(zh, song.key)).toBe(song.key)
      for (const step of song.steps) expect(stepLabel(zh, step.label)).toBe(step.label)
    }
    expect(playlistName(zh, '新歌单 2')).toBe('新歌单 2')
  })

  it('shows the built-in lessons in English', () => {
    for (const song of builtInSongs) {
      for (const text of [songTitle(en, song), songArtist(en, song), keyText(en, song.key), ...song.steps.map((step) => stepLabel(en, step.label))]) expect(text).not.toMatch(HAN)
    }
    expect(sessionTitle(en, old.sessions[0])).not.toMatch(HAN)
  })

  it('translates default names but never what the owner wrote', () => {
    const [song] = old.songs
    expect(songTitle(en, song)).toBe('诗与娴')
    expect(keyText(en, 'G 大调')).toBe('G major')
    expect(playlistName(en, '睡前')).toBe('睡前')
    expect(playlistName(en, '新歌单 2')).not.toMatch(HAN)
    expect(tagText(en, '我的标签')).toBe('我的标签')
    expect(tagText(en, '录音')).not.toMatch(HAN)
    expect(songTitle(en, { id: 'c', title: stored.copyTitle('诗与娴') })).toContain('诗与娴')
    for (const name of [...Object.values(stored.SECTIONS), stored.numberedSection(3)]) expect(sectionName(en, name)).not.toMatch(HAN)
    for (const name of Object.values(stored.TRACKS)) expect(trackName(en, `${name} 2`)).not.toMatch(HAN)
    expect(arrangementName(en, stored.NEW_ARRANGEMENT)).not.toMatch(HAN)
  })

  it('keeps the stored text when a translated name is left as shown', () => {
    const shown = (name: string) => trackName(en, name)
    expect(storedText(shown('低音'), '低音', shown)).toBe('低音')
    expect(storedText('Walking bass', '低音', shown)).toBe('Walking bass')
    expect(storedTag(en, tagText(en, '录音'))).toBe('录音')
    expect(storedTag(en, 'jazz')).toBe('jazz')
  })
})

describe('errors', () => {
  it('cross from the local services by code', () => {
    const body = JSON.parse(JSON.stringify(errorBody(new CodedError('containerMissing', { container: 'demo' }), 'serviceError')))
    expect(body.error).toBe('找不到 ChordFlask 容器 demo，请先完成本地安装。')
    const received = errorFromBody(body, 'serviceError')
    expect(errorText(zh, received)).toBe(body.error)
    expect(errorText(en, received)).toContain('demo')
    expect(errorText(en, received)).not.toMatch(HAN)
  })

  it('never show Chinese text without a code in English', () => {
    expect(errorText(en, new Error('出错了'))).toBe(enErrors.serviceError({}, ''))
    expect(errorText(en, new Error('ffmpeg: no such file'))).toBe('ffmpeg: no such file')
  })
})

it('has no hard-coded Chinese outside the dictionaries and stored values', () => {
  const allowed = /(\.test\.tsx?|i18n\/zh\.ts|i18n\/errors\.zh\.ts|data\/stored\.ts|data\/songs\.ts)$/
  const sources = import.meta.glob<string>(['../**/*.{ts,tsx,css}', '../../server/*.ts'], { query: '?raw', import: 'default', eager: true })
  const files = Object.entries(sources).filter(([name]) => !allowed.test(name.replace(/^\.\//, 'i18n/')))
  expect(files.length).toBeGreaterThan(50)
  const found = files.flatMap(([name, source]) => source
    .replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ''))
    .split('\n').map((line, index) => ({ line: line.replace(/(^|\s)\/\/.*$/, ''), at: `${name}:${index + 1}` })))
    .filter(({ line }) => HAN.test(line)).map(({ line, at }) => `${at} ${line.trim()}`)
  // the language's own name, and the name of Google Drive's folder on a Chinese Mac
  expect(found.map((text) => text.replace(/:\d+ .*/, ''))).toEqual(['../../server/libraryBridge.ts', './language.ts'])
})
