// Regression run for the score ribbon advance modes: plays the demo through 20+
// bars in each mode at several widths and asserts notes are visible in the
// ribbon at every checkpoint, including after mode switches made deep into the
// song (the 两行 blank-ribbon bug), minimap and bar-input seeks, a dragged stage
// height and a window resize.
//   QA_OUT=... QA_BASE=http://localhost:5197/motiflab/# node scripts/qa-ribbon-run.mjs
import { mkdirSync } from 'node:fs'
import { chromium } from '@playwright/test'

const BASE = process.env.QA_BASE ?? 'http://localhost:5197/motiflab/#'
const OUT = process.env.QA_OUT ?? 'qa-out'
const SONG = process.env.QA_SONG ?? 'leadsheet-884e7075-shiyuxian_full_piano'
const WIDTHS = (process.env.QA_WIDTHS ?? '1170,1280,1440,1512,1920').split(',').map(Number)
const MODES = (process.env.QA_MODES ?? 'lines,page,scroll').split(',')
const LABEL = { page: '翻页', scroll: '匀速滚动', lines: '两行' }
const OTHER = { page: 'scroll', scroll: 'lines', lines: 'scroll' }
mkdirSync(OUT, { recursive: true })
const log = []
const fail = []
const browser = await chromium.launch({ channel: 'chrome' })

/** Notes (noteheads) and steps actually visible inside the ribbon viewport. */
const visibility = (page) => page.evaluate(() => {
  const view = document.querySelector('.score-steps').getBoundingClientRect()
  const inside = (r) => r.width > 0 && r.right > view.left + 2 && r.left < view.right - 2 && r.bottom > view.top + 2 && r.top < view.bottom - 2
  const shown = (el) => { for (let node = el; node && node !== document.body; node = node.parentElement) if (Number(getComputedStyle(node).opacity) < 0.1) return false; return true }
  const heads = [...document.querySelectorAll('.score-steps .head')].filter((el) => inside(el.getBoundingClientRect()) && shown(el)).length
  const steps = [...document.querySelectorAll('.score-steps .score-step')].filter((el) => inside(el.getBoundingClientRect()) && shown(el)).length
  const current = document.querySelector('.score-step.current')
  const currentVisible = Boolean(current && inside(current.getBoundingClientRect()) && shown(current))
  return {
    heads, steps, currentVisible,
    bar: Number(document.querySelector('.bar-counter input')?.value ?? 0),
    height: Math.round(document.querySelector('.score-ribbon').getBoundingClientRect().height),
    mode: document.querySelector('.score-ribbon').className.match(/advance-(\w+)/)?.[1],
  }
})

async function setMode(page, mode) {
  await page.locator('.settings-popover-root .icon-button').click()
  await page.locator('.practice-settings .segmented[aria-label="谱面推进"] button', { hasText: LABEL[mode] }).click()
  await page.locator('.settings-popover-root .icon-button').click()
  await page.waitForTimeout(700)
}

for (const mode of MODES) {
  for (const width of WIDTHS) {
    const tag = `${mode}-${width}`
    const height = width >= 1900 ? 1200 : width >= 1500 ? 982 : 900
    const ctx = await browser.newContext({ locale: 'zh-CN', viewport: { width, height }, deviceScaleFactor: 1 })
    // start from a different mode so the run switches into `mode` deep into the song, like the owner did
    await ctx.addInitScript(([start]) => {
      if (sessionStorage.getItem('qa')) return
      sessionStorage.setItem('qa', '1')
      localStorage.setItem('motiflab-settings', JSON.stringify({ scoreAdvance: start, countInBars: 0 }))
      localStorage.setItem('motiflab-stage-height', '360') // a user-dragged stage height
      localStorage.removeItem('motiflab-progress')
    }, [OTHER[mode]])
    const page = await ctx.newPage()
    page.on('pageerror', (error) => fail.push(`${tag}: pageerror ${error.message}`))
    await page.goto(`${BASE}/practice/${SONG}`)
    await page.waitForSelector('.score-step')
    await page.waitForTimeout(1000)
    // owner's tempo at the owner's width; faster elsewhere so 20+ bars fit in a short run
    const bpm = width === 1170 ? 72 : 150
    await page.evaluate((value) => {
      const input = document.querySelector('.tempo-control input')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, String(value))
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }, bpm)
    await page.locator('.listen-button').first().click()

    const checkpoints = []
    const check = async (label) => {
      const state = await visibility(page)
      checkpoints.push({ label, ...state })
      const ok = state.heads > 0 && state.steps > 0 && state.currentVisible
      if (!ok) {
        fail.push(`${tag} ${label}: heads=${state.heads} steps=${state.steps} current=${state.currentVisible} bar=${state.bar} mode=${state.mode}`)
        await page.screenshot({ path: `${OUT}/FAIL-${tag}-${label}.png` })
      }
      if (mode === 'lines' && state.mode === 'lines' && state.height > 320) fail.push(`${tag} ${label}: two-line ribbon ${state.height}px tall`)
      return state
    }
    const tick = bpm === 72 ? 3300 : 1700 // about one bar
    let step = 0
    let seeked = false
    let resized = false
    // play in the other mode until bar 8, then switch into the mode under test
    while ((await visibility(page)).bar < 8 && step < 20) { await page.waitForTimeout(tick); await check(`pre-${step}`); step += 1 }
    await setMode(page, mode)
    await check('switched')
    await page.screenshot({ path: `${OUT}/${tag}-01-switched-bar${(await visibility(page)).bar}.png` })
    const target = bpm === 72 ? 20 : 30
    while ((await visibility(page)).bar < target && step < 80) {
      await page.waitForTimeout(tick)
      const state = await check(`bar${String(step).padStart(2, '0')}`)
      step += 1
      if (!seeked && state.bar >= 12) {
        // seek with the minimap, then with the bar input
        const box = await page.locator('.score-navigation .bar-minimap, .score-navigation [class*="minimap"]').first().boundingBox()
        if (box) { await page.mouse.click(box.x + box.width * 0.55, box.y + box.height / 2); await page.waitForTimeout(900); await check('minimap-seek') }
        await page.screenshot({ path: `${OUT}/${tag}-02-after-minimap-bar${(await visibility(page)).bar}.png` })
        await page.locator('.bar-counter input').first().fill('14')
        await page.locator('.bar-counter input').first().press('Enter')
        await page.waitForTimeout(900)
        await check('bar-input-seek')
        seeked = true
      }
      if (!resized && seeked && state.bar >= 17) {
        await page.setViewportSize({ width: Math.round(width * 0.85), height })
        await page.waitForTimeout(700)
        await check('resized-narrow')
        await page.setViewportSize({ width, height })
        await page.waitForTimeout(700)
        await check('resized-back')
        resized = true
      }
    }
    await page.screenshot({ path: `${OUT}/${tag}-03-end-bar${(await visibility(page)).bar}.png` })
    const bars = checkpoints.map((c) => c.bar)
    log.push(`${tag}: ${checkpoints.length} checkpoints, bars ${Math.min(...bars)}..${Math.max(...bars)}, min heads ${Math.min(...checkpoints.map((c) => c.heads))}, ribbon ${Math.max(...checkpoints.map((c) => c.height))}px max`)
    await page.locator('.listen-button').first().click().catch(() => {})
    await ctx.close()
  }
}

await browser.close()
console.log(log.join('\n'))
if (fail.length) { console.log('\nFAIL\n' + fail.join('\n')); process.exitCode = 1 } else console.log('\nALL CHECKPOINTS SHOW NOTES')
