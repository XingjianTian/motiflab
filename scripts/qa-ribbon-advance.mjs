// Visual QA for the score ribbon advance modes (翻页 / 匀速滚动 / 两行 / 自动).
// Run against a dev server whose MOTIFLAB_LIBRARY_DIR is a copy of the library:
//   QA_OUT=... QA_BASE=http://localhost:5197/motiflab/# node scripts/qa-ribbon-advance.mjs [frames]
// Saves idle and demo screenshots per mode and viewport, fit checks, and (with
// `frames`) a 10 fps frame sequence of the demo per mode for video encoding.
import { mkdirSync } from 'node:fs'
import { chromium } from '@playwright/test'

const BASE = process.env.QA_BASE ?? 'http://localhost:5197/motiflab/#'
const OUT = process.env.QA_OUT ?? 'qa-out'
const SONG = process.env.QA_SONG ?? 'leadsheet-884e7075-shiyuxian_full_piano'
const FRAMES = process.argv.includes('frames')
const ONLY = process.env.QA_ONLY?.split(',')
const log = []
const fail = []
mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })

const viewports = [[1440, 900], [1280, 800], [1512, 982], [390, 844]]
const modes = ['page', 'scroll', 'lines', 'auto']

async function open(width, height, advance, extra = {}) {
  const ctx = await browser.newContext({ locale: 'zh-CN', viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: extra.reducedMotion ?? 'no-preference' })
  await ctx.addInitScript(([mode, stage]) => {
    const settings = JSON.parse(localStorage.getItem('motiflab-settings') ?? '{}')
    localStorage.setItem('motiflab-settings', JSON.stringify({ ...settings, scoreAdvance: mode, countInBars: 0 }))
    if (!sessionStorage.getItem('qa-init')) {
      sessionStorage.setItem('qa-init', '1')
      localStorage.setItem('motiflab-stage-height', stage ?? 'auto')
      localStorage.removeItem('motiflab-progress')
    }
  }, [advance, extra.stage])
  const page = await ctx.newPage()
  page.on('pageerror', (error) => fail.push(`${advance} ${width}: pageerror ${error.message}`))
  page.on('console', (message) => { if (message.type() === 'error' && !/MIDI|favicon|WebGL|GPU|ERR_|AudioContext/i.test(message.text())) fail.push(`${advance} ${width}: ${message.text().slice(0, 160)}`) })
  await page.goto(`${BASE}/practice/${SONG}`)
  await page.waitForSelector('.score-step', { timeout: 15000 })
  await page.waitForTimeout(1200)
  return { ctx, page }
}

const fits = async (page, label) => {
  const m = await page.evaluate(() => ({
    h: document.documentElement.scrollHeight, ih: innerHeight, w: document.documentElement.scrollWidth, iw: innerWidth,
    stage: Math.round(document.querySelector('.stage-box')?.getBoundingClientRect().height ?? 0),
    ribbon: Math.round(document.querySelector('.score-ribbon')?.getBoundingClientRect().height ?? 0),
  }))
  const ok = m.h <= m.ih + 1 && m.w <= m.iw
  log.push(`${label}: page ${m.w}x${m.h} in ${m.iw}x${m.ih}, ribbon ${m.ribbon}px, stage ${m.stage}px ${ok ? 'FITS' : 'OVERFLOWS'}`)
  if (!ok && m.iw > 600) fail.push(`${label} overflows`)
  if (m.w > m.iw) fail.push(`${label} horizontal overflow`)
}

/** Ribbon state: track offset, current step and visible bar numbers. */
const probe = (page) => page.evaluate(() => {
  const track = document.querySelector('.score-track')
  const view = document.querySelector('.score-steps').getBoundingClientRect()
  const current = document.querySelector('.score-step.current')?.getBoundingClientRect()
  const transform = track ? getComputedStyle(track).transform : 'none'
  const offset = transform && transform !== 'none' ? -Number(transform.split(',')[4]) : 0
  const bars = [...document.querySelectorAll('.score-line.is-current .bar-number, .score-track .bar-number')]
    .filter((el) => { const r = el.getBoundingClientRect(); return r.left >= view.left - 2 && r.right <= view.right + 2 })
    .map((el) => Number(el.textContent))
  return { offset: Math.round(offset), currentX: current ? Math.round(current.left + current.width / 2 - view.left) : null, view: Math.round(view.width), bars }
})

for (const advance of modes) {
  if (ONLY && !ONLY.includes(advance)) continue
  for (const [width, height] of viewports) {
    const tag = `${advance}-${width}x${height}`
    const { ctx, page } = await open(width, height, advance)
    await page.screenshot({ path: `${OUT}/${tag}-idle.png` })
    await fits(page, `${tag} idle`)
    // start the demo (听示范) and look at it twice
    await page.locator('.listen-button').first().click()
    await page.waitForTimeout(2500)
    const a = await probe(page)
    await page.screenshot({ path: `${OUT}/${tag}-demo-a.png` })
    await page.waitForTimeout(4000)
    const b = await probe(page)
    await page.screenshot({ path: `${OUT}/${tag}-demo-b.png` })
    await fits(page, `${tag} demo`)
    log.push(`${tag} demo: ${JSON.stringify(a)} -> ${JSON.stringify(b)}`)
    await page.locator('.listen-button').first().click()
    await ctx.close()
  }
}

if (FRAMES) {
  // frame sequences at 1440x900: what the eye follows while the demo plays
  for (const advance of ['page', 'scroll', 'lines']) {
    if (ONLY && !ONLY.includes(advance)) continue
    const dir = `${OUT}/frames-${advance}`
    mkdirSync(dir, { recursive: true })
    const ctx = await browser.newContext({ locale: 'zh-CN', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, recordVideo: { dir: `${OUT}/video-${advance}`, size: { width: 1440, height: 900 } } })
    await ctx.addInitScript((mode) => {
      localStorage.setItem('motiflab-settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('motiflab-settings') ?? '{}'), scoreAdvance: mode }))
      localStorage.setItem('motiflab-stage-height', 'auto')
    }, advance)
    const page = await ctx.newPage()
    await page.goto(`${BASE}/practice/${SONG}`)
    await page.waitForSelector('.score-step')
    await page.waitForTimeout(1200)
    await page.locator('.listen-button').first().click()
    const clip = await page.locator('.practice-score-section').boundingBox()
    const offsets = []
    for (let frame = 0; frame < 160; frame += 1) {
      const started = Date.now()
      await page.screenshot({ path: `${dir}/${String(frame).padStart(4, '0')}.png`, clip })
      offsets.push((await probe(page)).offset)
      await page.waitForTimeout(Math.max(0, 100 - (Date.now() - started)))
    }
    await page.locator('.listen-button').first().click()
    const moves = offsets.slice(1).map((value, index) => value - offsets[index])
    log.push(`${advance} frames: offsets ${offsets.filter((_, i) => i % 10 === 0).join(' ')}; frames that moved ${moves.filter((m) => Math.abs(m) > 0.5).length}/${moves.length}; backward moves ${moves.filter((m) => m < -0.5).length}`)
    await ctx.close()
  }
}

await browser.close()
console.log(log.join('\n'))
if (fail.length) { console.log('\nFAIL\n' + fail.join('\n')); process.exitCode = 1 }
