// UX phase 1 visual QA. Runs against a dev server whose MOTIFLAB_LIBRARY_DIR is a temporary copy of the library.
import { chromium } from '@playwright/test'

const BASE = process.env.QA_BASE ?? 'http://localhost:5190/motiflab/#'
const OUT = process.env.QA_OUT
const MIDI = process.env.QA_MIDI
const AUDIO = process.env.QA_AUDIO
const PIANO = 'leadsheet-884e7075-shiyuxian_full_piano'
const log = []
const fail = []

const browser = await chromium.launch({ channel: 'chrome' })

async function context(width, height) {
  const ctx = await browser.newContext({ locale: 'zh-CN', viewport: { width, height } })
  const page = await ctx.newPage()
  page.on('pageerror', (error) => fail.push(`${width}: pageerror ${error.message}`))
  page.on('console', (message) => { if (message.type() === 'error' && !/MIDI|favicon|WebGL|GPU/i.test(message.text())) fail.push(`${width}: console ${message.text().slice(0, 160)}`) })
  return { ctx, page }
}
const go = async (page, path, wait = 1600) => { await page.goto(`${BASE}${path}`); await page.waitForTimeout(wait) }
const shot = async (page, name, full = false) => { await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: full }); log.push(name) }
const fits = async (page, label) => {
  const m = await page.evaluate(() => ({ h: document.documentElement.scrollHeight, ih: innerHeight, w: document.documentElement.scrollWidth, iw: innerWidth,
    bottom: Math.round(document.querySelector('.practice-feedback')?.getBoundingClientRect().bottom ?? 0) }))
  const ok = m.h <= m.ih && m.w <= m.iw
  log.push(`${label}: page ${m.w}x${m.h} in ${m.iw}x${m.ih}, feedback bottom ${m.bottom} ${ok ? 'FITS' : 'OVERFLOWS'}`)
  if (!ok) fail.push(`${label} overflows`)
}
const press = (page, notes) => page.evaluate((list) => {
  // the stage's accessible key buttons run from C2 (MIDI 36) upwards
  const keys = document.querySelectorAll('.instrument-stage__fallback-key')
  list.forEach((midi) => keys[midi - 36]?.click())
}, notes)

