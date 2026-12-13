const clamp01 = (n: number) => Math.max(0, Math.min(1, n))

// An uneven exhaust pulse train, looped over 24 four-stroke cycles at 2400 RPM.
// The two banks reach the tailpipes at slightly different times and levels.
function exhaust(ctx: AudioContext) {
  const buffer = ctx.createBuffer(1, Math.round(ctx.sampleRate * 1.2), ctx.sampleRate)
  const pcm = buffer.getChannelData(0)
  const bank = [1, 0.59, 0.64, 1.08, 0.55, 1, 0.92, 0.63]
  const period = pcm.length / 192
  const pulse = new Float32Array(Math.floor(period * 3))
  for (let i = 0; i < pulse.length; i++) {
    const t = i / ctx.sampleRate
    pulse[i] =
      Math.exp(-260 * t) * Math.sin(2 * Math.PI * 125 * t) +
      Math.exp(-470 * t) * Math.sin(2 * Math.PI * 345 * t) * 0.36 +
      Math.exp(-880 * t) * Math.sin(2 * Math.PI * 805 * t) * 0.18
  }
  let sum = 0
  for (let i = 0; i < 192; i++) {
    const weight = bank[i % 8]! * (0.83 + Math.random() * 0.32)
    const offset = Math.round(period * (i + (weight < 0.77 ? 0.095 : 0) + Math.random() * 0.08))
    for (let j = 0; j < pulse.length; j++) {
      const value = weight * pulse[j]!
      const index = (offset + j) % pcm.length
      pcm[index] = pcm[index]! + value
      sum += value
    }
  }
  const dc = sum / pcm.length
  for (let i = 0; i < pcm.length; i++) pcm[i] = pcm[i]! - dc
  return buffer
}

function createMix(ctx: AudioContext) {
  const output = ctx.createGain()
  output.gain.value = 0
  output.connect(ctx.destination)
  const sources: AudioScheduledSourceNode[] = []
  const noise = ctx.createBuffer(1, 2 * ctx.sampleRate, ctx.sampleRate)
  const pcm = noise.getChannelData(0)
  for (let i = 0; i < pcm.length; i++) pcm[i] = Math.random() * 2 - 1

  function loop(buffer: AudioBuffer, rate: number) {
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.loop = true
    source.playbackRate.value = rate
    sources.push(source)
    source.start()
    return source
  }
  function voice(source: AudioNode, destination: AudioNode = output) {
    const level = ctx.createGain()
    level.gain.value = 0
    source.connect(level).connect(destination)
    return level.gain
  }
  function filter(source: AudioNode, cutoff: number, q: number, type: BiquadFilterType = 'bandpass') {
    const band = ctx.createBiquadFilter()
    band.type = type
    band.Q.value = q
    band.frequency.value = cutoff
    source.connect(band)
    return band
  }
  function tone(frequency: number) {
    const oscillator = ctx.createOscillator()
    oscillator.frequency.value = frequency
    sources.push(oscillator)
    oscillator.start()
    return { freq: oscillator.frequency, level: voice(oscillator) }
  }

  const engine = loop(exhaust(ctx), 0.4)
  const muffler = filter(engine, 520, -2, 'lowpass')
  const gravel = loop(noise, 0.78)
  const wind = loop(noise, 1)
  const intake = filter(wind, 240, 1.1)
  const road = filter(gravel, 360, -2, 'lowpass')
  const brake = filter(gravel, 1290, 4.5)
  const lanes = [-0.84, 0.84].map((side) => {
    const pan = ctx.createStereoPanner()
    pan.pan.value = side
    pan.connect(output)
    const band = filter(wind, 500, 0.85)
    return { freq: band.frequency, level: voice(band, pan) }
  })
  return {
    output,
    sources,
    lanes,
    rate: engine.playbackRate,
    cutoff: muffler.frequency,
    motor: voice(muffler),
    intake: voice(intake),
    resonance: intake.frequency,
    road: voice(road),
    surface: road.frequency,
    air: voice(filter(wind, 1850, 0.72)),
    brake: voice(brake),
    squeal: brake.frequency,
    thump: tone(90),
    crunch: voice(filter(gravel, 760, 0.57)),
    ping: tone(880),
    overtone: tone(1320),
  }
}

function accent(level: AudioParam, now: number, peak: number, attack: number, duration: number) {
  level.cancelScheduledValues(now)
  level.setValueAtTime(level.value, now)
  level.linearRampToValueAtTime(peak, now + attack)
  level.exponentialRampToValueAtTime(0.0001, now + duration)
  level.setValueAtTime(0, now + duration + 0.001)
}

/** All looping and transient voices are reused. No audio graph changes during play. */
export class DriveAudio {
  private ctx: AudioContext | undefined
  private mix: ReturnType<typeof createMix> | undefined
  private paused = false
  private volume = 0.65
  private suspendTimer = 0
  private elapsed = 1
  private unlocked = false

