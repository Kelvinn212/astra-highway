/** Build the Astra GT, in metres. Run with node tools/hero.mjs. */
import * as T from 'three'
import { Document, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { meshopt, weld } from '@gltf-transform/functions'
import { MeshoptEncoder } from 'meshoptimizer'

const doc = new Document()
const buffer = doc.createBuffer()
const scene = doc.createScene('Astra GT')
const batches = new Map()
const { sin, cos, PI, abs, max, min, sqrt, exp } = Math
const mix = (a, b, t) => a + (b - a) * t
const v = (x, y, z) => new T.Vector3(x, y, z)
const color = (hex) => new T.Color(hex)
const paint = 0xff220e,
  glaze = 0x101329,
  trim = 0x151721,
  rubber = 0x0d1016,
  metal = 0xbec8d4,
  dark = 0x040408
const specs = {
  lacquer: [0.42, 0.145],
  glass: [0.73, 0.135],
  carbon: [0.27, 0.41],
  alloy: [0.64, 0.26],
  lamp: [0.19, 0.28, [1, 0.006, 0.002]],
  core: [0.19, 0.29, [1, 0.102, 0.018]],
  lettering: [0.12, 0.33, [0.42, 0.48, 0.56]],
  wheel: [0.22, 0.52],
  halo: [0, 1],
}
function add(group, geometry, colour, transform) {
  const data = batches.get(group) ?? { pos: [], rgb: [], norm: [], indices: [] }
  const p = geometry.attributes.position
  const i0 = data.pos.length / 3
  const a = v()
  if (transform) {
    for (let i = 0; i < p.count; i++) {
      a.fromBufferAttribute(p, i)
      const b = transform(a) ?? a
      p.setXYZ(i, b.x, b.y, b.z)
    }
    geometry.computeVertexNormals()
  }
  const n = geometry.attributes.normal
  for (let i = 0; i < p.count; i++) {
    a.fromBufferAttribute(p, i)
    const c = typeof colour === 'function' ? colour(a, i) : color(colour)
    data.pos.push(a.x, a.y, a.z)
    data.rgb.push(c.r, c.g, c.b)
    data.norm.push(n.getX(i), n.getY(i), n.getZ(i))
  }
  if (geometry.index) {
    for (const i of geometry.index.array) data.indices.push(i0 + i)
  } else {
    for (let i = 0; i < p.count; i++) data.indices.push(i0 + i)
  }
  batches.set(group, data)
}
function surface(group, colour, nx, ny, fn) {
  const geom = new T.BufferGeometry(),
    pos = [],
    idx = []
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      const p = fn(i / nx, j / ny, i, j)
      pos.push(p.x, p.y, p.z)
      if (i && j) {
        const k = j * (nx + 1) + i
        idx.push(k - nx - 2, k - nx - 1, k, k - nx - 2, k, k - 1)
      }
    }
  geom.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geom.setIndex(idx)
  geom.computeVertexNormals()
  add(group, geom, colour)
}
function panel(group, colour, outline, fn, div = 1) {
  if (div === 1) {
    const p = outline.map(([x, y]) => new T.Vector2(x, y))
    const geom = new T.ShapeGeometry(new T.Shape(p))
    return add(group, geom, colour, (a) => fn(a.x, a.y))
  }
  // Split the profile into curved vertical strips on the fascia.
  for (let j = 0; j < outline.length / 2 - 1; j++) {
    const [p, q] = [outline[j], outline[j + 1]],
      [u, w] = [outline.at(-1 - j), outline.at(-2 - j)]
    surface(group, colour, div, 1, (a, b) =>
      fn(mix(mix(p[0], q[0], a), mix(u[0], w[0], a), b), mix(mix(p[1], q[1], a), mix(u[1], w[1], a), b)),
    )
  }
}
function box(group, colour, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
  add(group, new T.BoxGeometry(w, h, d).rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z), colour)
}
function ellipsoid(group, colour, x, y, z, w, h, d) {
  add(group, new T.SphereGeometry(1, 12, 6).scale(w, h, d).translate(x, y, z), colour)
}
function tube(group, colour, points, radius, count = 10, sides = 6) {
  const path = new T.CatmullRomCurve3(points)
  add(group, new T.TubeGeometry(path, count, radius, sides, false), colour)
}
const two = [-1, 1]
const hood = new T.CatmullRomCurve3(
  [
    // Width, centre deck, longitudinal station.
    [0.72, 0.43, -2.28],
    [0.87, 0.53, -2.15],
    [0.936, 0.642, -1.83],
    [0.967, 0.701, -1.38],
    [0.93, 0.749, -0.86],
    [0.884, 0.761, -0.4],
    [0.878, 0.765, 0.05],
    [0.939, 0.795, 0.62],
    [1.014, 0.807, 1.12],
    [1.029, 0.79, 1.5],
    [1.005, 0.78, 1.91],
    [0.958, 0.801, 2.071],
  ].map((p) => v(...p)),
)
function deck(t, u) {
  const p = hood.getPoint(t)
  const a = abs(u),
    z = p.z,
    fender = exp(-((z - 1.4) ** 2) / 0.55),
    front = exp(-((z + 1.35) ** 2) / 0.34)
  const lip = max(0, (z - 1.79) / 0.281) ** 2
  const flank = exp(-((a - 0.772) ** 2) / 0.039)
  const y = p.y + (0.123 * fender + 0.155 * front + 0.041) * flank - 0.083 * a ** 12 + 0.072 * lip * a * a
  return v(p.x * u, y, z + lip * (0.16 - 0.168 * a ** 3) - max(0, -z - 1.8) * (-0.29 * a ** 3))
}
// Baked ambient shading under overhangs and at the base of the glasshouse.
function paintColor(p) {
  const ao =
    1 -
    0.42 * exp(-((abs(p.x) - 0.507) ** 2) / 0.006 - (p.z - 1.65) ** 2 / 0.37) -
    0.32 * exp(-((p.z - 1.91) ** 2) / 0.011)
  return color(paint).multiplyScalar(ao * (0.21 + 0.79 * min(1, max(0, p.y - 0.17) / 0.55)))
}
surface('lacquer', paintColor, 40, 51, (s, t) => deck(t, 2 * s - 1))
const belt = (t, side, k) => {
  const p = deck(t, side),
    z = p.z
  const delta = min(abs(z + 1.382), abs(z - 1.365))
  const arch = delta < 0.399 ? 0.352 + sqrt(max(0, 0.397 ** 2 - delta ** 2)) : 0.142
  const tuck = exp(-(z ** 2) / 0.32) * 0.057
  return v(p.x + side * (0.023 * sin(k * PI * 1.2) - k ** 3 * 0.027 - k * tuck), mix(p.y, arch, k), p.z)
}
for (const side of two) {
  surface('lacquer', paintColor, 106, 5, (t, k) => belt(t, side, k))
  // Sill intakes and sill blade.
  panel(
    'carbon',
    dark,
    [
      [-0.82, 0.22],
      [0.72, 0.148],
      [0.944, 0.33],
      [0.936, 0.662],
      [0.77, 0.59],
      [0.432, 0.32],
    ],
    (z, y) => v(side * (0.858 + 0.09 * max(0, z) + 0.04 * y), y, z),
  )
  box('carbon', trim, side * 0.88, 0.139, 0.02, 0.18, 0.059, 1.93, 0, 0.024 * side)
  for (const axle of [-1.382, 1.365]) {
    const x = axle > 0 ? 0.991 : 0.933
    surface('carbon', dark, 30, 1, (t, s) =>
      v(side * (x - 0.375 * s), 0.35 + 0.391 * sin(t * PI), axle + 0.391 * cos(t * PI)),
    )
  }
}
box('carbon', dark, 0, 0.24, -0.03, 1.39, 0.25, 3.82)
// Glasshouse and buttresses. Keep the roof crown and rear glass reflections continuous.
const roofPath = new T.CatmullRomCurve3(
  [
    [0.755, 0.71, -1.3],
    [0.75, 0.845, -1.043],
    [0.636, 1.132, -0.447],
    [0.612, 1.189, -0.19],
    [0.605, 1.205, 0.09],
    [0.61, 1.196, 0.383],
    [0.633, 1.165, 0.661],
    [0.651, 1.089, 1.016],
    [0.627, 0.983, 1.341],
    [0.609, 0.882, 1.652],
    [0.577, 0.817, 1.88],
    [0.56, 0.775, 1.963],
  ].map((p) => v(...p)),
)
function canopy(t, u) {
  const p = roofPath.getPoint(t),
    a = abs(u)
  return v(p.x * u, p.y - 0.038 * a * a - 0.046 * a ** 8, p.z + max(-p.z - 0.3, 0) * 0.158 * a * a)
}
const glassColor = (p) => color(glaze).multiplyScalar(0.4 + 1.4 * (p.y - 0.8))
surface('glass', glassColor, 16, 30, (s, t) => canopy(t, 1.58 * s - 0.79))
for (const side of two) {
  surface('lacquer', paintColor, 6, 32, (s, t) => canopy(t, side * (0.79 + 0.21 * s)))
  tube(
    'carbon',
    rubber,
    Array.from({ length: 16 }, (_, i) => canopy(i / 15, side * 0.79)),
    0.008,
    36,
  )
  function pillar(t, u) {
    const p = canopy(t, side)
    return v(p.x + side * ((0.847 - abs(p.x)) * u + 0.017 * sin(PI * u)), mix(p.y, 0.748, u), p.z)
  }
  surface('glass', glaze, 18, 4, (t, u) => pillar(0.537 * t, u))
  surface('lacquer', paintColor, 16, 6, (t, u) => pillar(0.537 + 0.463 * t, u))
  tube(
    'lacquer',
    paint,
    Array.from({ length: 12 }, (_, i) => pillar(0.539 - (0.083 * i) / 11, i / 11)),
    0.023,
    15,
  )
  // Curved beltline trim with a recessed door handle and side blade.
  tube(
    'carbon',
    0x251015,
    Array.from({ length: 14 }, (_, i) => pillar(0.167 + (0.366 * i) / 13, 0.986)),
    0.009,
    20,
  )
  box('carbon', rubber, side * 0.917, 0.668, 0.357, 0.022, 0.034, 0.158, 0.04, -0.117 * side)
  box('lacquer', paint, side * 0.937, 0.677, 0.357, 0.014, 0.018, 0.145, 0.04, -0.117 * side)
  panel(
    'carbon',
    0x0d0d17,
    [
      [0.828, 0.669],
      [0.624, 0.615],
      [0.416, 0.274],
      [0.681, 0.301],
      [0.828, 0.496],
    ],
    (z, y) => v(side * (0.883 + 0.102 * z + 0.014 * y), y, z),
  )
  tube(
    'carbon',
    trim,
    [v(side * 0.81, 0.793, -0.783), v(side * 0.941, 0.863, -0.798), v(side * 1.035, 0.889, -0.774)],
    0.022,
    6,
  )
  ellipsoid('lacquer', paint, side * 1.029, 0.893, -0.796, 0.13, 0.059, 0.085)
  ellipsoid('glass', 0x7f8594, side * 1.031, 0.895, -0.754, 0.112, 0.048, 0.055)
}
surface('lacquer', paintColor, 22, 7, (s, t) =>
  canopy(0.293 + t * 0.155, 1.58 * s - 0.79).add(v(0, 0.006, 0)),
)
for (const t of [0.295, 0.449, 0.553, 0.855]) {
  tube(
    'carbon',
    trim,
    Array.from({ length: 9 }, (_, i) => canopy(t, (i / 8) * 1.575 - 0.7875)),
    0.0065,
    16,
  )
}
for (const t of [0.646, 0.706, 0.766, 0.826]) {
  surface('carbon', trim, 16, 3, (s, b) =>
    canopy(t + b * 0.031, 1.52 * s - 0.76).add(v(0, 0.003 + 0.021 * b, 0)),
  )
  tube(
    'carbon',
    0x272934,
    Array.from({ length: 9 }, (_, i) => canopy(t + 0.031, (i / 8) * 1.524 - 0.762).add(v(0, 0.022, 0))),
    0.005,
    16,
  )
}
// Front clip, lower splitter, and swept lamp lenses.
surface('lacquer', paintColor, 34, 5, (s, t) => {
  const p = deck(0, s * 2 - 1)
  return v(p.x * (1 + t * 0.22), mix(p.y, 0.143, t), p.z - 0.057 * t)
})
box('carbon', rubber, 0, 0.113, -2.195, 1.793, 0.043, 0.316)
for (const side of two) {
  surface('glass', glaze, 7, 10, (s, t) =>
    deck(0.044 + t * 0.166, (0.57 + 0.23 * t + s * (0.39 - 0.224 * t)) * side).add(v(0, 0.006, 0)),
  )
  tube(
    'lettering',
    0xffffff,
    Array.from({ length: 7 }, (_, i) =>
      deck(0.045 + (i / 6) * 0.16, side * (0.62 + (i / 6) * 0.206)).add(v(0, 0.017, 0)),
    ),
    0.012,
    9,
  )
}
// Tail: deck lip, tapered brake strip, six light blades, centre badge.
function rear(x, y, d = 0) {
  const rolledShoulder = 0.032 * (1 - exp(-max(0, edge(abs(x)) - y) / 0.026))
  const rollOff = 0.15 * max(0, 0.55 - y)
  return v(x, y, 2.231 - 0.168 * (abs(x) / 0.958) ** 3 + rolledShoulder - rollOff + d)
}
function stripe(group, c, top, bottom, d, width = 0.954) {
  surface(group, c, 54, group === 'lacquer' ? 5 : 2, (s, t) => {
    const x = (s * 2 - 1) * width
    return rear(x, mix(top(abs(x)), bottom(abs(x)), t), d)
  })
}
const edge = (x) => deck(1, min(1, x / 0.958)).y
const lip = (x) => 0.73 + 0.074 * x * x - 0.049 * max(x - 0.86, 0) * 9
const skirt = (x) => 0.456 + 0.077 * x * x + 0.28 * max(x - 0.7, 0)
stripe('lacquer', paintColor, edge, lip, 0, 0.958)
stripe('carbon', 0x180b13, lip, skirt, -0.004)
stripe('lacquer', paintColor, skirt, (x) => 0.346 - 0.18 * max(0, x - 0.5), -0.004)
// A folded return catches the sky above the exhausts.
stripe(
  'lacquer',
  paintColor,
  (x) => skirt(x) - 0.036,
  (x) => skirt(x) - 0.085,
  0.001,
)
surface('lacquer', paintColor, 52, 4, (s, t) => {
  const x = 0.92 * (s * 2 - 1)
  return rear(x, skirt(abs(x)) - 0.024 - 0.048 * t, -0.003 + 0.038 * sin(t * PI * 0.52))
})
surface('lacquer', paintColor, 52, 3, (s, t) => {
  const x = 0.92 * (s * 2 - 1)
  return rear(x, skirt(abs(x)) - 0.072 - 0.047 * t, 0.035 - 0.044 * t * t)
})
// Vertical, recessed plate surround.
box('carbon', 0x12131e, 0, 0.303, 2.232, 0.606, 0.217, 0.054)
stripe(
  'carbon',
  dark,
  (x) => 0.36 - 0.11 * max(0, x - 0.54),
  (x) => 0.149,
  -0.011,
  0.938,
)
stripe(
  'carbon',
  0x350a12,
  (x) => lip(x) - 0.014,
  (x) => lip(x) - 0.067,
  0.002,
  0.902,
)
stripe(
  'lamp',
  0x930000,
  (x) => lip(x) - 0.022,
  (x) => lip(x) - 0.055,
  0.007,
  0.893,
)
stripe(
  'core',
  0xff2714,
  (x) => lip(x) - 0.026,
  (x) => lip(x) - 0.039,
  0.011,
  0.887,
)
// A single low-poly additive pass for light scattering around the lenses.
surface(
  'halo',
  (p) => {
    const falloff = exp(-abs(p.y - (lip(abs(p.x)) - 0.037)) / 0.041)
    const side = min(1, max(0, (0.952 - abs(p.x)) / 0.094))
    return color(0xff2010).multiplyScalar(falloff * side)
  },
  36,
  10,
  (s, t) => {
    const x = (2 * s - 1) * 0.975
    return rear(x, lip(abs(x)) - 0.037 + (t - 0.5) * 0.343, 0.027)
  },
)
for (const side of two) {
  function motif(group, col, points, d) {
    panel(group, col, points, (x, y) => rear(side * x, y, d), 3)
  }
  surface(
    'halo',
    (p) => {
      const a = abs(p.x)
      const falloff = exp(-((p.y - (0.562 + 0.101 * a * a)) ** 2) / 0.006)
      const side = min(1, max(0, (0.929 - a) / 0.142), max(0, (a - 0.155) / 0.19))
      return color(0xff1210).multiplyScalar(falloff * side * 0.665)
    },
    12,
    8,
    (u, t) => {
      const x = (0.154 + 0.771 * (side < 0 ? 1 - u : u)) * side
      return rear(x, 0.562 + 0.101 * x * x + (t - 0.5) * 0.342, 0.048)
    },
  )
  motif(
    'glass',
    0x66010d,
    [
      [0.19, 0.666],
      [0.638, 0.688],
      [0.889, 0.712],
      [0.811, 0.57],
      [0.592, 0.514],
      [0.276, 0.49],
    ],
    0.004,
  )
  motif(
    'lamp',
    0xc00005,
    [
      [0.19, 0.516],
      [0.575, 0.549],
      [0.852, 0.604],
      [0.828, 0.57],
      [0.571, 0.52],
      [0.229, 0.494],
    ],
    0.012,
  )
  for (let i = 0; i < 6; i++) {
    const x = 0.281 + i * 0.09
    const y = 0.521 + 0.11 * x * x
    const h = 0.121 - i * 0.005
    motif(
      'lamp',
      0x990003,
      [
        [x - 0.041, y + h],
        [x + 0.018, y + h + 0.003],
        [x + 0.063, y],
        [x + 0.015, y - 0.003],
      ],
      0.013,
    )
    motif(
      'core',
      0xcd0b05,
      [
        [x - 0.027, y + h],
        [x - 0.009, y + h],
        [x + 0.046, y + 0.01],
        [x + 0.03, y + 0.01],
      ],
      0.017,
    )
  }
  surface('lacquer', paintColor, 5, 14, (s, t) => {
    const outer = belt(1, side, t)
    const corner = rear(side * (0.928 - 0.08 * t * t), outer.y, 0.003 - 0.036 * max(0, 1 - 8 * t))
    const point = corner.lerp(outer, s)
    return point.add(v(0.018 * side * sin(PI * s), 0, 0.016 * sin(PI * s)))
  })
  motif(
    'carbon',
    0x14070c,
    [
      [0.239, 0.495],
      [0.554, 0.517],
      [0.835, 0.588],
      [0.812, 0.549],
      [0.546, 0.489],
      [0.282, 0.469],
    ],
    0.013,
  )
  motif(
    'lettering',
    metal,
    [
      [0, 0.649],
      [0.104, 0.563],
      [0.065, 0.558],
      [0, 0.607],
    ],
    0.019,
  )
  motif(
    'alloy',
    metal,
    [
      [0, 0.579],
      [0.041, 0.554],
      [0.025, 0.549],
      [0, 0.559],
    ],
    0.018,
  )
  // Quarter-panel extractors and reflective strip.
  for (let i = 0; i < 4; i++) {
    motif(
      'carbon',
      0x32313a,
      [
        [0.826, 0.237 + i * 0.039],
        [0.941, 0.266 + i * 0.039],
        [0.94, 0.251 + i * 0.039],
        [0.844, 0.218 + i * 0.039],
      ],
      0.014,
    )
  }
  motif(
    'lamp',
    0x790000,
    [
      [0.814, 0.182],
      [0.928, 0.211],
      [0.916, 0.193],
      [0.819, 0.164],
    ],
    0.009,
  )
  // Oval exhaust shrouds and four rolled titanium tips.
  const xc = 0.526 * side
  function oval(r, h, d) {
    return Array.from({ length: 25 }, (_, i) => {
      const a = (PI * 2 * i) / 24
      return rear(xc + r * cos(a), 0.314 + h * sin(a) + 0.019 * cos(a) * side, d)
    })
  }
  tube('carbon', 0x282730, oval(0.212, 0.123, 0.042), 0.018, 32)
  tube('alloy', 0x858997, oval(0.203, 0.109, 0.058), 0.012, 32)
  for (const j of two) {
    const x = xc + j * 0.091,
      y = 0.313 + j * side * 0.012,
      z = rear(x, y, 0.084).z
    add(
      'alloy',
      new T.CylinderGeometry(0.082, 0.085, 0.121, 24, 1, true).rotateX(PI / 2).translate(x, y, z - 0.061),
      metal,
    )
    add('carbon', new T.CircleGeometry(0.081, 24).translate(x, y, z - 0.01), 0x030305)
    add('alloy', new T.TorusGeometry(0.081, 0.007, 5, 20).translate(x, y, z), metal)
    add('carbon', new T.TorusGeometry(0.065, 0.004, 4, 16).translate(x, y, z - 0.006), 0x4c494d)
  }
  // Small aero ducts flanking the engine bay.
  for (let i = 0; i < 3; i++) {
    surface('carbon', 0x16111b, 6, 2, (s, t) => {
      const point = deck(0.792 + 0.033 * i + t * 0.018 + 0.014 * s, side * (0.611 + 0.121 * s))
      return point.add(v(0, 0.003 + 0.006 * sin(PI * t), 0))
    })
  }
  // Floating rear aerofoil pylons.
  panel(
    'carbon',
    trim,
    [
      [1.751, 0.781],
      [1.851, 0.797],
      [1.991, 1.033],
      [1.948, 1.048],
      [1.902, 1.04],
    ],
    (z, y) => v(0.396 * side, y, z),
  )
  tube('carbon', trim, [v(0.394 * side, 0.789, 1.788), v(0.394 * side, 1.029, 1.927)], 0.021, 4)
}
function aerofoil(s, t) {
  const x = (s * 2 - 1) * 0.915
  return v(x, 1.061 + 0.043 * x * x + 0.016 * t ** 2, 1.907 + 0.18 * t - 0.093 * x * x)
}
surface('carbon', 0x191b25, 24, 5, aerofoil)
surface('carbon', 0x333443, 24, 1, (s, t) => aerofoil(s, 1).add(v(0, -0.005 * t, 0.002)))
surface('carbon', 0x0b0b11, 24, 2, (s, t) => aerofoil(s, 1).add(v(0, -0.042 * t, 0)))
surface('carbon', trim, 24, 2, (s, t) => aerofoil(s, t).add(v(0, -0.042, 0)))
for (const side of two) {
  panel(
    'carbon',
    0x0d1018,
    [
      [1.835, 1.041],
      [1.867, 1.102],
      [2.042, 1.116],
      [2.037, 1.066],
      [1.945, 1.016],
    ],
    (z, y) => v(side * 0.915, y + 0.019, z - 0.032),
  )
}
// Diffuser with vertical strakes.
stripe(
  'carbon',
  0x0a0e13,
  (x) => 0.176 + 0.061 * x * x,
  (x) => 0.066 + 0.035 * x * x,
  0.004,
  0.913,
)
surface('carbon', 0x151722, 32, 2, (s, t) => {
  const x = 1.804 * s - 0.902
  return rear(x, 0.091 + 0.048 * abs(x) ** 3 + t * 0.032, 0.069 * t)
})
for (const x of [-0.816, -0.673, -0.408, -0.258, -0.105, 0.105, 0.258, 0.408, 0.673, 0.816]) {
  const p = rear(x, 0.14, 0.026)
  box('carbon', trim, x, 0.129 + abs(x) * 0.02, p.z - 0.113, 0.022, 0.158, 0.32, -0.098)
}
// Inset plate, engraved characters, fasteners. No bitmap or font required.
box('alloy', 0x60626b, 0, 0.296, 2.266, 0.504, 0.19, 0.024)
box('carbon', 0x090b12, 0, 0.295, 2.283, 0.489, 0.177, 0.017)
for (const side of two)
  for (const j of two) ellipsoid('alloy', metal, 0.224 * side, 0.296 + 0.066 * j, 2.293, 0.008, 0.008, 0.006)
