// npm run build && DURATION=90 node tools/benchmark.mjs
import assert from 'node:assert/strict'
import { launchChrome } from './chrome.mjs'
import { preview } from 'vite'

const seconds = Number(process.env.DURATION ?? process.env.SECONDS ?? 90)
assert.ok(Number.isFinite(seconds) && seconds > 0, 'Set DURATION to a positive number of seconds')

// Test-only accounting of WebGL2 buffer allocations and texture storage. Inspect
// bindings only on storage allocation, never on normal draws or subimage updates.
// These are payload sizes. Driver padding, programs, framebuffers and browser
// compositing surfaces are outside this estimate.
function trackGL() {
  const gl = WebGL2RenderingContext.prototype
  const buffers = new Map(),
    textures = new Map(),
    unknownFormats = new Set()
  const memory = (window.glPayload = { bufferBytes: 0, textureBytes: 0, unknownFormats })
  function hook(name, track) {
    const original = gl[name]
    gl[name] = function (...args) {
      const result = original.apply(this, args)
      if (this.canvas.id === 'game') track(this, ...args)
      return result
    }
  }
  function assign(map, counter, object, size) {
    memory[counter] += size - (map.get(object) || 0)
    if (size) map.set(object, size)
    else map.delete(object)
  }
  hook('bufferData', (ctx, target, src, usage, offset = 0, length = 0) => {
    const binding =
      target === gl.ELEMENT_ARRAY_BUFFER ? gl.ELEMENT_ARRAY_BUFFER_BINDING : gl.ARRAY_BUFFER_BINDING
    const stride = src.BYTES_PER_ELEMENT || 1
    const bytes = typeof src === 'number' ? src : length ? length * stride : src.byteLength - offset * stride
    assign(buffers, 'bufferBytes', ctx.getParameter(binding), bytes)
  })
  hook('deleteBuffer', (_, buffer) => assign(buffers, 'bufferBytes', buffer, 0))
  hook('deleteTexture', (_, texture) => assign(textures, 'textureBytes', texture, 0))

  function textureBytes(format, width, height) {
    const pixels = width * height
    const blocks = Math.ceil(width / 4) * Math.ceil(height / 4)
    switch (format) {
      case gl.RED:
      case gl.R8:
        return pixels
      case gl.RG:
      case gl.RG8:
      case gl.R16F:
        return 2 * pixels
      case gl.RGB:
      case gl.RGB8:
      case gl.SRGB8:
        return 3 * pixels
      case gl.RGBA:
      case gl.RGBA8:
      case gl.SRGB8_ALPHA8:
      case gl.RG16F:
      case gl.R32F:
        return 4 * pixels
      case gl.RGBA16F:
      case gl.RG32F:
        return 8 * pixels
      case gl.RGBA32F:
        return 16 * pixels
      // BC1 and ETC1/ETC2 RGB, with linear and sRGB variants.
      case 0x83f0:
      case 0x83f1:
      case 0x8c4c:
      case 0x8c4d:
      case 0x8d64:
      case 0x9274:
      case 0x9275:
      case 0x9276:
      case 0x9277:
        return 8 * blocks
      // BC2/3/7, ASTC 4x4 and ETC2 RGBA.
      case 0x83f2:
      case 0x83f3:
      case 0x8c4e:
      case 0x8c4f:
      case 0x8e8c:
      case 0x8e8d:
      case 0x93b0:
      case 0x93d0:
      case 0x9278:
      case 0x9279:
        return 16 * blocks
      default:
        unknownFormats.add('0x' + format.toString(16))
        return 0
    }
  }
  function storage(ctx, target, levels, format, w, h, depth = 1) {
    const cube = target === gl.TEXTURE_CUBE_MAP
    const binding = cube
      ? gl.TEXTURE_BINDING_CUBE_MAP
      : target === gl.TEXTURE_3D
        ? gl.TEXTURE_BINDING_3D
        : target === gl.TEXTURE_2D_ARRAY
          ? gl.TEXTURE_BINDING_2D_ARRAY
          : gl.TEXTURE_BINDING_2D
    let bytes = 0
    for (let i = 0; i < levels; i++) {
      bytes += textureBytes(format, w, h) * depth * (cube ? 6 : 1)
      w = Math.max(1, w >> 1)
      h = Math.max(1, h >> 1)
      if (target === gl.TEXTURE_3D) depth = Math.max(1, depth >> 1)
    }
    assign(textures, 'textureBytes', ctx.getParameter(binding), bytes)
  }
  hook('texStorage2D', storage)
  hook('texStorage3D', storage)
  // Three uses mutable storage for its one-pixel fallback textures.
  hook('texImage2D', (ctx, target, level, format, w, h, ...rest) => {
    if (level !== 0) return
    if (target === gl.TEXTURE_CUBE_MAP_POSITIVE_X) target = gl.TEXTURE_CUBE_MAP
    else if (target !== gl.TEXTURE_2D) return
    const source = rest.length === 1 ? rest[0] : null
    storage(ctx, target, 1, format, source?.width ?? w, source?.height ?? h)
  })
  hook('texImage3D', (ctx, target, level, format, w, h, d) => storage(ctx, target, 1, format, w, h, d))
}