/* ---------------- desktop 1440 x 900 ---------------- */
{
  const { page } = await context(1440, 900)
  await go(page, '/')
  await shot(page, 'd-01-dashboard-empty')
  await go(page, '/practice')
  await shot(page, 'd-02-practice-free-play-empty')
  await press(page, [60, 64, 67, 71])
  await page.waitForTimeout(800)
  await press(page, [57, 60, 64])
  await page.waitForTimeout(800)
  await press(page, [62, 65, 69, 72])
  await page.waitForTimeout(120)
  await shot(page, 'd-03-practice-free-play-chords')
  await page.keyboard.press('Control+k')
  await page.waitForTimeout(300)
  await shot(page, 'd-04-song-picker')
  await page.keyboard.type('钢琴扒谱')
  await page.waitForTimeout(200)
  await shot(page, 'd-04b-song-picker-search')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(1800)
  const url = page.url()
  log.push(`picker navigated to ${decodeURIComponent(url.split('#')[1])}`)
  await shot(page, 'd-05-practice-long-score-minimap')
  // drag across the minimap to loop bars
  const box = await page.locator('.bar-minimap').boundingBox()
  await page.mouse.move(box.x + box.width * 0.30, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.33, box.y + box.height / 2, { steps: 4 })
  await page.mouse.move(box.x + box.width * 0.345, box.y + box.height / 2, { steps: 4 })
  await page.mouse.up()
  await page.waitForTimeout(500)
  await shot(page, 'd-06-practice-loop-from-minimap')
  log.push(`loop chip: ${await page.locator('.loop-chip').textContent().catch(() => 'none')}`)
  // jump by bar number
  await page.locator('.bar-counter input').fill('40')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(500)
  log.push(`after jump: ${await page.locator('.bar-counter input').inputValue()}`)
  // L key: clear loop, then mark A and B
  await page.locator('body').click({ position: { x: 5, y: 890 } })
  await page.keyboard.press('l')
  await page.keyboard.press('l')
  await page.waitForTimeout(200)
  await page.locator('.score-step').nth(5).click()
  await page.keyboard.press('l')
  await page.waitForTimeout(400)
  await shot(page, 'd-07-practice-loop-L-key')
  log.push(`L-key loop chip: ${await page.locator('.loop-chip').textContent().catch(() => 'none')}`)
  // drag on the ribbon
  await page.keyboard.press('l')
  const steps = page.locator('.score-step')
  const a = await steps.nth(2).boundingBox(); const b = await steps.nth(6).boundingBox()
  await page.mouse.move(a.x + 20, a.y + 40); await page.mouse.down()
  await page.mouse.move(b.x + 20, b.y + 40, { steps: 8 }); await page.mouse.up()
  await page.waitForTimeout(400)
  log.push(`ribbon drag loop chip: ${await page.locator('.loop-chip').textContent().catch(() => 'none')}`)
  await shot(page, 'd-08-practice-loop-ribbon-drag')

  // a real sequence run on a built-in song -> session + result card
  await go(page, '/practice/evening-air')
  await page.locator('.version-tabs button', { hasText: '按键序列' }).click()
  await page.locator('.practice-start').click()
  const chords = [[60, 64, 67], [67, 71, 74], [69, 72, 76], [65, 69, 72]]
  for (const [index, chord] of chords.entries()) {
    if (index === 2) { await press(page, [61]); await page.waitForTimeout(150) }
    await press(page, chord)
    await page.waitForTimeout(1700)
  }
  await page.waitForTimeout(600)
  await shot(page, 'd-09-practice-result-card')
  log.push(`result card: ${(await page.locator('.result-card h2').textContent().catch(() => 'none'))}`)
  await page.locator('.result-card .icon-button').click()
  await go(page, '/')
  await shot(page, 'd-10-dashboard-with-session')
  await shot(page, 'd-10b-dashboard-full', true)

  // library
  await go(page, '/library')
  await shot(page, 'd-11-library')
  await page.locator('tr.song-row').nth(3).click({ position: { x: 300, y: 20 } })
  await page.waitForTimeout(800)
  await shot(page, 'd-12-library-drawer')
  await page.locator('.drawer-form select').first().selectOption('D 大调').catch(() => undefined)
  await page.waitForTimeout(200)
  await shot(page, 'd-12b-library-drawer-editing')
  await page.locator('.song-drawer .icon-button[aria-label="关闭详情"]').click()
  // playlist
  await page.locator('.collection-new').click()
  await page.keyboard.type('本周练习')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(400)
  await go(page, '/library')
  for (const index of [0, 1, 3]) {
    await page.locator('.row-menu-button').nth(index).click()
    await page.locator('.row-menu button', { hasText: '本周练习' }).click()
    await page.waitForTimeout(150)
  }
  await page.locator('.row-menu-button').nth(4).click()
  await page.waitForTimeout(200)
  await shot(page, 'd-13-library-row-menu')
  await page.keyboard.press('Escape')
  await page.locator('.star-button').nth(3).click()
  await page.locator('.collection-nav button', { hasText: '本周练习' }).click()
  await page.waitForTimeout(500)
  await shot(page, 'd-14-library-playlist')
  await page.locator('.list-actions .primary-button').click()
  await page.waitForTimeout(1500)
  await shot(page, 'd-15-practice-playlist-mode')

  // import: MIDI -> save -> toast
  await go(page, '/import')
  await shot(page, 'd-16-import-empty')
  await page.locator('.drop-zone input[type=file]').setInputFiles(MIDI)
  await page.waitForTimeout(600)
  await shot(page, 'd-17-import-midi')
  await page.locator('.create-practice').click()
  await page.waitForTimeout(1200)
  await shot(page, 'd-18-import-saved-toast')
  await page.locator('.drop-zone input[type=file]').setInputFiles(AUDIO)
  await page.waitForTimeout(800)
  await shot(page, 'd-19-import-audio-outputs')
  await page.locator('.output-card', { hasText: '只要和弦' }).click()
  await page.waitForTimeout(300)
  await shot(page, 'd-19b-import-audio-chords-unsupported')

  // delete the throwaway import with undo
  await go(page, '/library')
  const row = page.locator('tr.song-row', { hasText: 'motiflab-upload-test' }).first()
  await row.locator('.row-menu-button').click()
  await page.locator('.row-menu button', { hasText: '删除' }).click()
  await page.waitForTimeout(300)
  await shot(page, 'd-20-library-delete-confirm')
  await page.locator('.confirm-dialog .primary-button').click()
  await page.waitForTimeout(400)
  await shot(page, 'd-21-library-deleted-undo-toast')
  await page.locator('.toast-action', { hasText: '撤销' }).click()
  await page.waitForTimeout(300)
  log.push(`after undo rows with test song: ${await page.locator('tr.song-row', { hasText: 'motiflab-upload-test' }).count()}`)
  // delete for real and wait past the undo window
  await page.locator('tr.song-row', { hasText: 'motiflab-upload-test' }).first().locator('.row-menu-button').click()
  await page.locator('.row-menu button', { hasText: '删除' }).click()
  await page.locator('.confirm-dialog .primary-button').click()
  await page.waitForTimeout(11000)

  // lab and settings pages
  for (const [path, name] of [['/learn', 'd-22-learn'], ['/theory', 'd-23-theory'], ['/studio', 'd-24-studio'], ['/devices', 'd-25-devices']]) {
    await go(page, path, 900)
    await shot(page, name)
  }
  await page.locator('.midi-connect-button').click()
  await page.waitForTimeout(800)
  await shot(page, 'd-26-midi-popover-denied')
  await page.keyboard.press('Escape')
  await go(page, '/practice/evening-air')
  await page.locator('.practice-heading .compact-button', { hasText: '沉浸练习' }).click()
  await page.waitForTimeout(600)
  await shot(page, 'd-27-practice-immersive')
}

