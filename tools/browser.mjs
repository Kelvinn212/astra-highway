// Run after npm run build. Chrome plays the production bundle with fresh storage.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { launchChrome } from './chrome.mjs'
import { preview } from 'vite'

const errors = []
const stats = (page) => page.evaluate(() => window.astra.stats())
const screenshot = (page, name) => page.screenshot({ path: '.qa/browser-' + name + '.png', scale: 'css' })

async function load(browser, url, options) {
  const page = await browser.newPage(options)
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  page.on('pageerror', (err) => errors.push(err.stack || err.message))
  page.on('crash', () => errors.push('Page crashed'))
  page.on('requestfailed', (req) => errors.push(req.url() + ' ' + req.failure()?.errorText))
  page.on('response', (res) => {
    if (res.status() >= 400) errors.push(res.status() + ' ' + res.url())
  })
  // Only the adaptive-quality test changes timestamps, after the first draw.
  // Its simulated slow display is independent of the live benchmark.
  await page.addInitScript(() => {
    const nativeRAF = window.requestAnimationFrame.bind(window)
    let clock = 0
    window.requestAnimationFrame = (callback) =>
      nativeRAF((time) => {
        clock = window.testInterval && clock ? clock + window.testInterval : time
        callback(clock)
      })
  })
  await page.goto(url)
  await page.waitForFunction(() => !!window.astra)
  await page.evaluate(() => document.fonts.ready)
  assert.ok(await page.isVisible('#hud'))
  assert.ok(await page.isHidden('#loading'))
  const start = await stats(page)
  assert.ok(start.calls > 0 && start.triangles > 0 && start.textures > 0)
  assert.ok(!start.active && !start.paused && start.metres === 0)
  return page
}

async function settings(page) {
  await page.click('#sound')
  assert.equal(await page.getAttribute('#sound', 'aria-label'), 'Unmute sound')
  await page.keyboard.press('m')
  assert.equal(await page.getAttribute('#sound', 'aria-label'), 'Mute sound')
  await page.click('#settings')
  assert.equal(await page.textContent('#title'), 'Settings')
  assert.equal(await page.inputValue('#quality'), '-1')
  assert.ok(await page.isVisible('#quality:focus'))
  const levels = ['Low', 'Medium', 'High', 'Ultra']
  for (const [level, label] of levels.entries()) {
    const before = await stats(page)
    await page.selectOption('#quality', { label })
    await page.waitForFunction((n) => window.astra.stats().totalFrames > n, before.totalFrames)
    assert.equal((await stats(page)).level, level)
    assert.equal(await page.evaluate(() => localStorage.getItem('astra/quality')), String(level))
  }
  await page.selectOption('#quality', '-1')
  await page.selectOption('#shadow', '0')
  assert.equal(await page.evaluate(() => localStorage.getItem('astra/shadow')), '0')
  await page.selectOption('#shadow', '-1')
  await page.check('#mute')
  assert.equal(await page.evaluate(() => localStorage.getItem('astra/mute')), '1')
  const volume = Number(await page.inputValue('#volume'))
  await page.press('#volume', 'ArrowRight')
  assert.equal(await page.evaluate(() => localStorage.getItem('astra/volume')), String(volume + 1))
  assert.ok(!(await page.isChecked('#mute')))
  await page.check('#display')
  await page.waitForFunction(() => document.querySelector('#perf').textContent.includes('draws'))
  await page.uncheck('#display')
  await screenshot(page, 'settings')
  await page.click('#resume')
  assert.ok(!(await stats(page)).paused)
}

async function restart(page) {
  await page.click('#pause')
  await page.click('#restart')
  const state = await stats(page)
  assert.ok(!state.active && !state.paused)
  assert.equal(state.metres + state.impacts + state.misses, 0)
  assert.equal(await page.textContent('#score'), '000000')
  assert.equal(await page.textContent('#combo'), '×1')
  assert.equal(await page.textContent('#notice'), '')
}

