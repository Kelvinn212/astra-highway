import './style.css'
import * as T from 'three'
import { Drive, clamp, step } from './drive'
import { createHero } from './hero'
import { TrafficView } from './traffic'
import { DriveAudio } from './audio'
import { loadSurfaces, world } from './world'
import { el, hud } from './hud'

const levels = ['Low', 'Medium', 'High', 'Ultra']
const caps = [0.82, 1.04, 1.42, 2]
const pixels = [940000, 1580000, 2580000, 4400000]
const controlKeys = [
  'KeyW',
  'KeyS',
  'KeyA',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
]
const formatError = (error: unknown) => {
  el('loading').hidden = false
  el('loading').textContent = 'Unable to load the highway. Check WebGL 2 support and reload.'
  console.error(error)
}
// compileAsync prepares shader programs. Also let the GPU finish the first
// uploads and environment filtering before starting the simulation clock.
async function waitForFirstFrame(gl: WebGL2RenderingContext) {
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
  if (!fence) return
  gl.flush()
  const deadline = performance.now() + 1800
  try {
    while (performance.now() < deadline && gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    }
  } finally {
    gl.deleteSync(fence)
  }
}
async function start() {
  const canvas = el<HTMLCanvasElement>('game')
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  })
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(47, 1, 0.115, 570)
  const drive = new Drive(),
    ui = hud(drive),
    audio = new DriveAudio()
  const panel = el<HTMLDialogElement>('panel'),
    select = el<HTMLSelectElement>('quality'),
    shadows = el<HTMLSelectElement>('shadow')
  const volume = el<HTMLInputElement>('volume'),
    mute = el<HTMLInputElement>('mute'),
    display = el<HTMLInputElement>('display'),
    sound = el('sound'),
    perf = el('perf')
  const keys = new Set<string>(),
    touch = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-key]'))
  const reduced = matchMedia('(prefers-reduced-motion:reduce)')
  let active = false,
    ready = false,
    paused = false,
    raf = 0,
    dirty = true,
    disposed = false
  const events = new AbortController(),
    options = { signal: events.signal }
  function read(name: string, fallback: string) {
    try {
      return localStorage.getItem('astra/' + name) ?? fallback
    } catch {
      return fallback
    }
  }
  function save(name: string, val: string) {
    try {
      localStorage.setItem('astra/' + name, val)
    } catch {
      /* private browsing */
    }
  }
  select.value = read('quality', '-1')
  shadows.value = read('shadow', '-1')
  volume.value = read('volume', '50')
  mute.checked = read('mute', '0') === '1'
  if (matchMedia('(pointer:coarse)').matches)
    el('instructions').textContent = 'Hold Gas or Brake while steering with your other thumb.'
  const hardware =
    (navigator.hardwareConcurrency || 4) <= 4 || renderer.capabilities.maxTextureSize < 8192 ? 1 : 2
  let shadowLevel = Number(shadows.value),
    preset = Number(select.value),
    level = preset < 0 ? hardware : preset,
    scale = 1
  let prev = 0,
    accumulator = 0,
    cameraX = 0,
    camSpeed = drive.speed,
    deltaSum = 0,
    samples = 0,
    slow = 0,
    fast = 0,
    hold = 0,
    report = 0
  let totalFrames = 0,
    fps = 0,
    frameTime = 0,
    pitch = 0
  const debug = new URLSearchParams(location.search).has('diagnostics')
  function resize() {
    const w = innerWidth,
      h = innerHeight
    camera.aspect = w / h
    const ratio = Math.min(devicePixelRatio, caps[level], Math.sqrt(pixels[level] / (w * h))) * scale
    const width = Math.max(1, Math.round(w * ratio)),
      height = Math.max(1, Math.round(h * ratio))
    if (canvas.width !== width || canvas.height !== height) renderer.setSize(width, height, false)
    camera.updateProjectionMatrix()
    dirty = true
  }
  function volumeChange() {
    audio.setVolume(mute.checked ? 0 : +volume.value / 100)
    sound.classList.toggle('muted', mute.checked)
    const name = mute.checked ? 'Unmute sound' : 'Mute sound'
    sound.setAttribute('aria-label', name)
    sound.title = name + ' (M)'
    save('mute', String(+mute.checked))
    save('volume', volume.value)
  }
  function toggleMute() {
    mute.checked = !mute.checked
    volumeChange()
    if (active) audio.unlock()
  }
  function apply() {
    shadowLevel = Number(shadows.value)
    save('shadow', shadows.value)
    save('quality', select.value)
    if (preset !== +select.value) {
      preset = +select.value
      level = preset < 0 ? hardware : preset
      scale = 1
      slow = fast = hold = samples = deltaSum = 0
      resize()
    }
    perf.hidden = !display.checked
    dirty = true
  }
  function resetKeys() {
    keys.clear()
    for (const b of touch) b.classList.remove('pressed')
    drive.direction = 0
    drive.throttle = drive.brake = false
  }
  function pause(settings = false) {
    if (paused || !ready) return
    paused = true
    resetKeys()
    audio.setPaused(true)
    el('summary').textContent =
      Math.floor(drive.score).toLocaleString('en-US') +
      ' points  /  ' +
      (drive.metres / 1000).toFixed(2) +
      ' km  /  ' +
      drive.misses +
      ' near misses'
    el('title').textContent = settings ? 'Settings' : 'Paused'
    select.options[0].textContent = preset < 0 ? 'Auto (' + levels[level] + ')' : 'Auto'
    panel.showModal()
    ;(settings ? select : el('resume')).focus()
  }
  function resume() {
    if (!paused) return
    paused = false
    panel.close()
    prev = 0
    dirty = true
    if (active) {
      audio.setPaused(false)
      audio.unlock()
    }
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  }
  function restart() {
    drive.reset()
    resetKeys()
    pitch = cameraX = accumulator = 0
    camSpeed = drive.speed
    active = false
    el('tips').hidden = false
    ui.message('')
    ui.refresh(performance.now(), true)
    resume()
  }
  function controls() {
    if (!active) {
      audio.setPaused(false)
      active = true
      el('tips').hidden = true
      if (!prev) prev = performance.now() - step * 1000
    }
    drive.throttle = keys.has('KeyW') || keys.has('ArrowUp')
    drive.brake = keys.has('KeyS') || keys.has('ArrowDown') || keys.has('Space')
    drive.direction =
      Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'))
  }
  function press(key: string) {
    keys.add(key)
    controls()
    audio.unlock()
  }
  function release(key: string) {
    if (keys.delete(key)) controls()
  }
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (!e.repeat) {
          e.preventDefault()
          if (paused) resume()
          else pause()
        }
        return
      }
      if (paused) return
      if (e.code === 'KeyM' && !e.repeat) {
        toggleMute()
        return
      }
      if (e.code === 'Space' && document.activeElement instanceof HTMLButtonElement) return
      if (controlKeys.includes(e.code)) {
        e.preventDefault()
        if (!e.repeat) press(e.code)
      }
    },
    options,
  )
  window.addEventListener('keyup', (e) => release(e.code), options)
  for (const b of touch) {
    b.tabIndex = -1
    const key = b.dataset.key!
    b.addEventListener(
      'pointerdown',
      (e) => {
        e.preventDefault()
        b.setPointerCapture(e.pointerId)
        b.classList.add('pressed')
        press(key)
      },
      options,
    )
    b.addEventListener(
      'lostpointercapture',
      () => {
        release(key)
        b.classList.remove('pressed')
      },
      options,
    )
    b.addEventListener('contextmenu', (e) => e.preventDefault(), options)
  }
  drive.onHit = () => {
    audio.crash()
    ui.message('Collision')
  }
  drive.onNear = (bonus) => {
    audio.nearMiss()
    ui.message('Near miss  +' + bonus)
  }
  drive.onPass = (side, speed) => audio.pass(clamp(side / 4, -1, 1), speed)
  el('resume').addEventListener('click', resume, options)
  el('restart').addEventListener('click', restart, options)
  el('settings').addEventListener('click', () => pause(true), options)
  el('pause').addEventListener('click', () => pause(), options)
  panel.addEventListener(
    'cancel',
    (e) => {
      e.preventDefault()
      resume()
    },
    options,
  )
  sound.addEventListener('click', toggleMute, options)
  mute.addEventListener('change', volumeChange, options)
  volume.addEventListener(
    'input',
    () => {
      mute.checked = false
      volumeChange()
    },
    options,
  )
  for (const input of [display, select, shadows]) input.addEventListener('change', apply, options)
  window.addEventListener('resize', resize, options)
  window.addEventListener(
    'blur',
    () => {
      if (active) pause()
    },
    options,
  )
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden && active) pause()
      prev = 0
      dirty = true
    },
    options,
  )
  canvas.addEventListener(
    'webglcontextlost',
    (e) => {
      e.preventDefault()
      pause()
    },
    options,
  )
  canvas.addEventListener(
    'webglcontextrestored',
    () => {
      dirty = true
    },
    options,
  )
  // Keep input listeners active while the model and compressed maps decode.
  const [carResult, mapResult] = await Promise.allSettled([createHero(), loadSurfaces(renderer)])
  if (carResult.status === 'rejected' || mapResult.status === 'rejected') {
    events.abort()
    audio.dispose()
    renderer.dispose()
    if (carResult.status === 'fulfilled') carResult.value.dispose()
    if (mapResult.status === 'fulfilled') {
      mapResult.value.sky.dispose()
      mapResult.value.asphalt.dispose()
    }
    throw carResult.status === 'rejected'
      ? carResult.reason
      : mapResult.status === 'rejected'
        ? mapResult.reason
        : new Error('Loading failed')
  }
  const hero = carResult.value,
    maps = mapResult.value
  const terrain = world(scene, maps),
    traffic = new TrafficView(scene)
  scene.add(hero.root)
  function adapt(dt: number) {
    // Hysteresis keeps a transient stall or a resolution change from
    // triggering a cascade of additional framebuffer resizes.
    if (hold > 0) {
      hold -= dt
      return
    }
    samples++
    deltaSum += Math.min(dt, 0.1)
    if (deltaSum < 1.2) return
    frameTime = (1000 * deltaSum) / samples
    fps = 1000 / frameTime
    samples = deltaSum = 0
    if (preset >= 0) return
    if (fps < 49) {
      slow++
      fast = 0
    } else if (fps > 57) {
      fast++
      slow = 0
    } else {
      slow = fast = 0
    }
    if ((slow >= 2 || fps < 35) && (level > 0 || scale > 0.7)) {
      if (level > 0) level--
      else scale = Math.max(0.7, scale - 0.15)
      slow = 0
      hold = 0.8
      resize()
    } else if (fast >= 7 && (scale < 1 || level < 3)) {
      if (scale < 1) scale = Math.min(1, scale + 0.15)
      else level++
      fast = 0
      hold = 2
      resize()
    }
  }
  function position(t: number, dt: number) {
    const metres = drive.previous + (drive.metres - drive.previous) * t,
      x = drive.px + (drive.x - drive.px) * t
    drive.interpolate(t)
    const portrait = clamp((1.23 - camera.aspect) * 1.42, 0, 1)
    const boost = reduced.matches ? 0 : clamp((camSpeed - 32) / 55, -0.3, 1)
    const shake = reduced.matches ? 0 : drive.knock * drive.knock * 0.05
    cameraX += (x - cameraX) * (1 - Math.exp(-dt * (10 + portrait * 10)))
    camSpeed += (drive.speed - camSpeed) * (1 - Math.exp(-dt * 4))
    hero.root.position.x = x
    hero.root.rotation.y = -drive.lateral * 0.011
    pitch += ((drive.brake && drive.speed > 0.5 ? -0.014 : 0) - pitch) * (1 - Math.exp(-dt * 16))
    hero.root.rotation.z = drive.lateral * 0.002
    hero.root.rotation.x = pitch
    hero.update(drive.speed, drive.brake, drive.steer, dt)
    camera.fov = 46 + portrait * 17 + boost * 4
    camera.position.set(
      cameraX + Math.sin(metres * 1.33) * shake,
      2.21 + portrait * 0.34 + Math.cos(metres * 1.5) * shake,
      6.43 + boost * 0.16 + portrait * 1.65,
    )
    camera.rotation.set(
      -0.158 - portrait * 0.008,
      (cameraX - x) * 0.052,
      reduced.matches ? 0 : -drive.lateral * 0.00092,
      'YXZ',
    )
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    traffic.update(drive.rendered, level, dt, camera, metres)
    terrain.update(
      metres,
      x,
      drive.speed,
      drive.brake,
      level,
      shadowLevel < 0 ? Math.min(level, 2) : shadowLevel,
    )
  }
  function render(now: number) {
    if (disposed) return
    raf = requestAnimationFrame(render)
    const dt = prev ? Math.max(0, (now - prev) * 0.001) : 0
    prev = now
    if ((paused || !active) && !dirty) return
    const elapsed = paused || !active ? 0 : Math.min(dt, 0.1)
    accumulator += elapsed
    while (accumulator >= step) {
      drive.advance()
      accumulator -= step
    }
    position(accumulator / step, elapsed)
    ui.refresh(now, dirty)
    dirty = false
    audio.update(drive.speed, drive.rpm, drive.throttle, drive.brake, drive.steer, elapsed)
    renderer.render(scene, camera)
    totalFrames++
    if (active && dt > 0 && !paused) adapt(dt)
    if (display.checked && now >= report) {
      const info = renderer.info
      perf.textContent =
        levels[level] +
        '  ' +
        canvas.width +
        '×' +
        canvas.height +
        '\n' +
        (fps ? Math.round(fps) + ' FPS   ' + frameTime.toFixed(1) + ' ms' : 'Sampling…') +
        '\n' +
        info.render.calls +
        ' draws   ' +
        info.memory.textures +
        ' textures'
      report = now + 480
    }
  }
  function dispose() {
    if (disposed) return
    disposed = true
    events.abort()
    cancelAnimationFrame(raf)
    audio.dispose()
    hero.dispose()
    traffic.dispose()
    terrain.dispose()
    renderer.dispose()
    scene.clear()
  }
  window.addEventListener(
    'pagehide',
    (e) => {
      if (!e.persisted) dispose()
    },
    options,
  )
  if (import.meta.hot) import.meta.hot.dispose(dispose)
  resize()
  volumeChange()
  position(1, 0)
  try {
    await renderer.compileAsync(scene, camera)
  } catch (error) {
    dispose()
    throw error
  }
  if (disposed) return
  renderer.render(scene, camera)
  await waitForFirstFrame(renderer.getContext() as WebGL2RenderingContext)
  if (disposed) return
  ui.refresh(0, true)
  prev = performance.now()
  ready = true
  el('loading').hidden = true
  el('hud').hidden = false
  if (debug)
    Object.assign(window, {
      astra: {
        drive,
        renderer,
        camera,
        dispose,
        stats: () => ({
          fps,
          frameTime,
          level,
          scale,
          totalFrames,
          paused,
          active,
          metres: drive.metres,
          impacts: drive.impacts,
          misses: drive.misses,
          calls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
          textures: renderer.info.memory.textures,
          geometries: renderer.info.memory.geometries,
          width: canvas.width,
          height: canvas.height,
        }),
      },
    })
  raf = requestAnimationFrame(render)
}
start().catch(formatError)
