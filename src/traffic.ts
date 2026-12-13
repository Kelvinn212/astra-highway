import * as THREE from 'three'

interface Vehicle {
  x: number
  z: number
  yaw: number
  kind: number
  braking: boolean
  speed: number
}

const capacity = 48
const finishes = [
  0x36597f, 0xe0e0df, 0xd99227, 0x7b868f, 0xc9d0d6, 0x252a35, 0x226dc6, 0x9c2936, 0x171d25, 0x455868,
  0xe3e5e7, 0x1a717a, 0x873047, 0x85878a, 0x262733, 0xd7d9dd, 0xd8c9b4, 0x243f40, 0xb73827, 0x283e68,
  0x323641, 0x653f34, 0x809092, 0xb1a59f,
].map((c) => new THREE.Color(c))

// Half-width, rear bumper, beltline, roof, windscreen, roof front + back,
// rear glass base, tire radius and axle offset for each body style.
const models = [
  [0.93, 2.31, 0.97, 1.45, -1.23, -0.46, 0.69, 1.66, 0.334, 1.42], // sedan
  [0.97, 2.35, 1.12, 1.77, -1.31, -0.65, 1.61, 2.17, 0.373, 1.43], // SUV
  [0.96, 2.23, 0.92, 1.28, -1.12, -0.37, 0.48, 1.65, 0.33, 1.35], // coupe
  [0.9, 2.1, 1.01, 1.5, -1.31, -0.55, 1.39, 1.99, 0.322, 1.32], // hatch
]

type Point = [number, number, number]
type Finish = [color: number, roughness: number, metalness: number, emit?: number]
const paint: Finish = [0xffffff, 0.235, 0.37]
const smoked: Finish = [0x111827, 0.12, 0.25]
const trim: Finish = [0x15151e, 0.43, 0.18]
const alloy: Finish = [0xc8cbd3, 0.23, 0.68]
const rubber: Finish = [0x100f17, 0.84, 0]
const lens: Finish = [0xa0000d, 0.26, 0.16, 0.36]
const led: Finish = [0xff1706, 0.22, 0.21, 1.25]
const white: Finish = [0xbadfff, 0.16, 0.16, 0.8]

// Append indexed patches to one geometry per model. Each patch has a
// continuous normal field. Adjacent patches meet at panel creases.
class Body {
  positions: number[] = []
  indices: number[] = []
  colors: number[] = []
  coatings: number[] = []
  pivots: number[] = []
  pivotY = 0
  pivotZ = 0

  patch(nx: number, ny: number, surface: (s: number, t: number) => Point, finish: Finish, flip = false) {
    const c = new THREE.Color(finish[0])
    const offset = this.positions.length / 3
    for (let y = 0; y <= ny; y++) {
      for (let x = 0; x <= nx; x++) {
        this.positions.push(...surface(x / nx, y / ny))
        this.colors.push(c.r, c.g, c.b)
        this.coatings.push(finish[1], finish[2], finish === paint ? 1 : 0, finish[3] ?? 0)
        this.pivots.push(this.pivotY, this.pivotZ)
        if (x && y) {
          const i = offset + y * (nx + 1) + x
          const a = i - nx - 2,
            b = a + 1,
            d = i - 1
          if (flip) this.indices.push(a, d, b, b, d, i)
          else this.indices.push(a, b, d, b, i, d)
        }
      }
    }
  }

  box(x: number, y: number, z: number, w: number, h: number, l: number, finish: Finish) {
    for (const sign of [-1, 1]) {
      this.patch(
        1,
        1,
        (s, t) => [x + (sign * w) / 2, y + (t - 0.5) * h, z + (s - 0.5) * l],
        finish,
        sign === 1,
      )
      this.patch(
        1,
        1,
        (s, t) => [x + (s - 0.5) * w, y + (sign * h) / 2, z + (t - 0.5) * l],
        finish,
        sign === 1,
      )
      this.patch(1, 1, (s, t) => [x + (s - 0.5) * w, y + (t - 0.5) * h, z + (sign * l) / 2], finish, sign < 0)
    }
  }