/* ---------------- one-screen checks ---------------- */
for (const [w, h] of [[1440, 900], [1280, 800], [1512, 982]]) {
  const { page } = await context(w, h)
  for (const path of ['/practice', '/practice/evening-air', `/practice/${PIANO}`]) {
    await go(page, path, 1800)
    await fits(page, `${w}x${h} ${path}`)
  }
  if (w === 1280) {
    await shot(page, 'l-01-1280-practice-long-score')
    await go(page, '/practice', 1500)
    await shot(page, 'l-02-1280-practice-free-play')
    await go(page, '/library', 1200)
    await shot(page, 'l-03-1280-library')
    await go(page, '/', 1200)
    await shot(page, 'l-04-1280-dashboard')
    await go(page, '/import', 1200)
    await shot(page, 'l-05-1280-import')
  }
}

/* ---------------- mobile 390 x 844 ---------------- */
{
  const { page } = await context(390, 844)
  await go(page, '/')
  await shot(page, 'm-01-dashboard')
  await page.locator('.mobile-menu').click()
  await page.waitForTimeout(300)
  await shot(page, 'm-02-nav-open')
  await page.locator('.primary-nav a', { hasText: '曲库' }).click()
  await page.waitForTimeout(700)
  await page.locator('.mobile-menu').click()
  await page.waitForTimeout(300)
  await page.goBack()
  await page.waitForTimeout(800)
  const scrim = await page.locator('.nav-scrim').count()
  log.push(`G7 mobile: scrim after history back = ${scrim}`)
  if (scrim) fail.push('mobile drawer stays open after back')
  await shot(page, 'm-03-after-back-drawer-closed')
  await go(page, '/library')
  await shot(page, 'm-04-library')
  await page.locator('tr.song-row').first().click({ position: { x: 150, y: 20 } })
  await page.waitForTimeout(700)
  await shot(page, 'm-05-library-drawer')
  await go(page, '/practice')
  await shot(page, 'm-06-practice-free-play')
  await page.locator('.compact-button.primary').click()
  await page.waitForTimeout(300)
  await shot(page, 'm-07-song-picker')
  await go(page, `/practice/${PIANO}`)
  await shot(page, 'm-08-practice-song')
  await shot(page, 'm-08b-practice-song-full', true)
  await go(page, '/import')
  await page.locator('.drop-zone input[type=file]').setInputFiles(AUDIO)
  await page.waitForTimeout(500)
  await shot(page, 'm-09-import-audio', true)
  for (const [path, name] of [['/learn', 'm-10-learn'], ['/devices', 'm-11-devices']]) {
    await go(page, path, 900)
    await shot(page, name)
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
  if (overflow) fail.push('mobile horizontal overflow on devices')
}

await browser.close()
console.log(log.join('\n'))
console.log(fail.length ? `PROBLEMS:\n${fail.join('\n')}` : 'no page errors')
