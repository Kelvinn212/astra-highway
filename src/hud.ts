import type { Drive } from './drive'
export const el = <E extends HTMLElement = HTMLElement>(name: string) => document.getElementById(name) as E
function tach() {
  function point(v: number, r: number) {
    const rad = ((144 + v * 28) * Math.PI) / 180
    return 120 + r * Math.cos(rad) + ',' + (120 + r * Math.sin(rad))
  }
  function arc(start: number, end: number, r: number) {
    return (
      'M' + point(start, r) + 'A' + r + ',' + r + ' 0 ' + (end - start > 6.42 ? 1 : 0) + ' 1 ' + point(end, r)
    )
  }
  let dial =
    '<g fill="none"><path d="' + arc(0, 9, 111) + '" stroke="#0c1020" stroke-width="11" opacity=".56"/>'
  dial +=
    '<path d="' +
    arc(0, 9, 111) +
    '" stroke="#fff" opacity=".5" stroke-width="6"/><path d="' +
    arc(7, 9, 111) +
    '" stroke="#ff5529" stroke-width="6"/><path id="rpm" pathLength="9000" d="' +
    arc(0, 9, 111) +
    '" stroke="#fff" stroke-width="7"/></g>'
  for (let i = 0; i <= 45; i++) {
    const p = point(i / 5, 82).split(',')
    dial +=
      '<path stroke="' +
      (i < 35 ? '#fff' : '#ff6936') +
      '" stroke-width="' +
      (i % 5 ? 1.3 : 2.4) +
      '" d="M' +
      point(i / 5, 104) +
      'L' +
      point(i / 5, i % 5 ? 99 : 94) +
      '"/>'
    if (i % 5 === 0)
      dial +=
        '<text fill="white" x="' +
        p[0] +
        '" y="' +
        p[1] +
        '" dy="5" text-anchor="middle">' +
        i / 5 +
        '</text>'
  }
  el('dial').innerHTML = dial
}
export function hud(game: Drive) {
  tach()
  const speed = el('speed'),
    gear = el('gear'),
    score = el('score'),
    combo = el('combo'),
    distance = el('distance'),
    time = el('time'),
    notice = el('notice'),
    rpm = el('rpm')
  const map = el<HTMLCanvasElement>('radar').getContext('2d')!
  map.setTransform(2, 0, 0, 2, 0, 0)
  const small = matchMedia('(max-height:550px), (max-height:645px) and (orientation:portrait)')
  let next = 0,
    until = 0,
    oldSpeed = -1,
    oldGear = -1,
    oldScore = -1,
    oldDist = -1,
    oldCombo = -1,
    oldTimer = -1,
    oldRpm = -1
  function radar() {
    const c = map,
      offset = (game.metres * 0.72) % 135
    c.clearRect(0, 0, 210, 146)
    c.fillStyle = '#171c31a8'
    c.fillRect(0, 0, 210, 146)
    c.fillStyle = '#9c99af88'
    c.save()
    c.translate(105, 0)
    c.rotate(-0.095)
    for (let i = -3; i < 4; i++) {
      c.fillRect(i * 30 - 6, -30, i % 2 ? 1 : 3, 230)
      c.fillRect(-160, i * 45 + offset - 50, 320, 3)
      c.fillRect(44, i * 45 + offset - 29, 100, 1.6)
    }
    c.restore()
    c.fillStyle = '#151624'
    c.fillRect(79, 0, 52, 146)
    c.fillStyle = '#e7eaf29e'
    c.fillRect(80, 0, 2, 146)
    c.fillRect(128, 0, 2, 146)
    c.fillStyle = '#f27941'
    c.fillRect(83, 0, 2, 146)
    c.fillRect(125, 0, 2, 146)
    c.fillStyle = '#fff9'
    for (let i = 0; i < game.cars.length; i++) {
      const o = game.cars[i]
      if (o.z < -118 || o.z > 32) continue
      c.fillRect(103 + o.x * 2, 91 + o.z * 0.81, 4, 6)
    }
    const x = 105 + game.x * 2
    c.fillStyle = '#ff5d27'
    c.strokeStyle = '#fff'
    c.lineWidth = 1.5
    c.beginPath()
    c.moveTo(x, 82)
    c.lineTo(x - 8, 101)
    c.lineTo(x, 98)
    c.lineTo(x + 8, 101)
    c.closePath()
    c.fill()
    c.stroke()
  }
  return {
    message(text: string) {
      notice.textContent = text
      until = performance.now() + 1080
    },
    refresh(now: number, force = false) {
      if (!force && now < next) return
      next = now + 32
      const v = Math.round(game.speed * 3.6),
        pts = Math.floor(game.score),
        d = Math.floor(game.metres / 10)
      if (oldSpeed !== v) {
        speed.textContent = String(v)
        oldSpeed = v
      }
      if (oldGear !== game.gear) {
        gear.textContent = String(game.gear)
        oldGear = game.gear
      }
      if (pts !== oldScore) {
        score.textContent = String(pts).padStart(6, '0')
        oldScore = pts
      }
      if (d !== oldDist) {
        distance.textContent = (d / 100).toFixed(2)
        oldDist = d
      }
      if (game.combo !== oldCombo) {
        combo.textContent = '×' + game.combo
        oldCombo = game.combo
      }
      if (until && now > until) {
        notice.textContent = ''
        until = 0
      }
      if (game.timer !== oldTimer) {
        oldTimer = game.timer
        time.style.transform = 'scaleX(' + game.timer / 5 + ')'
      }
      const revs = Math.round(game.rpm)
      if (revs !== oldRpm) {
        oldRpm = revs
        rpm.setAttribute('stroke-dasharray', revs + ' 9000')
      }
      if (!small.matches) radar()
    },
  }
}
