import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'

// Prefer a testing build for timed runs. Some managed installations quit
// headless instances after a short idle timeout, even on a blank page.
function executable() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH
  if (existsSync(chromium.executablePath())) return chromium.executablePath()
  if (process.platform === 'darwin') {
    const root = join(homedir(), 'Library/Caches/ms-playwright')
    if (existsSync(root)) {
      for (const name of readdirSync(root).sort().reverse()) {
        if (!/^chromium-[0-9]+$/.test(name)) continue
        const file = join(
          root,
          name,
          'chrome-mac-' + (process.arch === 'arm64' ? 'arm64' : 'x64'),
          'Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
        )
        if (existsSync(file)) return file
      }
    }
  }
}
export function launchChrome() {
  const executablePath = executable()
  return chromium.launch({
    ...(executablePath ? { executablePath } : { channel: 'chrome' }),
    args: ['--enable-unsafe-swiftshader'],
  })
}