const letters = [
  [
    [
      [0, 0],
      [0.46, 1],
      [0.57, 1],
      [1, 0],
    ],
    [
      [0.18, 0.34],
      [0.86, 0.34],
    ],
  ],
  [
    [
      [1, 0.9],
      [0.82, 1],
      [0.2, 1],
      [0, 0.87],
      [0, 0.65],
      [0.17, 0.54],
      [0.78, 0.47],
      [1, 0.35],
      [1, 0.12],
      [0.8, 0],
      [0.14, 0],
      [0, 0.08],
    ],
  ],
  [
    [
      [0, 1],
      [1, 1],
    ],
    [
      [0.5, 1],
      [0.5, 0],
    ],
  ],
  [
    [
      [0, 0],
      [0, 1],
      [0.8, 1],
      [1, 0.87],
      [1, 0.62],
      [0.79, 0.51],
      [0, 0.51],
    ],
    [
      [0.51, 0.51],
      [1, 0],
    ],
  ],
]
letters.push(letters[0])
letters.forEach((letter, i) => {
  for (const line of letter) {
    for (let j = 1; j < line.length; j++) {
      const pts = line
        .slice(j - 1, j + 1)
        .map(([x, y]) => v(-0.201 + i * 0.084 + 0.064 * x + y * 0.011, 0.253 + 0.083 * y, 2.297))
      const [a, b] = pts
      const mid = a.clone().lerp(b, 0.5)
      box(
        'lettering',
        0xffffff,
        mid.x,
        mid.y,
        mid.z,
        a.distanceTo(b) + 0.012,
        0.016,
        0.003,
        0,
        0,
        Math.atan2(b.y - a.y, b.x - a.x),
      )
    }
  }
})
// One local wheel mesh shared by all four hubs.
const profile = [
  [-0.145, 0.254],
  [-0.149, 0.28],
  [-0.148, 0.308],
  [-0.136, 0.335],
  [-0.112, 0.351],
  [-0.051, 0.351],
  [-0.049, 0.344],
  [-0.04, 0.344],
  [-0.038, 0.351],
  [0.038, 0.351],
  [0.04, 0.344],
  [0.049, 0.344],
  [0.051, 0.351],
  [0.112, 0.351],
  [0.136, 0.335],
  [0.148, 0.308],
  [0.149, 0.269],
  [0.142, 0.251],
]
surface('wheel', rubber, 32, profile.length - 1, (a, b, i, j) =>
  v(profile[j][0], profile[j][1] * cos(a * PI * 2), profile[j][1] * sin(a * PI * 2)),
)
add('wheel', new T.CylinderGeometry(0.258, 0.258, 0.262, 32).rotateZ(PI / 2), trim)
add('wheel', new T.CylinderGeometry(0.204, 0.204, 0.013, 32).rotateZ(PI / 2).translate(0.135, 0, 0), 0x777d86)
add('wheel', new T.TorusGeometry(0.247, 0.012, 5, 30).rotateY(PI / 2).translate(0.147, 0, 0), 0x88909b)
for (let i = 0; i < 10; i++) {
  const a = (2 * PI * i) / 10
  add(
    'wheel',
    new T.BoxGeometry(0.024, 0.237, 0.032).rotateX(0.298).translate(0.148, 0.133, 0).rotateX(a),
    0x383d46,
  )
}
add('wheel', new T.CylinderGeometry(0.056, 0.056, 0.035, 12).rotateZ(PI / 2).translate(0.145, 0, 0), trim)

