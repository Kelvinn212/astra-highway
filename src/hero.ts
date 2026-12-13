import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'

export async function createHero() {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const { scene: root } = await loader.loadAsync(import.meta.env.BASE_URL + 'hero.glb')
  const wheels: THREE.Mesh[] = []
  const materials = new Map<string, THREE.MeshStandardMaterial>()
  const geometries = new Set<THREE.BufferGeometry>()
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return
    const material = obj.material as THREE.MeshStandardMaterial
    if (material.name === 'wheel') wheels.push(obj)
    materials.set(material.name, material)
    geometries.add(obj.geometry)
    obj.matrixAutoUpdate = false
    obj.updateMatrix()
  })
  const hubs = new THREE.InstancedMesh(wheels[0].geometry, wheels[0].material, wheels.length)
  hubs.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  for (let i = 0; i < wheels.length; i++) {
    const wheel = wheels[i]
    hubs.setMatrixAt(i, wheel.matrix)
    wheel.removeFromParent()
  }
  root.add(hubs)
  const halo = root.getObjectByName('halo') as THREE.Mesh
  const emission = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  })
  halo.material = emission
  const lacquer = materials.get('lacquer')!
  lacquer.emissive.setHex(0x580300)
  lacquer.envMapIntensity = 1.07
  const glass = materials.get('glass')!
  glass.envMapIntensity = 0.72
  const brakeStrip = materials.get('core')!
  const lamps = materials.get('lamp')!
  emission.opacity = 0.43
  let angle = 0
  return {
    root,
    update(speedMps: number, brake: boolean, steer: number, dt: number) {
      angle = (angle - (speedMps * dt) / 0.351) % (Math.PI * 2)
      for (let i = 0; i < wheels.length; i++) {
        const wheel = wheels[i]
        const left = wheel.position.x < 0
        const turn = wheel.position.z < 0 ? -0.19 * steer : 0
        wheel.rotation.set(left ? -angle : angle, left ? Math.PI + turn : turn, 0, 'YXZ')
        wheel.updateMatrix()
        hubs.setMatrixAt(i, wheel.matrix)
      }
      hubs.instanceMatrix.needsUpdate = true
      brakeStrip.emissiveIntensity = brake ? 5 : 1
      emission.opacity = brake ? 0.95 : 0.43
      lamps.emissiveIntensity = brake ? 3 : 0.86
    },
    dispose() {
      root.removeFromParent()
      hubs.dispose()
      emission.dispose()
      for (const geometry of geometries) geometry.dispose()
      for (const material of materials.values()) material.dispose()
    },
  }
}
