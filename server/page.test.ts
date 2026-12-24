import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { en } from '../src/i18n/en'
import { zh } from '../src/i18n/zh'

const root = new URL('../', import.meta.url)
const html = readFileSync(new URL('index.html', root), 'utf8')
const css = readFileSync(new URL('src/index.css', root), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

describe('index.html without scripts', () => {
  const meta = (name: string) => new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`).exec(html)?.[1]

  it('is in English and matches the English interface', () => {
    expect(html).toContain('<html lang="en">')
    expect(/<title>(.*)<\/title>/.exec(html)?.[1]).toBe(en.meta.title)
    for (const name of ['description', 'og:description', 'twitter:description']) expect(meta(name)).toBe(en.meta.description)
    for (const name of ['og:title', 'twitter:title']) expect(meta(name)).toBe(en.meta.title)
    expect(html).not.toMatch(/\p{Script=Han}/u)
  })

  it('names a preview image by absolute address, with its real size', () => {
    const base = 'https://xingjiantian.github.io/motiflab/'
    expect(meta('og:url')).toBe(base)
    expect(meta('twitter:card')).toBe('summary_large_image')
    expect(meta('twitter:image')).toBe(meta('og:image'))
    expect(meta('og:image')?.startsWith(base)).toBe(true)
    const png = readFileSync(new URL(`public/${meta('og:image')!.slice(base.length)}`, root))
    expect(png.subarray(1, 4).toString()).toBe('PNG')
    expect([png.readUInt32BE(16), png.readUInt32BE(20)].map(String)).toEqual([meta('og:image:width'), meta('og:image:height')])
  })
})

describe('styles', () => {
  /** selectors and declarations of every innermost rule */
  const rules = Array.from(css.matchAll(/([^{}]+)\{([^{}]*)\}/g), ([, selector, body]) => ({ selectors: selector.split(',').map((item) => item.trim()), body }))
  const bodiesOf = (selector: string) => rules.filter((rule) => rule.selectors.includes(selector)).map((rule) => rule.body).join(';')

  it('never hide the song title column (checkbox, star, title)', () => {
    const hidden = rules.filter((rule) => /display:\s*none/.test(rule.body)).flatMap((rule) => rule.selectors)
    expect(hidden.filter((selector) => /\.song-table t[hd]:nth-child\([123]\)$|\.song-title-cell(?: > span:last-child| strong)?$/.test(selector))).toEqual([])
  })

  it('keep the running play-along button readable under the pointer', () => {
    const hover = bodiesOf('.transport-buttons .practice-start.primary-button.running:hover')
    expect(hover).toContain('background: var(--accent-soft)')
    expect(hover).toContain('color: var(--accent-dark)')
  })

  it('draw key caps on dark buttons without a light background', () => {
    expect(bodiesOf('.compact-button kbd')).toContain('background: transparent')
  })
})

describe('theory and MIDI import texts', () => {
  it('do not nest brackets in the time signature label', () => {
    for (const m of [zh, en]) {
      for (const label of [m.midiImport.meterMissing, m.midiImport.meterFound('3/4'), m.midiImport.keyMissing]) expect(label.match(/[（(]/g)).toHaveLength(1)
    }
  })

  /** first notes of melodies named as examples, in semitones above the first note */
  const melodies: Record<string, number[]> = {
    小毛驴: [0, 0, 0, 4, 7, 7, 7],
    铃儿响叮当: [0, 9, 7, 5, 0],
    生日快乐: [0, 0, 2, 0, 5, 4],
    小星星: [0, 0, 7, 7, 9, 9, 7],
    爱情故事: [0, -8, -8, 0],
    'Happy Birthday': [0, 0, 2, 0, 5, 4],
    'Twinkle, Twinkle': [0, 0, 7, 7, 9, 9, 7],
    'Love Story': [0, -8, -8, 0],
    'My Bonnie': [0, 9, 7, 5],
    'When the Saints': [0, 4, 5, 7],
  }
  it('name melodies that really move by the interval, at the notes given', () => {
    let checked = 0
    for (const m of [zh, en]) {
      for (const [semitones, text] of Object.entries(m.theory.intervalSongs)) {
        const melody = Object.entries(melodies).find(([name]) => text.includes(name))?.[1]
        if (!melody) continue
        const first = Number(/(\d+)–\d+/.exec(text)?.[1] ?? 1)
        expect(melody[first] - melody[first - 1], text).toBe(Number(semitones))
        checked += 1
      }
    }
    expect(checked).toBe(Object.keys(melodies).length)
  })
})