for (const [name, data] of batches) {
  const [metallic, roughness, emission] = specs[name]
  const mat = doc
    .createMaterial(name)
    .setDoubleSided(true)
    .setMetallicFactor(metallic)
    .setRoughnessFactor(roughness)
  if (emission) mat.setEmissiveFactor(emission)
  const attr = (type, array) => doc.createAccessor().setBuffer(buffer).setType(type).setArray(array)
  const prim = doc
    .createPrimitive()
    .setMaterial(mat)
    .setAttribute('POSITION', attr('VEC3', new Float32Array(data.pos)))
    .setAttribute('NORMAL', attr('VEC3', new Float32Array(data.norm)))
    .setAttribute('COLOR_0', attr('VEC3', new Float32Array(data.rgb)))
    .setIndices(attr('SCALAR', new Uint16Array(data.indices)))
  const mesh = doc.createMesh(name).addPrimitive(prim)
  if (name === 'wheel') {
    for (const side of two)
      for (const z of [-1.382, 1.365]) {
        const n = doc
          .createNode(z < 0 ? 'frontHub' : 'rearHub')
          .setMesh(mesh)
          .setTranslation([side * (z < 0 ? 0.816 : 0.878), 0.351, z])
        if (side < 0) n.setRotation([0, 1, 0, 0])
        scene.addChild(n)
      }
  } else scene.addChild(doc.createNode(name).setMesh(mesh))
  console.log(name, data.pos.length / 3, 'vertices', data.indices.length / 3, 'triangles')
}
await MeshoptEncoder.ready
await doc.transform(
  weld(),
  meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 15, quantizeNormal: 12 }),
)
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
await io.write('public/hero.glb', doc)
