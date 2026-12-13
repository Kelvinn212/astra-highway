/** All distances in metres. The origin follows the player, so the coordinates
 * involved in collisions remain small regardless of how long the run lasts. */
export const step = 1 / 120
export const laneWidth = 3.85
export const edge = laneWidth * 2.5 + 0.28
export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
const gears = [0, 17, 29, 42, 56, 72, 92]
const count = 48
class Car {
  x = 0
  z = 0
  yaw = 0
  kind = 0
  braking = false
  speed = 0
  px = 0
  pz = 0
  pyaw = 0
  lane = 0
  target = 0
  cruise = 0
  wait = 0
  gap = 99
  touching = false
}
export class Drive {
  cars = Array.from({ length: count }, () => new Car())
  rendered = Array.from({ length: count }, () => new Car())
  // Callbacks fire only on the simulation tick that registers the event.
  onPass = (side: number, speed: number) => {}
  onHit = () => {}
  onNear = (bonus: number) => {}
  x = 0
  px = 0
  metres = 0
  previous = 0
  speed = 0
  lateral = 0
  steer = 0
  gear = 3
  rpm = 0
  score = 0
  combo = 1
  timer = 0
  impacts = 0
  overtakes = 0
  misses = 0
  cooldown = 0
  knock = 0
  throttle = false
  brake = false
  direction = 0
  private seed = 0
  private tick = 0
  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0
    return this.seed / 4294967296
  }
  constructor() {
    this.reset()
  }
  reset() {
    this.seed = 7813
    this.tick = 0
    this.x =
      this.px =
      this.lateral =
      this.steer =
      this.direction =
      this.score =
      this.metres =
      this.previous =
        0
    this.throttle = this.brake = false
    this.combo = 1
    this.cooldown = this.timer = this.knock = this.impacts = this.overtakes = this.misses = 0
    this.speed = 32
    this.gear = 3
    this.revs()
    const first = [
      [-1, -8.3, 8],
      [1, -12.4, 1],
      [-2, -26, 15],
      [0, -42, 6],
      [2, -6.8, 0],
      [1, -51, 7],
      [-1, -65, 9],
      [2, -36, 13],
      [-2, -80, 3],
      [0, -93, 16],
    ]
    for (let i = 0; i < count; i++) {
      const c = this.cars[i],
        start = first[i]
      const lane = start ? start[0] : ((i * 3) % 5) - 2
      this.place(c, lane, start ? start[1] : -108 - (i - 10) * 9 - this.random() * 7)
      if (start) {
        c.kind = start[2]
        c.speed = c.cruise = 20 + this.random() * 6
      }
    }
    this.interpolate(1)
  }
  private place(c: Car, lane: number, z: number) {
    c.target = c.lane = lane
    c.px = c.x = lane * laneWidth
    c.pz = c.z = z
    c.pyaw = c.yaw = 0
    c.speed = c.cruise = 21 - lane * 2 + this.random() * 9
    c.wait = 2 + this.random() * 7
    c.kind = Math.floor(this.random() * 24)
    c.braking = c.touching = false
    c.gap = 99
  }
  private recycle(c: Car, ahead: boolean) {
    const start = Math.floor(this.random() * 5)
    // Leave room inside both recycle limits. Otherwise cars placed behind a
    // stopped player would be immediately recycled instead of driving past.
    for (let attempt = 0; attempt < 2; attempt++, ahead = !ahead) {
      let lane = 0,
        best = ahead ? -Infinity : Infinity
      for (let j = 0; j < 5; j++) {
        const k = ((start + j) % 5) - 2
        if (!ahead && this.speed < 16 && Math.abs(this.x - k * laneWidth) < 2.14) continue
        let end = ahead ? -310 : 12
        for (let i = 0; i < count; i++) {
          const o = this.cars[i]
          if (c === o || (o.target !== k && o.lane !== k)) continue
          end = ahead ? Math.min(end, o.z) : Math.max(end, o.z)
        }
        if (ahead ? end > best : end < best) {
          best = end
          lane = k
        }
      }
      if (ahead ? best >= -425 : best <= 26) {
        this.place(c, lane, best + (ahead ? -25 - this.random() * 30 : 23 + this.random() * 16))
        return
      }
    }
    // Both ends crowded. Insert into a free stretch beyond the near field.
    for (let z = -443; z <= -115; z += 30) {
      for (let lane = -2; lane <= 2; lane++) {
        let open = true
        for (let i = 0; i < count; i++) {
          const o = this.cars[i]
          if (o !== c && (o.lane === lane || o.target === lane) && Math.abs(o.z - z) < 15) {
            open = false
            break
          }
        }
        if (open) {
          this.place(c, lane, z)
          return
        }
      }
    }
  }
  private free(c: Car, lane: number) {
    if (Math.abs(lane) > 2 || Math.abs(c.z) < 28) return false
    for (let i = 0; i < count; i++) {
      const o = this.cars[i]
      if (o === c || (o.target !== lane && o.lane !== lane)) continue
      if (Math.abs(o.z - c.z) < 16 + Math.abs(c.speed - o.speed) * 1.8) return false
    }
    return true
  }
  private revs() {
    if (this.gear < 6 && this.speed > gears[this.gear]) this.gear++
    else if (this.gear > 1 && this.speed < gears[this.gear - 1] * 0.87) this.gear--
    this.rpm = 950 + Math.min(7650, (this.speed / gears[this.gear]) * 7350)
  }
  private hit() {
    if (this.cooldown > 0) return
    this.score = Math.max(0, this.score - 150)
    this.combo = 1
    this.timer = 0
    this.impacts++
    this.knock = 1
    this.cooldown = 0.72
    this.onHit()
  }
  advance() {
    this.tick++
    this.previous = this.metres
    this.px = this.x
    this.timer = Math.max(0, this.timer - step)
    if (!this.timer) this.combo = 1
    this.cooldown = Math.max(0, this.cooldown - step)
    this.knock = Math.max(0, this.knock - step * 2.3)
    const accel = this.brake
      ? -18
      : this.throttle
        ? 11.2 - 0.00136 * this.speed * this.speed
        : -0.95 - 0.00048 * this.speed * this.speed
    this.speed = clamp(this.speed + accel * step, 0, 90)
    this.revs()
    this.steer += (this.direction - this.steer) * (this.direction ? 0.172 : 0.206)
    const target = this.steer * Math.min(10.4, this.speed * 0.56, 5 + this.speed * 0.105)
    this.lateral += (target - this.lateral) * (this.direction ? 0.123 : 0.19)
    this.x += step * this.lateral
    if (Math.abs(this.x) > edge) {
      if (Math.abs(this.lateral) > 3 && !this.cooldown) {
        this.hit()
        this.speed *= 0.79
      }
      this.lateral = -Math.sign(this.x) * 1.25
      this.x = clamp(this.x, -edge, edge)
    }
    const tickSpeed = this.speed
    this.metres += step * tickSpeed
    this.score += step * this.speed * (0.12 + 0.003 * this.speed) * this.combo
    for (let i = 0; i < count; i++) {
      const c = this.cars[i]
      c.px = c.x
      c.pz = c.z
      c.pyaw = c.yaw
      if (c.z > 66) {
        this.recycle(c, true)
        continue
      }
      if (c.z < -485) {
        this.recycle(c, false)
        continue
      }
      // Stagger the expensive lane-planning updates across ticks.
      if ((i + this.tick) % 12 === 0) {
        let dist = Infinity,
          desired = c.cruise,
          safeSpeed = Infinity
        for (let j = 0; j < count; j++) {
          const o = this.cars[j],
            gap = c.z - o.z
          if (
            gap <= 0 ||
            gap > dist ||
            (c.target !== o.lane && c.target !== o.target && c.lane !== o.lane && c.lane !== o.target)
          )
            continue
          desired = Math.min(c.cruise, Math.max(0, o.speed + (gap - 10 - c.speed * 0.55) * 0.57))
          dist = gap
          // Allow emergency braking when a lead car is suddenly forced to
          // stop by the player. The normal deceleration limit can be too low.
          safeSpeed = o.speed + Math.max(0, gap - 6) * 2
        }
        if (c.z > 0 && Math.abs(this.x - c.x) < 2.14 && this.speed < c.speed)
          desired = Math.min(desired, Math.max(0, this.speed + (c.z - 9) * 0.8))
        c.wait -= step * 12
        if (c.wait < 0 && c.lane === c.target) {
          const dir = this.random() < 0.5 ? -1 : 1
          if (desired < c.cruise - 1 || this.random() < 0.47) {
            if (this.free(c, c.lane + dir)) c.target += dir
            else if (this.free(c, c.lane - dir)) c.target -= dir
          }
          c.wait = 3 + this.random() * 8
        }
        c.braking = desired < c.speed - 1.4
        c.speed = Math.min(safeSpeed, c.speed + clamp(desired - c.speed, -1.26, 0.27))
      }
      const dx = c.target * laneWidth - c.x
      const vx = clamp(dx * 2.55, -2.38, 2.38)
      c.x += vx * step
      c.yaw += (-Math.atan2(vx, Math.max(10, c.speed)) - c.yaw) * 0.068
      if (Math.abs(dx) < 0.025) c.lane = c.target
      c.z += (tickSpeed - c.speed) * step
      const lateral = this.x - c.x,
        ax = Math.abs(lateral)
      // Require the bumpers to separate before another impact can register.
      if (c.touching && (Math.abs(c.z) > 6.5 || ax > 2.1)) c.touching = false
      if (Math.abs(c.z) < 4.43 && ax < 1.89) {
        // Separate contacts along the incoming axis. Don't let the player drive
        // through a slower car during the cooldown or get stuck under its mesh.
        if (Math.abs(c.pz) >= 4.43 || (Math.abs(c.z) > 3.75 && ax < 1.54)) {
          if (c.z < 0) {
            if (!c.touching && this.speed - c.speed > 1.4) this.hit()
            this.speed = Math.min(this.speed, c.speed * (c.touching ? 1 : 0.8))
            c.z = -4.46
          } else {
            c.speed = Math.min(this.speed, c.speed)
            c.z = 4.46
          }
        } else {
          if (!c.touching && !this.cooldown) {
            this.hit()
            this.speed *= 0.82
          }
          const side = lateral > 0 ? 1 : -1
          this.x = clamp(c.x + side * 1.91, -edge, edge)
          this.lateral = side * 2.2
        }
        c.touching = true
        c.gap = 0
      }
      // A car arriving from behind must pull fully ahead before the player
      // can overtake it. Avoid scoring a near miss while still trailing us.
      if (c.pz > 4.5 && c.z <= 4.5) c.gap = 0
      if (Math.abs(c.z) < 4.5) c.gap = Math.min(c.gap, ax)
      if (c.z > 4.5 && c.pz <= 4.5 && c.gap > 0) {
        this.overtakes++
        if (ax < 7) this.onPass(c.x - this.x, tickSpeed - c.speed)
        if (!this.cooldown && c.gap >= 1.89 && c.gap < 3.15 && this.speed > 25) {
          this.combo = Math.min(8, this.combo + 1)
          this.timer = 5
          this.misses++
          const bonus = 100 * this.combo
          this.score += bonus
          this.onNear(bonus)
        }
        c.gap = 99
      } else if (c.z < -4.5) {
        if (c.pz >= -4.5 && ax < 7 && !c.touching) this.onPass(c.x - this.x, tickSpeed - c.speed)
        c.gap = 99
      }
    }
  }
  interpolate(t: number) {
    for (let i = 0; i < count; i++) {
      const c = this.cars[i],
        r = this.rendered[i]
      r.x = c.px + (c.x - c.px) * t
      r.z = c.pz + (c.z - c.pz) * t
      r.yaw = c.pyaw + (c.yaw - c.pyaw) * t
      r.kind = c.kind
      r.speed = c.speed
      r.braking = c.braking
    }
  }
}