  geometry() {
    const geometry = new THREE.BufferGeometry()
    geometry.setIndex(this.indices)
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3))
    geometry.setAttribute('coating', new THREE.Float32BufferAttribute(this.coatings, 4))
    geometry.setAttribute('pivot', new THREE.Float32BufferAttribute(this.pivots, 2))
    geometry.setAttribute(
      'tint',
      new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage),
    )
    geometry.setAttribute(
      'spin',
      new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2).setUsage(THREE.DynamicDrawUsage),
    )
    geometry.computeVertexNormals()
    return geometry
  }
}

function bodyGeometry(model: number, close: boolean) {
  const [w, l, belt, roof, front, roofF, roofB, back, r, axle] = models[model]
  const truck = model === 1,
    sport = model === 2,
    hatch = truck || model === 3
  const body = new Body()
  const n = close ? 8 : 4
  const arch = r + 0.045
  const sill = truck ? 0.26 : 0.165
  const crown = (u: number) => 0.042 * (1 - u * u)
  const mix = (a: number, b: number, x: number) => a + (b - a) * x
  const endZ = (x: number) => l - 0.032 * (x / w) ** 2 - 0.16 * (x / w) ** 8
  const hoodDrop = (z: number) => 0.13 * Math.max(0, (front - z) / (front + l)) ** 1.5
  const cabinWidth = (t: number) => w * (truck ? 0.922 - 0.127 * t : 0.919 - 0.18 * t)
  const cabinY = (t: number) => mix(belt, roof - 0.046, t)
  const cabinF = (t: number) => mix(front, roofF, t)
  const cabinB = (t: number) => mix(back, roofB, t)
  const glassX = (s: number) => 1.812 * s - 0.906
  const roofCamber = (u: number) => 0.032 * (1 - u ** 4)
  const pillars = close ? 4 : 1

  // Cambered roof, glazing and pillars.
  body.patch(
    n + 2,
    close ? 4 : 1,
    (s, t) => {
      const u = s === 0 || s === 1 ? 2 * s - 1 : glassX((s * (n + 2) - 1) / n)
      return [
        u * cabinWidth(1),
        cabinY(1) + crown(u) + roofCamber(u) * Math.sin(t * Math.PI),
        mix(roofB, roofF, t),
      ]
    },
    paint,
  )
  for (const sign of [-1, 1]) {
    const rear = sign === 1
    const glassPoint = (s: number, t: number): Point => {
      const u = s * 2 - 1
      return [
        u * cabinWidth(t),
        cabinY(t) + crown(u),
        (rear ? cabinB(t) : cabinF(t)) + sign * 0.044 * (1 - u * u) * Math.sin(t * Math.PI),
      ]
    }
    body.patch(n, pillars, (s, t) => glassPoint(0.047 + 0.906 * s, t), smoked, !rear)
    for (const side of [0, 1]) {
      body.patch(
        1,
        pillars,
        (s, t) => glassPoint(side + (1 - 2 * side) * s * 0.047, t),
        paint,
        rear === (side === 1),
      )
    }
    const sideSurface = (s: number, t: number): Point => [
      sign * cabinWidth(t),
      cabinY(t),
      mix(cabinF(t), cabinB(t), s),
    ]
    const sideCut = hatch ? 0.875 : 0.8
    const edge = (from: number, to: number, bottom: number, top: number, finish: Finish) => {
      body.patch(1, 1, (s, t) => sideSurface(mix(from, to, s), mix(bottom, top, t)), finish, rear)
    }
    edge(0, 1, 0, 0.064, trim)
    edge(0, 1, 0.93, 1, paint)
    edge(0, 0.04, 0.064, 0.93, paint)
    edge(0.04, sideCut, 0.064, 0.93, smoked)
    edge(sideCut, 1, 0.064, 0.93, paint)
    if (close) {
      for (const k of sport ? [0.59] : hatch ? [0.411, 0.75] : [0.48]) {
        body.patch(
          1,
          1,
          (s, t) => {
            const p = sideSurface(k + (s - 0.5) * 0.037, 0.05 + 0.89 * t)
            p[0] += sign * 0.006
            return p
          },
          trim,
          rear,
        )
      }
      body.box(sign * (w + 0.04), belt + 0.055, front + 0.27, 0.19, 0.083, 0.155, trim)
      body.box(sign * (w + 0.04), belt + 0.095, front + 0.27, 0.18, 0.048, 0.145, paint)
      if (truck) body.box(sign * 0.664, roof - 0.006, 0.52, 0.042, 0.042, 2.09, alloy)
    }
  }

  // Hood and deck blend into rounded bumper corners.
  for (const sign of [-1, 1]) {
    const rear = sign > 0
    const zStart = rear ? back : front
    const deckU = (s: number) => (s === 0 || s === 1 ? 2 * s - 1 : glassX((s * (n + 2) - 1) / n))
    body.patch(
      n + 2,
      close ? 4 : 1,
      (s, t) => {
        const u = deckU(s),
          x = u * cabinWidth(0)
        const z = mix(zStart, sign * endZ(x), t)
        return [x, belt + crown(u) - hoodDrop(z), z]
      },
      paint,
      rear,
    )
    const face = (x: number, y: number, offset = 0): Point => [x, y, sign * (endZ(x) + offset)]
    const cells = n + 2 + 2 * pillars
    body.patch(
      cells,
      close ? 6 : 2,
      (s, t) => {
        const k = Math.round(s * cells)
        const edge = 1 - Math.min(pillars, k, cells - k) / pillars
        const u = deckU(THREE.MathUtils.clamp((k - pillars) / (n + 2), 0, 1))
        const x = u * mix(cabinWidth(0), w, edge)
        const y = belt + crown(u) - 0.058 * edge * edge
        return face(x, mix(sill, y - hoodDrop(sign * endZ(x)), t))
      },
      paint,
      !rear,
    )
    const band = (a: number, b: number, y: number, h: number, offset: number, finish: Finish, slope = 0) => {
      body.patch(
        Math.abs(a - b) < 0.1 ? 1 : close ? 6 : 2,
        1,
        (s, t) => face(mix(a, b, s), y + (t - 0.5) * h + slope * s, offset),
        finish,
        a > b === rear,
      )
    }
    band(-w * 0.925, w * 0.925, sill + 0.084, 0.168, 0.028, trim)
    if (!rear) {
      band(-w * 0.5, w * 0.5, belt - 0.332, 0.25, 0.03, trim)
      for (const side of [-1, 1])
        band(side * w * 0.48, side * w * 0.92, belt - 0.255, 0.084, 0.035, white, 0.057)
      continue
    }
    const lampY = belt - (truck ? 0.138 : 0.128)
    if (hatch || sport) band(-w * 0.911, w * 0.911, lampY, 0.149, 0.028, trim)
    if (truck) band(-w * 0.835, w * 0.835, lampY + 0.03, 0.025, 0.034, led)
    const plateY = lampY - (sport ? 0.264 : 0.214)
    band(-0.249, 0.249, plateY, 0.158, 0.018, trim)
    band(-0.214, 0.214, plateY, 0.129, 0.026, [0xc7d2df, 0.34, 0.04])
    if (close) {
      // Narrow plate lettering with simple seven-segment glyphs.
      const plate = ['361584', '953226', '447165', '525893'][model]
      const digits = [63, 6, 91, 79, 102, 109, 125, 7, 127, 111]
      for (let j = 0; j < plate.length; j++) {
        const mask = digits[Number(plate[j])]
        const cx = (j - 2.5) * 0.05 + (j < 3 ? -0.01 : 0.01)
        for (let k = 0; k < 7; k++)
          if (mask & (1 << k)) {
            const vertical = k % 3 !== 0
            const x = cx + (vertical ? (k < 3 ? 0.015 : -0.015) : 0)
            const y = plateY - 0.008 + [0.031, 0.016, -0.016, -0.031, -0.016, 0.016, 0][k]
            band(
              x - (vertical ? 0.005 : 0.018),
              x + (vertical ? 0.005 : 0.018),
              y,
              vertical ? 0.032 : 0.009,
              0.031,
              trim,
            )
          }
      }
      band(-0.217, 0.217, plateY + 0.052, 0.017, 0.032, [0x324571, 0.27, 0.2])
      band(-0.055, 0.055, lampY - 0.032, 0.032, 0.041, alloy)
      band(-0.26, 0.26, lampY - 0.115, 0.012, 0.042, alloy)
      band(-w * 0.83, w * 0.83, sill + 0.152, 0.025, 0.05, alloy)
      band(-w * 0.88, w * 0.88, belt - 0.025, 0.014, 0.025, trim)
      if (hatch || sport) {
        const top = hatch ? roof - 0.045 : belt + 0.062
        const z = hatch ? roofB + 0.058 : l - 0.144
        body.box(0, top, z, w * 1.52, 0.043, 0.157, paint)
        body.box(0, top - 0.028, z + 0.081, 0.36, 0.022, 0.01, lens)
      }
    }
    for (const side of [-1, 1]) {
      const x = side * w
      if (sport) {
        for (const k of [0.54, 0.79]) {
          const radius = 0.087
          body.patch(
            close ? 14 : 7,
            1,
            (s, t) => {
              const theta = s * Math.PI * 2,
                rad = radius * (0.55 + 0.45 * t)
              return face(k * x + Math.sin(theta) * rad, lampY + Math.cos(theta) * rad, 0.044)
            },
            led,
          )
        }
      } else {
        const inner = truck ? 0.44 : 0.398
        const slope = model === 3 ? 0.07 : 0.018
        band(x * (inner - 0.04), x * 0.965, lampY, 0.158, 0.038, trim, slope)
        band(x * inner, x * 0.945, lampY, 0.12, 0.047, lens, slope)
        band(x * inner, x * 0.945, lampY + 0.032, close ? 0.035 : 0.065, 0.058, led, slope)
        band(x * 0.84, x * 0.93, lampY - 0.015 + slope, 0.082, 0.059, led)
        if (close) band(x * (inner + 0.035), x * 0.72, lampY - 0.027, 0.017, 0.063, alloy, slope)
      }
      if (close) {
        band(x * 0.71, x * 0.857, sill + 0.219, 0.031, 0.032, lens)
        band(x * 0.514, x * 0.773, sill + 0.069, 0.088, 0.058, alloy)
        band(x * 0.535, x * 0.748, sill + 0.069, 0.064, 0.069, trim)
      }
    }
  }

  // Side panels follow the open wheel wells. Tire sidewalls, rims and
  // spokes share the same pivot and spin together in the vertex shader.
  for (const side of [-1, 1]) {
    const zEnd = endZ(w)
    const segments = [-zEnd, -axle - arch, -axle + arch, axle - arch, axle + arch, zEnd]
    const right = side > 0
    const shoulder = (z: number) => belt - 0.058 - hoodDrop(z)
    body.patch(
      close ? 18 : 6,
      close ? 4 : 1,
      (s, t) => {
        const x = mix(cabinWidth(0), w, t),
          z = (s * 2 - 1) * endZ(x)
        return [side * x, belt - 0.058 * t * t - hoodDrop(z), z]
      },
      paint,
      !right,
    )
    for (let i = 0; i < 5; i++) {
      const opening = i % 2 === 1
      const zAt = (s: number) =>
        mix(segments[i], segments[i + 1], opening ? 0.5 - 0.5 * Math.cos(s * Math.PI) : s)
      const edge = (s: number) => (opening ? r + arch * Math.sin(s * Math.PI) : sill)
      body.patch(
        opening ? n : 2,
        close ? 4 : 1,
        (s, t) => {
          const z = zAt(s)
          return [side * w, mix(edge(s), shoulder(z), t), z]
        },
        paint,
        right,
      )
      if (opening && close) {
        body.patch(
          n,
          1,
          (s, t) => [side * (w + 0.009), edge(s) + 0.021 * t, zAt(s)],
          truck ? trim : paint,
          right,
        )
        body.patch(n, 1, (s, t) => [side * (w - 0.258 * t), edge(s), zAt(s)], rubber, true)
      }
    }
    if (close) {
      body.box(side * (w - 0.011), sill + 0.024, 0, 0.045, 0.052, 2 * (axle - arch), trim)
      for (const k of sport ? [0.32] : [0.045, 0.917]) {
        body.box(side * (w + 0.014), belt - 0.141, k, 0.019, 0.03, 0.145, alloy)
        body.patch(
          1,
          6,
          (s, t) => [side * (w + 0.007), mix(sill + 0.045, belt - 0.121, t), k + 0.113 + s * 0.008],
          trim,
          right,
        )
      }
    }
    for (const z of [-axle, axle]) {
      body.pivotY = r
      body.pivotZ = z
      function ring(ra: number, rb: number, a: number, b: number, finish: Finish) {
        body.patch(
          close ? 20 : 8,
          1,
          (s, t) => {
            const theta = s * Math.PI * 2,
              rad = mix(ra, rb, t) * r
            return [side * (w + mix(a, b, t)), r + Math.sin(theta) * rad, z + Math.cos(theta) * rad]
          },
          finish,
          right,
        )
      }
      ring(1, 1, -0.219, -0.029, rubber)
      ring(1, 0.88, -0.029, 0.002, rubber)
      ring(0.88, close ? 0.71 : 0, 0.002, 0.002, rubber)
      if (close) {
        ring(0.71, 0.63, 0.002, 0.008, alloy)
        ring(0.63, 0, 0.002, 0.002, trim)
        ring(0.17, 0, 0.011, 0.011, alloy)
        const count = sport ? 5 : 8
        for (let j = 0; j < count; j++) {
          const angle = (j * Math.PI * 2) / count
          body.patch(
            1,
            1,
            (s, t) => {
              const theta = angle + (s - 0.5) * (0.53 - 0.41 * t) + 0.11 * t
              const rad = r * (0.121 + 0.55 * t)
              return [side * (w + 0.017), r + Math.sin(theta) * rad, z + Math.cos(theta) * rad]
            },
            alloy,
            !right,
          )
        }
      }
      body.pivotY = 0
      body.pivotZ = 0
      body.box(side * (w - 0.176), r + 0.1, z, 0.052, r * 1.55, arch * 2, rubber)
    }
  }
  body.box(0, (sill + 0.68) / 2, 0, 1.42, 0.68 - sill, 2 * l - 0.26, trim)
  // Sculpt rocker panels and roll off the four corners. Wheels retain
  // their circular profiles and the floor receives baked occlusion.
  for (let i = 0; i < body.positions.length; i += 3) {
    if (body.pivots[(2 * i) / 3] !== 0) continue
    const x = body.positions[i],
      y = body.positions[i + 1],
      z = body.positions[i + 2]
    const shoulder = THREE.MathUtils.clamp((y - sill) / (belt - sill), 0, 1)
    const side = (Math.abs(x) / w) ** 2
    const ends = THREE.MathUtils.smoothstep(Math.abs(z), axle + 0.21, l)
    body.positions[i] +=
      Math.sign(x) * side * (0.033 * Math.sin(shoulder * Math.PI) - 0.028 * (1 - shoulder) - 0.081 * ends)
    body.positions[i + 2] +=
      Math.sign(z) * ends * (-0.052 * (1 - shoulder) ** 2 + 0.026 * Math.sin(shoulder * Math.PI))
    const ao = 0.35 + 0.65 * THREE.MathUtils.smoothstep(y, 0.14, 0.69)
    for (let j = 0; j < 3; j++) body.colors[i + j] *= ao
  }
  return body.geometry()
}