// Use the same timestamp as the game and verify a draw occurred on each rAF.
// Run the whole measurement in Chrome to avoid cross-process polling overhead.
function measure(duration) {
  const { drive, renderer, stats } = window.astra
  const memory = window.glPayload
  const gl = renderer.getContext()
  const debug = gl.getExtension('WEBGL_debug_renderer_info')
  const device = gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER)
  const intervals = []
  const keys = ['calls', 'triangles', 'textures', 'geometries', 'bufferBytes', 'textureBytes']
  const ranges = Object.fromEntries(keys.map((k) => [k, [Infinity, -Infinity]]))
  const quality = [],
    names = ['Low', 'Medium', 'High', 'Ultra']
  const targets = [-2.15, 1.9, 5.85, 2.05, -1.95, -5.85]
  let start,
    previous,
    previousFrame,
    lastQuality,
    missed = 0
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error('Timed out waiting for animation frames')),
      duration + 20000,
    )
    function sample(time) {
      const s = stats()
      if (s.paused || !s.active || !drive.throttle || gl.isContextLost()) {
        return reject(new Error('Driving stopped or context lost during benchmark'))
      }
      if (start === undefined) {
        start = time
      } else {
        intervals.push(time - previous)
        if (s.totalFrames !== previousFrame + 1) missed++
      }
      previous = time
      previousFrame = s.totalFrames
      const elapsed = time - start
      // Change lanes with the same steering, momentum and collision rules as play.
      const target = targets[Math.floor(elapsed / 1900) % targets.length]
      drive.direction = Math.max(-1, Math.min(1, (target - drive.x - drive.lateral * 0.09) * 2))
      for (const key of keys) {
        const v = s[key] ?? memory[key]
        if (v < ranges[key][0]) ranges[key][0] = v
        if (v > ranges[key][1]) ranges[key][1] = v
      }
      if (
        s.level !== lastQuality?.level ||
        s.width !== lastQuality.width ||
        s.height !== lastQuality.height
      ) {
        quality.push({ ms: Math.round(elapsed), preset: names[s.level], width: s.width, height: s.height })
        lastQuality = s
      }
      if (elapsed < duration) return requestAnimationFrame(sample)
      clearTimeout(timeout)
      resolve({
        device,
        elapsed,
        intervals,
        missed,
        ranges,
        quality,
        metres: s.metres,
        overtakes: drive.overtakes,
        impacts: s.impacts,
        misses: s.misses,
        unknownTextureFormats: [...memory.unknownFormats],
      })
    }
    requestAnimationFrame(sample)
  })
}

function timing(intervals, elapsed) {
  const sorted = intervals.toSorted((a, b) => a - b)
  const n = intervals.length
  const round = (v) => Number(v.toFixed(2))
  const percentile = (p) => round(sorted[Math.ceil(p * n) - 1])
  const windowMs = Math.min(elapsed / 3, 10000)
  function fpsFrom(end) {
    let count = 0,
      ms = 0
    while (ms < windowMs && count < n) {
      ms += intervals[end ? n - count - 1 : count]
      count++
    }
    return round((count * 1000) / ms)
  }
  return {
    seconds: round(elapsed / 1000),
    intervals: n,
    fps: round((n * 1000) / elapsed),
    comparisonSeconds: round(windowMs / 1000),
    firstFps: fpsFrom(false),
    lastFps: fpsFrom(true),
    intervalMs: {
      mean: round(elapsed / n),
      p95: percentile(0.95),
      p99: percentile(0.99),
      worst: percentile(1),
    },
    over25ms: sorted.filter((ms) => ms > 25).length,
    worstFrameIndex: intervals.indexOf(sorted[n - 1]),
  }
}

const errors = []
const viewport = { width: 1440, height: 900 }
const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false }, logLevel: 'error' })
let browser
try {
  browser = await launchChrome()
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('requestfailed', (req) => errors.push(req.url() + ' ' + req.failure()?.errorText))
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
  })
  await page.addInitScript(trackGL)
  await page.goto('http://127.0.0.1:' + server.httpServer.address().port + '/?diagnostics')
  await page.waitForFunction(() => Boolean(window.astra))
  await page.evaluate(() => document.fonts.ready)
  assert.equal(await page.inputValue('#quality'), '-1')
  await page.keyboard.down('w')
  const { intervals, elapsed, ...data } = await page.evaluate(measure, seconds * 1000)
  await page.keyboard.up('w')
  const cleanup = await page.evaluate(async () => {
    const { stats, dispose } = window.astra
    const before = stats().totalFrames
    dispose()
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const { totalFrames, textures, geometries } = stats()
    const { bufferBytes, textureBytes } = window.glPayload
    return { extraFrames: totalFrames - before, textures, geometries, bufferBytes, textureBytes }
  })
  console.log(
    JSON.stringify(
      {
        chrome: browser.version(),
        viewport,
        auto: true,
        ...timing(intervals, elapsed),
        ...data,
        cleanup,
        errors,
      },
      null,
      2,
    ),
  )
  assert.deepEqual(errors, [])
  assert.equal(data.missed, 0, 'Animation frames without corresponding game renders')
  assert.ok(data.metres > 0 && data.ranges.calls[0] > 0)
  assert.equal(
    cleanup.extraFrames + cleanup.geometries + cleanup.textures + cleanup.bufferBytes,
    0,
    'Game resources remain active',
  )
  // WebGLState owns one RGBA pixel each for 2D, 2D array, 3D and six cube faces.
  assert.ok(cleanup.textureBytes <= 36, 'Texture storage exceeds renderer fallback pixels after disposal')
} finally {
  await browser?.close()
  await server.close()
}
