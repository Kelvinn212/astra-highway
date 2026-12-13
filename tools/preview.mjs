import { launchChrome } from './chrome.mjs'
import { mkdirSync } from 'node:fs'
const browser = await launchChrome()
mkdirSync('.qa', { recursive: true })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.on('console', (m) => console.log(m.type(), m.text()))
  page.on('pageerror', (m) => console.error(m))
  page.on('requestfailed', (r) => console.error(r.url()))
  await page.goto((process.env.URL || 'http://localhost:4184/') + '?diagnostics')
  await page.waitForFunction(() => !!window.astra, null, { timeout: 15000 })
  console.log(
    await page.evaluate(() => {
      const gl = astra.renderer.getContext()
      return [
        gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),
        astra.stats(),
      ]
    }),
  )
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [844, 390],
    [1024, 768],
  ]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(330)
    await page.screenshot({ path: '.qa/desktop' + width + '.png' })
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.keyboard.down('w')
  await page.waitForTimeout(1100)
  console.log(await page.evaluate(() => astra.stats()))
  await page.screenshot({ path: '.qa/run.png' })
  await page.waitForTimeout(2200)
  console.log(await page.evaluate(() => astra.stats()))
  await page.keyboard.up('w')
  await page.keyboard.press('Escape')
  await page.screenshot({ path: '.qa/pause.png' })
} finally {
  await browser.close()
}