function trafficMaterial() {
  // One PBR draw per instanced model, including metal, glass, lights and tires.
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, envMapIntensity: 1.06 })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      `
      attribute vec4 coating;
      attribute vec4 tint;
      attribute vec2 pivot;
      attribute vec2 spin;
      varying vec4 surfaceParams;
    ` +
      shader.vertexShader
        .replace(
          '<color_vertex>',
          `<color_vertex>
        vColor.rgb *= mix(vec3(1.),tint.rgb,coating.b);
        float brake = position.z > 1. ? (tint.w < 0. ? 4.3 : 1.) : 1.;
        surfaceParams = vec4(coating.rg, coating.a*brake, abs(tint.w));
        mat2 rotateWheel = mat2(spin.x,spin.y,-spin.y,spin.x);
      `,
        )
        .replace(
          '<beginnormal_vertex>',
          `<beginnormal_vertex>
        if (pivot.x > 0.) objectNormal.yz = rotateWheel * objectNormal.yz;
      `,
        )
        .replace(
          '<begin_vertex>',
          `<begin_vertex>
        if (pivot.x > 0.) transformed.yz = pivot + rotateWheel * (transformed.yz - pivot);
      `,
        )
    shader.fragmentShader =
      'varying vec4 surfaceParams;\n' +
      shader.fragmentShader
        .replace(
          'include <roughnessmap_fragment>',
          'include <roughnessmap_fragment>\n roughnessFactor = surfaceParams.x;',
        )
        .replace(
          'include <metalnessmap_fragment>',
          'include <metalnessmap_fragment>\n metalnessFactor = surfaceParams.y;',
        )
        .replace(
          '#include <opaque_fragment>',
          'outgoingLight=mix(totalEmissiveRadiance,outgoingLight,surfaceParams.w);\n#include <opaque_fragment>',
        )
        .replace(
          'include <emissivemap_fragment>',
          'include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * surfaceParams.z;',
        )
  }
  return material
}

