import * as THREE from 'three'

const { PI, cos, sin, pow, max, floor } = Math

// Stable randomness tied to the section of road. Geometry and transforms are
// independent of the frame on which a section first comes into view.
function noise(i: number) {
  i = Math.imul(i ^ (i >>> 16), 0x7feb352d)
  i = Math.imul(i ^ (i >>> 15), 0x846ca68b)
  return ((i ^ (i >>> 16)) >>> 0) / 4294967296
}

function treeGeometry(level: number) {
  const positions: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  const color = new THREE.Color()
  function vertex(x: number, y: number, z: number, tint: number, shade: number) {
    color.setHex(tint).multiplyScalar(shade)
    colors.push(color.r, color.g, color.b)
    positions.push(x, y, z)
    return positions.length / 3 - 1
  }

  // A swelling root, a bowed trunk with ring scars, then a flared crownshaft.
  const sides = [8, 6, 5][level]
  const rings = [33, 10, 4][level]
  const steps = level === 0 ? rings * 2 : rings
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const ridge = level === 0 && (i & 1) === 1
    const r = 0.169 + 0.148 * pow(1 - t, 7) + 0.153 * pow(t, 15) + (ridge ? 0.021 : 0)
    for (let j = 0; j < sides; j++) {
      const a = (j * 2 * PI) / sides
      const size = r * (0.94 + 0.12 * noise(2133 + i * sides + j))
      const light = (0.71 + 0.43 * sin(a + 1)) * (0.72 + 0.48 * noise(77 * i + j))
      const k = vertex(
        0.78 * t - 0.36 * sin(t * PI) + size * cos(a),
        t * 9.88 + 0.023 * cos(a * 2 + i) - 0.03,
        0.19 * sin(t * PI) + size * sin(a),
        ridge ? 0x67473d : level ? 0x523a36 : 0x423033,
        light,
      )
      if (i) {
        const next = j === sides - 1 ? k + 1 - sides : k + 1
        indices.push(k, k - sides, next, next, k - sides, next - sides)
      }
    }
  }

  // Fronds grow in a spiral. Low leaves droop, young central leaves point up.
  // The same profiles drive both individual pinnae and cheaper distant ribbons.
  for (let leaf = 0; leaf < 26; leaf++) {
    const id = 17 + leaf * 61
    const age = leaf / 25
    const a = leaf * 2.39996 + noise(id) * 0.25
    const dx = cos(a),
      dz = sin(a)
    const length = (1.29 + 2.19 * sin(age * PI)) * (0.82 + noise(id + 1) * 0.32)
    const rise = age * 4.91 - 2.68 + 0.51 * noise(id + 2)
    const bend = 0.31 + 0.81 * sin(age * PI) + noise(id + 3) * 0.36
    const drift = noise(id + 4) - 0.5
    const tint = leaf < 3 ? 0x43312b : leaf < 10 ? 0x1e382c : leaf < 18 ? 0x244832 : 0x476035
    const light = (0.7 + noise(id + 5) * 0.54) * (0.73 + age * 0.27)
    function blade(t: number, offset: number, droop: number, advance: number, shade: number) {
      const radius = length * (1.25 * t - 0.25 * t * t) + advance
      const height = 9.67 + age * 0.19 + rise * t + 4 * bend * t * (1 - t) - droop
      const lateral = drift * t * t + offset
      return vertex(
        0.78 + radius * dx - lateral * dz,
        height,
        radius * dz + lateral * dx,
        tint,
        light * shade * (0.43 + 0.83 * t),
      )
    }
    const segments = [19, 9, 5][level]
    let l = 0,
      r = 0
    for (let i = 0; i <= segments; i++) {
      const t = i / segments
      const size = pow(max(0, sin(0.06 + 3.08 * t)), 0.62)
      const width = 0.055 * (1 - t) + [0.044, 0.112, 0.292][level] * size
      const left = blade(t, -width, width * 0.18, 0, 0.84)
      const right = blade(t, width, width * 0.44, 0, 1.08)
      if (i) {
        indices.push(l, left, r, r, left, right)
        if (level < 2 && i > 1) {
          for (let side = -1; side <= 1; side += 2) {
            const k = id + i * 91 + side
            const reach = (0.35 + noise(k) * 0.29) * size + 0.07
            const fall = (0.34 + noise(k + 3) * 0.54) * reach
            const forward = (0.32 + noise(k + 5) * 0.29) * reach
            const tip = blade(t, side * reach, fall, forward, 0.92 + 0.63 * noise(k + 1))
            const b0 = side < 0 ? l : r,
              b1 = side < 0 ? left : right
            indices.push(b0, tip, b1)
          }
        }
      }
      l = left
      r = right
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  return geometry
}

export function palms(scene: THREE.Scene) {
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
  const groups = [0, 1, 2].map((level) => {
    const trees = new THREE.InstancedMesh(treeGeometry(level), material, 42)
    trees.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    trees.name = 'Roadside palms LOD ' + level
    scene.add(trees)
    return trees
  })
  const matrix = new THREE.Matrix4()
  const scale = new THREE.Vector3()
  const spacing = 22
  let previous = NaN,
    lastQuality = -1
  return {
    update(metres: number, quality: number) {
      // Move the entire field with one transform per group. Upload instance
      // matrices only when crossing a section boundary or changing quality.
      const section = floor(metres / spacing)
      for (let i = 0; i < groups.length; i++) groups[i].position.z = metres - section * spacing
      if (section === previous && quality === lastQuality) return
      previous = section
      lastQuality = quality
      for (let i = 0; i < groups.length; i++) groups[i].count = 0
      const far = 11 + quality * 2
      for (let j = 0; j <= far; j++) {
        const level = j < 1 + quality ? 0 : j < 4 + quality * 2 ? 1 : 2
        const trees = groups[level]
        for (let side = 0; side < 2; side++) {
          const id = (section + j) * 32 + side * 16 + 1107
          const x = (14.15 + 3.35 * noise(id)) * (side ? 1 : -1)
          const z = -(j * spacing + 6 + side * 8 + noise(id + 1) * 4)
          const radius = 0.9 + 0.29 * noise(id + 2)
          scale.set(radius, 0.699 + 0.443 * noise(id + 3), radius)
          matrix
            .makeRotationY(noise(id + 4) * 2 * PI)
            .scale(scale)
            .setPosition(x, 0, z)
          trees.setMatrixAt(trees.count++, matrix)
        }
      }
      for (let i = 0; i < groups.length; i++) {
        const trees = groups[i]
        trees.instanceMatrix.needsUpdate = true
        trees.computeBoundingSphere()
      }
    },
    dispose() {
      for (const trees of groups) {
        scene.remove(trees)
        trees.geometry.dispose()
        trees.dispose()
      }
      material.dispose()
    },
  }
}
