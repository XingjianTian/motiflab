// UX phase 2 visual QA (light + dark, 1440x900 / 1280x800 / 390x844).
// Run against a dev server whose MOTIFLAB_LIBRARY_DIR is a temporary copy of the library:
//   QA_OUT=... QA_MIDI=... QA_BASE=http://localhost:5190/motiflab/# node scripts/qa-ux-phase2.mjs
import { chromium } from '@playwright/test'

const BASE = process.env.QA_BASE ?? 'http://localhost:5190/motiflab/#'
const OUT = process.env.QA_OUT
const MIDI = process.env.QA_MIDI
const PIANO = 'leadsheet-884e7075-shiyuxian_full_piano'
const log = []
const fail = []
const browser = await chromium.launch({ channel: 'chrome' })

async function open(width, height, scheme) {
  const ctx = await browser.newContext({ locale: 'zh-CN', viewport: { width, height }, colorScheme: scheme })
  const page = await ctx.newPage()
  page.on('pageerror', (error) => fail.push(`${scheme} ${width}: pageerror ${error.message}`))
  page.on('console', (message) => { if (message.type() === 'error' && !/MIDI|favicon|WebGL|GPU|ERR_/i.test(message.text())) fail.push(`${scheme} ${width}: ${message.text().slice(0, 160)}`) })
  return { ctx, page }
}
const go = async (page, path, wait = 1500) => { await page.goto(`${BASE}${path}`); await page.waitForTimeout(wait) }
const shot = async (page, name, full = false) => { await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: full }); log.push(name) }
const press = (page, notes) => page.evaluate((list) => {
  const keys = document.querySelectorAll('.instrument-stage__fallback-key')
  list.forEach((midi) => keys[midi - 36]?.click())
}, notes)
const fits = async (page, label) => {
  const m = await page.evaluate(() => ({ h: document.documentElement.scrollHeight, ih: innerHeight, w: document.documentElement.scrollWidth, iw: innerWidth,
    bottom: Math.round(document.querySelector('.practice-feedback')?.getBoundingClientRect().bottom ?? 0) }))
  const ok = m.h <= m.ih && m.w <= m.iw
  log.push(`${label}: page ${m.w}x${m.h} in ${m.iw}x${m.ih}, feedback bottom ${m.bottom} ${ok ? 'FITS' : 'OVERFLOWS'}`)
  if (!ok) fail.push(`${label} overflows`)
}