function shadowMaterial() {
  const size = 64
  const texels = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = ((x + 0.5) * 2) / size - 1,
        v = ((y + 0.5) * 2) / size - 1
      const d = (u ** 6 + v ** 6) ** (1 / 6)
      texels[4 * (y * size + x) + 3] = 206 * (1 - THREE.MathUtils.smoothstep(d, 0.46, 0.99))
    }
  const map = new THREE.DataTexture(texels, size, size)
  map.magFilter = map.minFilter = THREE.LinearFilter
  map.needsUpdate = true
  return new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  })
}

export class TrafficView {
  private readonly bodies: THREE.InstancedMesh[] = []
  private readonly material = trafficMaterial()
  private readonly shadow = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(3.04, 6.09).rotateX(-Math.PI / 2).translate(0, 0.014, 0),
    shadowMaterial(),
    capacity,
  )
  private readonly matrix = new THREE.Matrix4()
  private readonly frustum = new THREE.Frustum()
  private readonly bounds = new THREE.Sphere(new THREE.Vector3(), 2.85)
  private readonly angles = new Float32Array(capacity)

  constructor(scene: THREE.Scene) {
    for (let i = 0; i < 8; i++) {
      const mesh = new THREE.InstancedMesh(bodyGeometry(i % 4, i < 4), this.material, capacity)
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.frustumCulled = false // individual culling before grouping in update()
      mesh.count = 0
      this.bodies.push(mesh)
      scene.add(mesh)
    }
    this.shadow.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.shadow.frustumCulled = false
    this.shadow.count = 0
    scene.add(this.shadow)
  }

  update(cars: readonly Vehicle[], quality: number, dt: number, camera?: THREE.Camera, metres = 0) {
    const near = 30 + quality * 12
    const far = 166 + quality * 68
    if (camera) {
      camera.updateMatrixWorld()
      this.frustum.setFromProjectionMatrix(
        this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      )
    }
    for (let i = 0; i < 8; i++) this.bodies[i].count = 0
    let count = 0
    for (let i = 0; i < cars.length && i < capacity; i++) {
      const car = cars[i]
      if (car.z > 11 || car.z < -far) continue
      if (camera) {
        // Avoid filling the chase camera with the roof of a following car.
        if (car.z > 3.9 && Math.abs(camera.position.x - car.x) < 1.7) continue
        this.bounds.center.set(car.x, 0.85, car.z)
        if (!this.frustum.intersectsSphere(this.bounds)) continue
      }
      const model = car.kind % 4
      const body = this.bodies[model + (car.z < -near ? 4 : 0)]
      const paint = finishes[car.kind]
      const j = body.count++
      this.matrix.makeRotationY(car.yaw).setPosition(car.x, 0, car.z)
      body.setMatrixAt(j, this.matrix)
      // Tint alpha packs brake state in its sign and the deck shadow in magnitude.
      const deck = Math.abs(((metres - car.z + 549) % 648) - 324)
      const sunlight = 0.42 + 0.58 * THREE.MathUtils.smoothstep(deck, 4.1, 6.8)
      body.geometry.attributes.tint.setXYZW(j, paint.r, paint.g, paint.b, car.braking ? -sunlight : sunlight)
      const angle = (this.angles[i] = (this.angles[i] - (car.speed * dt) / models[model][8]) % (Math.PI * 2))
      body.geometry.attributes.spin.setXY(j, Math.cos(angle), Math.sin(angle))
      this.shadow.setMatrixAt(count++, this.matrix)
    }
    this.shadow.count = count
    this.shadow.instanceMatrix.needsUpdate = true
    for (let i = 0; i < 8; i++) {
      const body = this.bodies[i]
      if (!body.count) continue
      body.instanceMatrix.needsUpdate = true
      body.geometry.attributes.tint.needsUpdate = true
      body.geometry.attributes.spin.needsUpdate = true
    }
  }

  dispose() {
    for (const mesh of [...this.bodies, this.shadow]) {
      mesh.removeFromParent()
      mesh.geometry.dispose()
      mesh.dispose()
    }
    this.shadow.material.map?.dispose()
    this.shadow.material.dispose()
    this.material.dispose()
  }
}