  constructor() {
    // The first AudioContext may open an OS audio device synchronously. Do this
    // while loading assets, then keep the context suspended until a gesture.
    if (!window.AudioContext) return
    try {
      this.ctx = new AudioContext({ latencyHint: 'interactive' })
      void this.ctx.suspend().catch(() => {})
      this.mix = createMix(this.ctx)
      this.applyVolume()
    } catch {
      // Device limits or OS audio failures should never block the game.
      this.dispose()
    }
  }

  unlock() {
    if (!this.ctx) return
    this.unlocked = true
    if (this.paused) return
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {})
  }

  private applyVolume() {
    if (!this.ctx || !this.mix) return
    this.mix.output.gain.setTargetAtTime(this.paused ? 0 : this.volume, this.ctx.currentTime, 0.012)
  }

  setVolume(level: number) {
    this.volume = clamp01(level)
    this.applyVolume()
  }

  setPaused(paused: boolean) {
    this.paused = paused
    if (!this.ctx || !this.unlocked) return
    this.applyVolume()
    window.clearTimeout(this.suspendTimer)
    if (paused) {
      this.suspendTimer = window.setTimeout(() => {
        void this.ctx?.suspend().catch(() => {})
      }, 100)
    } else {
      this.elapsed = 1
      void this.ctx.resume().catch(() => {})
    }
  }

  update(speedMps: number, rpm: number, throttle: boolean, braking: boolean, steer: number, dt: number) {
    const mix = this.mix
    if (!mix || this.ctx?.state !== 'running' || this.paused) return
    // Smooth parameters on the audio thread, independent of display refresh rate.
    this.elapsed += dt
    if (this.elapsed < 1 / 60) return
    this.elapsed %= 1 / 60
    const now = this.ctx.currentTime
    const speed = clamp01(speedMps / 80)
    const rev = clamp01(rpm / 8800)
    const load = throttle && !braking ? 1 : 0
    const grip = clamp01(speedMps / 14) * ((braking ? 1 : 0) + 0.46 * Math.abs(steer) * speed)
    mix.rate.setTargetAtTime(Math.max(0.33, (rev * 8800) / 2400), now, 0.033)
    mix.cutoff.setTargetAtTime(390 + 730 * rev + 880 * load, now, 0.06)
    mix.motor.setTargetAtTime(0.11 + 0.065 * rev + 0.15 * load, now, 0.04)
    mix.resonance.setTargetAtTime(105 + rev * 265, now, 0.045)
    mix.intake.setTargetAtTime(0.09 + 0.18 * rev + 0.33 * load, now, 0.04)
    mix.surface.setTargetAtTime(290 + 600 * speed, now, 0.08)
    mix.road.setTargetAtTime(0.32 * Math.sqrt(speed) + 0.14 * grip, now, 0.055)
    mix.air.setTargetAtTime(0.12 * speed * speed, now, 0.1)
    mix.squeal.setTargetAtTime(995 + 750 * speed + 95 * Math.abs(steer), now, 0.035)
    mix.brake.setTargetAtTime(0.31 * grip, now, 0.04)
  }

  pass(side: number, relativeSpeedMps: number) {
    if (!this.mix || this.ctx?.state !== 'running' || this.paused) return
    const lane = this.mix.lanes[side < 0 ? 0 : 1]!
    const speed = clamp01(Math.abs(relativeSpeedMps) / 50)
    const now = this.ctx.currentTime
    lane.freq.cancelScheduledValues(now)
    lane.freq.setValueAtTime(720 + speed * 580, now)
    lane.freq.exponentialRampToValueAtTime(220, now + 0.42 - 0.15 * speed)
    accent(lane.level, now, 0.1 + speed * 0.56, 0.085 - speed * 0.052, 0.96 - 0.39 * speed)
  }

  crash() {
    if (!this.mix || this.ctx?.state !== 'running' || this.paused) return
    const now = this.ctx.currentTime
    const { thump, crunch } = this.mix
    thump.freq.cancelScheduledValues(now)
    thump.freq.setValueAtTime(142, now)
    thump.freq.exponentialRampToValueAtTime(39, now + 0.16)
    accent(thump.level, now, 0.33, 0.005, 0.44)
    accent(crunch, now, 0.91, 0.006, 0.7)
  }

  nearMiss() {
    if (!this.mix || this.ctx?.state !== 'running' || this.paused) return
    const now = this.ctx.currentTime
    accent(this.mix.ping.level, now, 0.068, 0.007, 0.26)
    accent(this.mix.overtone.level, now + 0.046, 0.04, 0.008, 0.27)
  }

  dispose() {
    window.clearTimeout(this.suspendTimer)
    if (this.mix) {
      this.mix.output.disconnect()
      for (const source of this.mix.sources) source.stop()
    }
    void this.ctx?.close().catch(() => {})
    this.mix = undefined
    this.ctx = undefined
  }
}