for (const scheme of ['light', 'dark']) {
  const t = scheme === 'light' ? 'l' : 'd'

  /* ---------- 1440 x 900 ---------- */
  {
    const { page } = await open(1440, 900, scheme)
    await go(page, '/')
    await shot(page, `${t}-1440-01-dashboard`)
    await shot(page, `${t}-1440-01b-dashboard-full`, true)

    // practice: toolbar, settings popover, shortcut overlay
    await go(page, `/practice/${PIANO}`, 2200)
    await shot(page, `${t}-1440-02-practice-song`)
    if (scheme === 'light') {
      await page.locator('.settings-popover-root .icon-button').click()
      await page.waitForTimeout(200)
      await shot(page, `${t}-1440-03-practice-settings`)
      await page.locator('.settings-popover-root .icon-button').click()
      // tempo while running (score player retime) and the out-of-range arrows on a 49-key board
      await page.locator('.practice-start').click()
      await page.waitForTimeout(600)
      await page.keyboard.press(']')
      await page.waitForTimeout(400)
      log.push(`tempo after ] while running: ${await page.locator('.tempo-control output').first().textContent()}`)
      await page.locator('.practice-start').click()
      await page.keyboard.press('Shift+?')
      await page.waitForTimeout(300)
      await shot(page, `${t}-1440-04-shortcuts`)
      await page.keyboard.press('Escape')
      // step mode + right hand (P5)
      await page.locator('.segmented[aria-label="节奏"] button', { hasText: '一步一步' }).click()
      await page.locator('.segmented[aria-label="声部"] button', { hasText: '右手' }).click()
      await page.waitForTimeout(400)
      await shot(page, `${t}-1440-05-practice-step-right-hand`)
      // fit keyboard to the song (P7)
      await page.locator('.settings-popover-root .icon-button').click()
      await page.locator('.practice-settings .segmented button', { hasText: '按曲目' }).click()
      await page.keyboard.press('Escape')
      await page.waitForTimeout(800)
      await shot(page, `${t}-1440-06-practice-keyboard-fit-song`)
      await page.locator('.settings-popover-root .icon-button').click()
      await page.locator('.practice-settings .segmented button', { hasText: '49' }).click()
      await page.keyboard.press('Escape')
    }
    // immersive (P9)
    await page.keyboard.press('f')
    await page.waitForTimeout(700)
    await shot(page, `${t}-1440-07-practice-immersive`)
    await page.mouse.move(10, 10)
    await page.waitForTimeout(3200)
    log.push(`${scheme} immersive controls hidden after idle: ${await page.locator('.immersive-controls.hidden').count() === 1}`)
    await shot(page, `${t}-1440-07b-practice-immersive-idle`)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(300)

    // free play with the 30-second recorder
    await go(page, '/practice', 1800)
    await press(page, [60, 64, 67])
    await page.waitForTimeout(800)
    await press(page, [62, 65, 69, 72])
    await page.waitForTimeout(300)
    await shot(page, `${t}-1440-08-free-play-recorder`)

    // library: versions, selection, storage popover
    await go(page, '/library', 1500)
    await page.locator('.select-cell input').nth(1).click()
    await page.locator('.select-cell input').nth(3).click({ modifiers: ['Shift'] })
    await page.waitForTimeout(200)
    await shot(page, `${t}-1440-09-library-batch`)
    await page.locator('.batch-bar .text-button').click()
    await page.locator('.storage-chip').click()
    await page.waitForTimeout(200)
    await shot(page, `${t}-1440-10-library-storage`)
    await page.keyboard.press('Escape')

    // import: MIDI tracks
    await go(page, '/import', 1200)
    await page.locator('.drop-zone input[type=file]').setInputFiles(MIDI)
    await page.waitForTimeout(700)
    await shot(page, `${t}-1440-11-import-midi`, true)

    await go(page, '/learn', 1000)
    await shot(page, `${t}-1440-12-learn`)

    // theory tabs
    await go(page, '/theory', 1000)
    await page.locator('.piano-key').nth(12).dispatchEvent('pointerdown')
    await page.locator('.piano-key').nth(16).dispatchEvent('pointerdown')
    await page.locator('.piano-key').nth(19).dispatchEvent('pointerdown')
    await page.waitForTimeout(300)
    await shot(page, `${t}-1440-13-theory-detect`)
    for (const [tab, name] of [['调内和弦', 'key'], ['五度圈', 'circle'], ['音阶与调式', 'scales'], ['和弦进行', 'progressions'], ['练耳', 'ear'], ['曲中和弦', 'song-chords']]) {
      await page.locator('.theory-tabs button', { hasText: tab }).click()
      await page.waitForTimeout(300)
      if (name === 'ear') { await page.locator('.ear-panel .primary-button').click(); await page.waitForTimeout(300); await page.locator('.ear-options button').first().click(); await page.waitForTimeout(200) }
      if (name === 'circle') { await page.locator('.circle-key.major').nth(1).click(); await page.waitForTimeout(200) }
      await shot(page, `${t}-1440-14-theory-${name}`)
    }

    // studio: new arrangement from a song, play
    await go(page, '/studio', 1000)
    if (await page.locator('.new-arrangement').count()) {
      await page.locator('.new-arrangement .select-box select').selectOption({ label: '诗与娴' }).catch(() => undefined)
      await page.locator('.new-arrangement .primary-button').click()
      await page.waitForTimeout(800)
    }
    await page.locator('.studio-transport .primary-button').click()
    await page.waitForTimeout(1200)
    await shot(page, `${t}-1440-15-studio-playing`)
    await page.locator('.studio-transport .primary-button').click()
    await shot(page, `${t}-1440-15b-studio-full`, true)

    await go(page, '/devices', 900)
    await shot(page, `${t}-1440-16-devices`)
    if (scheme === 'light') {
      await page.locator('.device-config', { hasText: 'TempoPAD' }).click()
      await page.waitForTimeout(300)
      await shot(page, `${t}-1440-16b-devices-c16`)
    }
    await go(page, '/settings', 900)
    await shot(page, `${t}-1440-17-settings`, true)
  }

  /* ---------- one-screen checks + 1280 shots ---------- */
  for (const [w, h] of [[1440, 900], [1280, 800], [1512, 982]]) {
    const { page } = await open(w, h, scheme)
    for (const path of ['/practice', '/practice/evening-air', `/practice/${PIANO}`]) {
      await go(page, path, 1800)
      await fits(page, `${scheme} ${w}x${h} ${path}`)
    }
    if (w === 1280) {
      await shot(page, `${t}-1280-01-practice-long-score`)
      for (const [path, name] of [['/', 'dashboard'], ['/library', 'library'], ['/import', 'import'], ['/learn', 'learn'], ['/theory', 'theory'], ['/studio', 'studio'], ['/devices', 'devices'], ['/settings', 'settings'], ['/practice', 'free-play']]) {
        await go(page, path, 1300)
        await shot(page, `${t}-1280-${name}`)
      }
    }
  }

  /* ---------- 390 x 844 ---------- */
  {
    const { page } = await open(390, 844, scheme)
    for (const [path, name] of [['/', 'dashboard'], ['/library', 'library'], [`/practice/${PIANO}`, 'practice'], ['/practice', 'free-play'], ['/learn', 'learn'], ['/theory', 'theory'], ['/studio', 'studio'], ['/devices', 'devices'], ['/settings', 'settings'], ['/import', 'import']]) {
      await go(page, path, 1500)
      await shot(page, `${t}-390-${name}`)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)
      if (overflow) fail.push(`${scheme} 390 ${path}: horizontal overflow`)
    }
    await go(page, `/practice/${PIANO}`, 1500)
    await shot(page, `${t}-390-practice-full`, true)
  }
}

await browser.close()
console.log(log.join('\n'))
console.log(fail.length ? `PROBLEMS:\n${fail.join('\n')}` : 'no page errors')
