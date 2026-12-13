import test from 'node:test'
import assert from 'node:assert/strict'
import { Drive, step, edge, laneWidth } from '../src/drive.ts'

function run(drive, seconds) {
  const ticks = Math.round(seconds / step)
  for (let i = 0; i < ticks; i++) drive.advance()
}

test('rolling start responds in one tick, with smooth traffic interpolation', () => {
  const d = new Drive()
  assert.equal(d.speed, 32)
  assert.equal(d.gear, 3)
  assert.equal(d.rendered[0].x, -laneWidth)
  assert.equal(d.rendered[0].z, -8.3)
  d.direction = 1
  d.throttle = true
  d.advance()
  assert.ok(d.speed > 32 && d.x > 0 && d.metres > 0)
  const car = d.cars[0]
  assert.ok(car.z > car.pz)
  d.interpolate(0.5)
  assert.equal(d.rendered[0].z, (car.pz + car.z) / 2)
})

test('front contact slows the player and only scores a single impact while boxed in', () => {
  const d = new Drive()
  let hits = 0
  d.onHit = () => hits++
  d.throttle = true
  d.combo = 3
  d.timer = 3
  d.score = 300
  const car = d.cars[3]
  car.z = -4.45
  d.advance()
  assert.ok(d.speed < car.speed)
  assert.equal(d.combo, 1)
  assert.ok(d.score >= 150 && d.score < 151)
  assert.ok(d.knock > 0)
  run(d, 4)
  assert.equal(hits, 1)
  assert.equal(d.impacts, 1)
  assert.equal(d.misses, 0)
  assert.ok(car.z <= -4.43)
  assert.equal(d.knock, 0)
})

test('side contacts and a barrier deflect the player back onto the road', () => {
  const d = new Drive()
  const car = d.cars[0]
  car.z = 0
  d.x = car.x + 1.9
  d.lateral = -6
  d.advance()
  assert.equal(d.impacts, 1)
  assert.ok(d.lateral > 0 && d.x - car.x >= 1.89)
  d.reset()
  d.x = edge - 0.01
  d.lateral = 7
  d.direction = 1
  d.advance()
  assert.equal(d.impacts, 1)
  assert.ok(d.lateral < 0 && d.x <= edge)
})

test('a completed close pass pays once, registers the correct side and expires', () => {
  const d = new Drive()
  const bonuses = []
  const passes = []
  d.onNear = (bonus) => bonuses.push(bonus)
  d.onPass = (side, speed) => passes.push([side, speed])
  d.x = -1.45
  d.throttle = true
  run(d, 1.1)
  assert.deepEqual(bonuses, [200])
  assert.equal(d.combo, 2)
  assert.equal(d.misses, 1)
  assert.ok(passes[0][0] < 0 && passes[0][1] > 0)
  d.brake = true
  run(d, 5.1)
  assert.deepEqual(bonuses, [200])
  assert.equal(d.combo, 1)
  assert.equal(d.timer, 0)
})

test('traffic approaching from behind cannot trigger a near miss by falling back', () => {
  const d = new Drive()
  const car = d.cars[0]
  d.x = -1.45
  car.z = 4.51
  car.speed = car.cruise = 36
  d.advance()
  assert.ok(car.z < 4.5)
  car.speed = car.cruise = 22
  d.advance()
  assert.ok(car.z > 4.5)
  assert.equal(d.misses, 0)
  assert.equal(d.overtakes, 0)
})

test('brakes override throttle and traffic keeps moving past an idling player', () => {
  const d = new Drive()
  d.throttle = d.brake = true
  run(d, 2)
  assert.equal(d.speed, 0)
  assert.equal(d.gear, 1)
  assert.equal(d.rpm, 950)
  const stopped = d.metres
  d.throttle = d.brake = false
  run(d, 90)
  let passed = 0
  let heard = 0
  d.onPass = (side, speed) => {
    assert.ok(speed < 0 && Math.abs(side) < 7)
    heard++
  }
  for (let i = 0; i < 10 / step; i++) {
    d.advance()
    for (const c of d.cars) {
      assert.ok(Math.abs(c.z) < 500)
      if (c.z < 0 && c.pz >= 0) passed++
    }
  }
  assert.ok(passed > 0 && heard > 0)
  assert.equal(d.metres, stopped)
  assert.equal(d.impacts, 0)
})

test('abrupt traffic stop triggers emergency braking without rear-end overlap', () => {
  const d = new Drive()
  const [lead, follower] = d.cars
  lead.speed = lead.cruise = 0
  lead.z = -20
  follower.x = lead.x
  follower.lane = follower.target = lead.lane
  follower.z = -8
  follower.speed = follower.cruise = 30
  for (let i = 0; i < 2 / step; i++) {
    d.advance()
    assert.ok(follower.z - lead.z > 4.7)
  }
  assert.ok(follower.speed < 1)
})

test('ten minutes of varied driving keeps traffic separated and reuses both pools', () => {
  const d = new Drive()
  const physics = d.cars.slice()
  const render = d.rendered.slice()
  let recycled = 0
  for (let tick = 0; tick < 600 / step; tick++) {
    const time = tick * step
    d.direction = Math.sign(Math.sin(time * 1.15)) * Math.sin(time * 0.7)
    d.throttle = time % 35 < 25
    d.brake = !d.throttle
    d.advance()
    d.interpolate(0.35)
    assert.ok(d.metres >= d.previous && Math.abs(d.x) <= edge)
    for (let j = 0; j < d.cars.length; j++) {
      const a = d.cars[j]
      assert.ok(Math.abs(a.z) < 500 && Math.abs(a.x) < edge)
      assert.ok(Math.abs(a.z) >= 4.43 || Math.abs(a.x - d.x) >= 1.89)
      if (a.z === a.pz && a.z < -100 && a.speed !== d.speed) {
        recycled++
        assert.equal(d.rendered[j].z, a.z)
      }
      for (let k = j + 1; k < d.cars.length; k++) {
        const b = d.cars[k]
        if (Math.abs(a.x - b.x) < 1.89 && Math.abs(a.z - b.z) < 4.43) {
          assert.fail('Cars ' + j + ' and ' + k + ' overlapped at tick ' + tick)
        }
      }
    }
  }
  assert.ok(recycled > physics.length && d.metres > 10000)
  assert.ok(d.impacts > 0 && d.misses > 0)
  assert.equal(d.cars.length, 48)
  assert.equal(d.rendered.length, 48)
  for (let i = 0; i < 48; i++) {
    assert.equal(d.cars[i], physics[i])
    assert.equal(d.rendered[i], render[i])
  }
})

test('restart restores initial controls, traffic, score and deterministic random state', () => {
  const d = new Drive()
  const baseline = new Drive()
  d.throttle = true
  d.direction = 1
  run(d, 60)
  d.interpolate(0.7)
  d.reset()
  assert.equal(d.throttle, false)
  assert.equal(d.direction, 0)
  assert.equal(d.metres + d.previous + d.score + d.impacts + d.misses + d.overtakes, 0)
  assert.deepEqual(d.rendered, baseline.rendered)
  run(d, 30)
  run(baseline, 30)
  assert.deepEqual(d.cars, baseline.cars)
  assert.equal(d.metres, baseline.metres)
})