async function desktop(page) {
  await screenshot(page, 'desktop')
  await settings(page)
  const { keyboard } = page
  await keyboard.down('w')
  await keyboard.down('d')
  await page.waitForFunction(() => {
    const { drive, camera } = window.astra
    return (
      drive.throttle &&
      drive.direction === 1 &&
      drive.speed > 32 &&
      drive.cars[0].z > -8.3 &&
      drive.x > 0 &&
      camera.position.x > 0.2
    )
  })
  await keyboard.up('d')
  await keyboard.up('w')
  await keyboard.down('s')
  await keyboard.down('a')
  await page.waitForFunction(() => {
    const { drive, camera } = window.astra
    return drive.brake && drive.direction === -1 && drive.speed < 32 && camera.position.x < -0.1
  })
  await keyboard.up('a')
  await keyboard.up('s')
  await keyboard.press('Escape')
  assert.equal(await page.textContent('#title'), 'Paused')
  const frozen = await stats(page)
  assert.ok(frozen.paused && frozen.metres > 0)
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  )
  assert.equal((await stats(page)).metres, frozen.metres)
  await keyboard.press('p')
  await page.waitForFunction((m) => window.astra.drive.metres > m, frozen.metres)
  await restart(page)

  // Trigger the left key release at a travel distance, avoiding timer jitter
  // during this close pass. All simulation and camera state stays read-only.
  await page.evaluate(() => {
    function releaseAtDistance() {
      if (window.astra.drive.metres < 4.5) requestAnimationFrame(releaseAtDistance)
      else window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyA', key: 'a' }))
    }
    requestAnimationFrame(releaseAtDistance)
  })
  await keyboard.down('a')
  await keyboard.down('w')
  await page.waitForFunction(
    () => window.astra.drive.misses === 1 && document.querySelector('#combo').textContent === '×2',
  )
  await keyboard.up('a')
  assert.match(await page.textContent('#notice'), /near miss +[+]200/i)
  assert.ok(Number(await page.textContent('#score')) >= 200)
  assert.ok(Number(await page.textContent('#distance')) > 0)
  await screenshot(page, 'pass')
  await keyboard.up('w')
  await restart(page)

  // Stay in the starting lane and catch the slower lead car.
  await keyboard.down('w')
  await page.waitForFunction(() => window.astra.drive.impacts === 1)
  await keyboard.up('w')
  assert.match(await page.textContent('#notice'), /collision/i)
  assert.ok(await page.evaluate(() => window.astra.drive.speed < 30))
  await screenshot(page, 'collision')
  await restart(page)
  console.log(
    'Desktop passed. Graphics, audio controls, WASD, camera, traffic, pause, restart, near miss and collision.',
  )
}

async function testAdaptive(page) {
  await page.keyboard.down('ArrowUp')
  const start = await stats(page)
  await page.evaluate(() => {
    window.testInterval = 1000 / 25
  })
  await page.waitForFunction(() => window.astra.stats().scale < 1, null, { polling: 80 })
  const low = await stats(page)
  assert.equal(low.level, 0)
  assert.ok(low.width < start.width && low.height < start.height && low.metres > start.metres)
  assert.ok(await page.evaluate(() => window.astra.drive.throttle && window.astra.drive.cars.length === 48))
  await page.evaluate(() => {
    window.testInterval = 1000 / 60
  })
  await page.waitForFunction((scale) => window.astra.stats().scale > scale, low.scale, { polling: 80 })
  await page.keyboard.up('ArrowUp')
  console.log('Auto lowered detail and resolution at a simulated 25 FPS and began recovery at 60 FPS.')
}

async function mobile(page) {
  await screenshot(page, 'portrait')
  assert.ok(await page.isHidden('#tips'))
  const session = await page.context().newCDPSession(page)
  // Send actual simultaneous touches to exercise pointer capture and release.
  async function hold(keys) {
    const touchPoints = []
    for (const key of keys) {
      const button = page.locator('#touch [data-key=Key' + key + ']')
      const box = await button.boundingBox()
      assert.ok(box && box.width >= 44 && box.height >= 44)
      touchPoints.push({ id: touchPoints.length, x: box.x + box.width / 2, y: box.y + box.height / 2 })
    }
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints })
  }
  async function lift() {
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await page.waitForFunction(() => {
      const { drive } = window.astra
      return (
        !drive.throttle && !drive.brake && drive.direction === 0 && !document.querySelector('#touch .pressed')
      )
    })
  }
  await hold('WD')
  await page.waitForFunction(() => {
    const { drive, camera } = window.astra
    return drive.throttle && drive.direction === 1 && drive.speed > 32 && camera.position.x > 0.2
  })
  await lift()
  await hold('SA')
  await page.waitForFunction(() => {
    const { drive, camera } = window.astra
    return drive.brake && drive.direction === -1 && drive.speed < 32 && camera.position.x < -0.1
  })
  await lift()
  await page.tap('#pause')
  assert.ok((await stats(page)).paused)
  await page.tap('#resume')
  assert.ok(!(await stats(page)).paused)
  await page.tap('#pause')
  await page.tap('#restart')
  await page.setViewportSize({ width: 844, height: 390 })
  await page.waitForFunction(() => window.astra.camera.aspect > 2)
  await screenshot(page, 'landscape')
  await hold('W')
  await page.waitForFunction(() => window.astra.drive.speed > 32)
  await lift()
  console.log(
    'Mobile emulation passed. Portrait, landscape, simultaneous steering and pedals, pause, resume and restart.',
  )
}

await mkdir('.qa', { recursive: true })
const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false }, logLevel: 'error' })
let browser
try {
  const url = 'http://127.0.0.1:' + server.httpServer.address().port + '/?diagnostics'
  browser = await launchChrome()
  const pc = await load(browser, url, { viewport: { width: 1280, height: 800 } })
  await desktop(pc)
  await testAdaptive(pc)
  await pc.close()
  const phone = await load(browser, url, {
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  })
  await mobile(phone)
  await phone.close()
} finally {
  await browser?.close()
  await server.close()
  assert.deepEqual(errors, [], 'Chrome reported browser, console or resource errors')
}
console.log('No browser, console or resource errors. Screenshots saved to .qa/browser-*.png.')
