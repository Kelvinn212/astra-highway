// Bake the sunset and tileable pavement offline. GPU-native blocks are chosen at load time.
import sharp from 'sharp'
import basis from '@gpu-tex-enc/basis'
import { renameSync, unlinkSync } from 'node:fs'
const { floor, min, max, abs, sin, cos, pow, exp } = Math
let seed = 738423
function rand() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 4294967296
}
const lut = Float32Array.from({ length: 65536 }, () => rand())
const mix = (a, b, t) => a + t * (b - a)
const sat = (x) => min(1, max(x, 0))
const smooth = (x) => x * x * (3 - 2 * x)
function noise(x, y, mask = 255, maskY = mask) {
  const i = floor(x) & mask,
    j = floor(y) & maskY,
    k = (i + 1) & mask,
    l = (j + 1) & maskY
  const u = smooth(x - floor(x)),
    v = smooth(y - floor(y))
  return mix(mix(lut[i + 256 * j], lut[k + 256 * j], u), mix(lut[i + 256 * l], lut[k + 256 * l], u), v)
}
function fbm(x, y) {
  let a = 0.5,
    n = 0
  for (let i = 0; i < 8; i++) {
    n += a * noise(x, y)
    x = x * 2.09 + 36
    y = y * 2.02 + 51
    a *= 0.53
  }
  return n
}
async function bake(name, w, h, fn) {
  const data = Buffer.alloc(w * h * 3)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = fn(x / w, y / h)
      for (let n = 0; n < 3; n++) data[(y * w + x) * 3 + n] = max(0, min(255, c[n] + 0.5))
    }
  const tmp = 'public/' + name + '.png'
  await sharp(data, { raw: { width: w, height: h, channels: 3 } })
    .png()
    .toFile(tmp)
  const out = basis.generate(tmp, 'UASTC', true, [
    '-uastc_level',
    '2',
    '-uastc_rdo_l',
    '0.8',
    '-mipmap',
    '-linear',
  ])
  renameSync(out, 'public/' + name + '.ktx2')
  unlinkSync(tmp)
}
await bake('asphalt', 1024, 1024, (x, y) => {
  const grit = (rand() + rand() + rand() - 1.5) * 43
  const macro =
    noise(x * 8, y * 8, 7) * 36 + noise(x * 32, y * 32, 31) * 20 + noise(x * 128, y * 128, 127) * 19
  const a = 88 + macro + grit,
    b = noise(x * 128, y * 4, 127, 3) * 0.5 + noise(x * 32, y * 8, 31, 7) * 0.5
  return [a, b * 255, rand() * 150 + 55 + grit]
})
const stops = [
  [0, [255, 181, 135]],
  [0.08, [255, 146, 121]],
  [0.175, [239, 113, 134]],
  [0.31, [145, 111, 163]],
  [0.49, [71, 90, 148]],
  [0.8, [36, 55, 105]],
  [1, [25, 41, 89]],
]
await bake('sky', 2048, 768, (u, v) => {
  // Coordinates from a point on the horizon, in units of projected depth.
  const x = (u - 0.5) * 2.4,
    y = v * 0.9 + 0.004
  let k = 0
  while (y > stops[k + 1][0]) k++
  const s = stops[k],
    t = stops[k + 1]
  const radial = exp(-Math.hypot((x + 0.045) * 3.1, (y - 0.083) * 5.2))
  const a = fbm(x * 2.8 + 7, y * 8.1 + 40),
    b = fbm(x * 5 + 22, y * 21 + a * 1.4 + 12),
    c = fbm(x * 1.5 + 12, y * 5 + 7)
  const d = 0.6 * b + 0.32 * a + 0.08 * c
  const clouds = smooth(sat((d - 0.5) * 7)) * smooth(sat(y * 24))
  const light = sat(0.18 + (d - 0.5) * 3.8)
  const grain = (rand() - 0.5) * 2
  const sun = [255, 202, 126],
    shadow = [110, 78, 129],
    edge = [255, 170, 141]
  return [0, 1, 2].map((i) => {
    const layer = mix(s[1][i], t[1][i], (y - s[0]) / (t[0] - s[0]))
    const cloud = mix(edge[i], shadow[i], light) + c * 17
    let sky = mix(mix(layer, cloud, clouds * 0.91), sun[i] + 12, radial * 0.85) + grain
    // A distant, haze-softened skyline behind the streamed 3D buildings.
    for (let band = 0; band < 2 && y < 0.109; band++) {
      const col = x * (band ? 60 : 81) + 18.3 + band * 2.6,
        id = floor(col),
        local = col - id
      const n = lut[(id + 120 + band * 432) & 65535],
        side = abs(local - 0.5)
      const roof = 0.011 + n ** 2 * (band ? 0.039 : 0.057) + 0.024 * exp(-((x - 0.016) ** 2) * 4600)
      const top = roof - (side > 0.28 ? 0.005 : 0) + (side < 0.065 && n > 0.85 ? 0.011 : 0)
      if (y > top || side > 0.433) continue
      const light = local < 0.27 ? 0.12 : 0
      const window = lut[(floor(x * 574) + 199 + floor(y * 285) * 421) & 65535] > 0.8 ? 0.1 : 0
      const density = (band ? 0.6 : 0.37) * (0.84 - light - window) * smooth(sat(y * 76))
      sky = mix(sky, [182, 97, 128][i], density)
    }
    return sky
  })
})
