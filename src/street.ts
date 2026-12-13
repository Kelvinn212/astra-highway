import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// A tower is a chamfered or rounded extrusion. Window mullions, reflections,
// interior lighting and balcony slabs are shaded in facade coordinates.
function tower(rounded: boolean) {
  const points: number[] = [],
    tex: number[] = [],
    normals: number[] = [],
    indices: number[] = []
  const radius = rounded ? 0.28 : 0.015,
    segments = rounded ? 7 : 1
  let u = 0,
    prevX = 0,
    prevZ = 0
  for (let side = 0; side < 4; side++)
    for (let j = 0; j <= segments; j++) {
      const a = (side + j / segments) * Math.PI * 0.5
      const x = (side === 0 || side === 3 ? 1 : -1) * (0.5 - radius) + Math.cos(a) * radius
      const z = (side < 2 ? 1 : -1) * (0.5 - radius) + Math.sin(a) * radius
      const base = points.length / 3
      if (base) u += Math.hypot(x - prevX, z - prevZ)
      for (const y of [0, 1]) {
        points.push(x, y, z)
        tex.push(u, y)
        normals.push(Math.cos(a), 0, Math.sin(a))
      }
      if (base) indices.push(base - 2, base - 1, base, base - 1, base + 1, base)
      prevX = x
      prevZ = z
    }
  const n = points.length / 3
  points.push(...points.slice(0, 6))
  normals.push(1, 0, 0, 1, 0, 0)
  tex.push(u + 1 - 2 * radius, 0, u + 1 - 2 * radius, 1)
  indices.push(n - 2, n - 1, n, n - 1, n + 1, n)
  const g = new T.BufferGeometry()
  g.setIndex(indices)
  g.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  g.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(tex, 2))
  return g
}
const vs = `
varying vec3 facade,wp,vn;
varying vec2 dims;
void main(){
  vec4 w=modelMatrix*instanceMatrix*vec4(position,1.);
  wp=w.xyz;vn=normal;dims=vec2(instanceMatrix[0].x,instanceMatrix[1].y);
  facade=vec3(uv*max(vec2(3.),floor(dims/vec2(1.58,3.25)+.5)),instanceColor.x);
  gl_Position=projectionMatrix*viewMatrix*w;
}`
const fs = `
varying vec3 facade,wp,vn;
varying vec2 dims;
uniform float viewRange;
float hash(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
void main(){
  float id=facade.z;
  vec2 f=facade.xy,c=fract(f),cell=floor(f);
  vec3 n=normalize(vn),ray=normalize(wp-cameraPosition);
  float dist=length(wp-cameraPosition);
  vec2 aa=min(vec2(.21),fwidth(f)*.68);
  float w=hash(cell+id*300.);
  float floorTint=hash(vec2(cell.y,id));
  float strip=hash(vec2(cell.x,id));
  float type=mod(floor(id*18.),5.);
  vec3 refl=reflect(ray,n);
  float r=atan(refl.z,refl.x)*3.8+id*.8+.017*(w-.5);
  float sunrise=pow(max(0.,-refl.z),10.);
  float shade=hash(vec2(floor(r*4.),1.));
  float skyline=smoothstep(.01,.05,.32*shade+.16-refl.y);
  vec3 sky=mix(vec3(1.,.57,.38),vec3(.27,.31,.56),smoothstep(.04,.7,refl.y));
  vec3 glass=mix(vec3(.094,.125,.228),sky*(.57+.39*sunrise),.7+.25*sin(r));
  glass=mix(glass,vec3(.056,.104,.212)+shade*.21,skyline*.79);
  glass+=(w*.08+floorTint*.054+strip*.056-.094);
  glass+=vec3(.68,.39,.29)*sunrise*(.21+.17*cos(r*4.))*(.25+strip);
  vec3 slab=mix(vec3(.22,.208,.29),vec3(.82,.68,.62),id)*(.8+.19*n.z+.16*n.x);
  if(type<1.) {glass*=vec3(.67,.84,1.1);slab=vec3(.73,.62,.58);}
  if(type>3.) {glass*=vec3(.74,.9,1.06);slab=vec3(.24,.23,.32);}
  float inside=step(w,.053+.11*pow(floorTint,3.)+.16*step(wp.y,7.));
  vec3 rooms=mix(vec3(1.,.48,.23),vec3(1.,.89,.69),strip)*(.65+floorTint*.61);
  rooms*=.82+.24*step(c.y,.75)-.3*step(c.x,.15);
  rooms*=1.-.52*step(c.y,.27+.26*hash(vec2(floor(f.x*3.),id)));
  rooms+=.18*(1.-smoothstep(.015,.04,abs(c.y-.84)));
  glass=mix(glass,rooms,inside);
  float col=1.-smoothstep(.024-aa.x,.024+aa.x,abs(c.x-.5));
  float edge=1.-smoothstep(.033-aa.y,.033+aa.y,abs(c.y-.28));
  float balcony=1.-smoothstep(.1-aa.y,.103+aa.y,abs(c.y-.14));
  float rail=1.-smoothstep(.015-aa.y,.015+aa.y,abs(c.y-.44));
  if(type==1. || type==3.){
    glass*=1.-.32*step(c.y,.43);
    glass=mix(glass,vec3(.67,.57,.53),rail*.87);
    glass=mix(glass,slab+.17,balcony);
    glass+=vec3(.6,.28,.10)*(1.-smoothstep(.0,.22,abs(c.y-.03)))*.5;
  }else{
    glass=mix(glass,slab,.82*balcony);
    if(type==2.)glass=mix(glass,slab,step(mod(cell.x,4.),.2)*.87);
  }
  glass=mix(glass,vec3(.14,.14,.20),max(col,edge)*.73);
  if(type==4.){
    vec2 crossbeam=abs(fract(vec2(f.x+f.y*1.42,f.x-f.y*1.42)/14.)-.5)*14.;
    glass=mix(glass,vec3(.94,.77,.64),1.-smoothstep(.06,.24,min(crossbeam.x,crossbeam.y)));
  }
  float crown=max(3.,floor(dims.y/3.25+.5))-f.y;
  if(crown<.21)glass=slab;
  if(crown<.044 || (type==3. && floorTint>.89 && c.y<.056))glass=vec3(1.,.64,.32);
  if(wp.y<5. && dims.y<13.){
    float sign=1.-smoothstep(.024,.146,abs(wp.y-3.82));
    vec3 stripLight=id>.5?vec3(.32,.71,.95):vec3(.98,.46,.18);
    if(id>.28)glass=mix(glass,stripLight,sign*.88);
    glass+=stripLight*exp(-abs(wp.y-3.82)*2.)*.32;
    glass*=1.-.48*step(fract(f.x/3.),.095);
  }
  if(wp.y<2.7)glass*=.67;
  float fog=1.-exp(-pow(dist/viewRange,1.62));
  vec3 mist=mix(vec3(.97,.62,.48),vec3(.9,.50,.565),smoothstep(.1,.37,ray.y));
  gl_FragColor=vec4(mix(glass,mist,fog),1.);
}`

function roadside(bridge = false) {
  const pieces: T.BufferGeometry[] = []
  function add(g: T.BufferGeometry, color: number, x: number, y: number, z: number) {
    g.translate(x, y, z)
    const rgb = new T.Color(color),
      a = g.attributes.normal,
      arr = []
    for (let i = 0; i < a.count; i++) {
      const k = 0.72 + a.getY(i) * 0.29 - a.getX(i) * 0.17 - a.getZ(i) * 0.12
      arr.push(rgb.r * k, rgb.g * k, rgb.b * k)
    }
    g.setAttribute('color', new T.Float32BufferAttribute(arr, 3))
    pieces.push(g.index ? g.toNonIndexed() : g)
  }
  const box = (x: number, y: number, z: number, w: number, h: number, l: number, c: number) =>
    add(new T.BoxGeometry(w, h, l), c, x, y, z)
  if (bridge) {
    // One merged overpass spans all five lanes. Keep the deck above truck height.
    box(0, 6.94, 0, 65, 0.85, 9.45, 0x777180)
    box(0, 7.68, 4.42, 65, 0.84, 0.55, 0xc0a69a)
    box(0, 8.23, 4.42, 65, 0.09, 0.14, 0x494358)
    box(0, 8.5, 4.42, 65, 0.1, 0.16, 0x945766)
    box(0, 7.43, 4.73, 65, 0.08, 0.07, 0xffb574)
    for (let x = -31; x < 32; x += 2) box(x, 8.22, 4.4, 0.11, 0.55, 0.11, 0x423e53)
    for (let i = -3; i <= 3; i++) box(0, 6.42, i * 1.38, 65, 0.51, 0.32, 0x514d60)
    for (const side of [-1, 1]) {
      box(side * 13, 2.8, 0, 1.48, 6.6, 7.8, 0x897583)
      box(side * 13, 5.83, 0, 3, 0.76, 9.05, 0x9e8590)
      for (const x of [3.85, 9.62]) box(side * x, 6.09, 0, 0.29, 0.13, 8.62, 0xffefc7)
      for (let i = -3; i <= 3; i++) box(side * 12.2, 3.42, i * 1.13, 0.22, 6.1, 0.14, 0x675569)
    }
  } else
    for (const s of [-1, 1]) {
      box(s * 19, -0.4, 0, 16, 0.65, 36, 0x373346)
      // Close the gap from the verge to the distant skyline behind low blocks.
      box(s * 69, -0.63, 0, 84, 0.65, 36, 0x695e76)
      box(s * 11.57, 0.23, 0, 1.03, 1.17, 36, 0xa49495)
      box(s * 11.35, 0.78, 0, 0.65, 0.17, 36, 0xe4bd9c)
      box(s * 11.05, 0.075, 0, 0.27, 0.15, 36, 0x665862)
      box(s * 11.43, 1.14, 0, 0.22, 0.11, 36, 0x837789)
      box(s * 11.43, 1.195, 0, 0.22, 0.028, 36, 0xffdbb5)
      box(s * 11.03, 0.53, 0, 0.09, 0.028, 36, 0x665f6d)
      for (let i = 0; i < 9; i++) {
        const z = i * 4 - 16
        box(s * 11.43, 0.976, z, 0.105, 0.35, 0.13, 0x554d60)
        box(s * 11.04, 0.365, z, 0.08, 0.71, 0.039, 0x554d60)
        box(s * 11, 0.71, z, 0.19, 0.106, 0.26, s === 1 ? 0xffffee : 0xff9f19)
      }
      // Tapered poles with a swept cantilever and luminous lamp housing.
      add(new T.CylinderGeometry(0.062, 0.123, 8.4, 8), 0x474151, s * 11.61, 4.9, 0)
      add(new T.CylinderGeometry(0.058, 0.082, 3.84, 7).rotateZ(s * 1.33), 0x4e4354, s * 9.8, 9.48, 0)
      box(s * 7.73, 9.93, 0, 1.16, 0.148, 0.43, 0x494254)
      box(s * 7.73, 9.84, 0, 1.09, 0.065, 0.39, 0xffdfbb)
      box(s * 11.61, 1.46, 0, 0.33, 1.6, 0.35, 0x4e4451)
    }
  const geo = mergeGeometries(pieces)
  for (const p of pieces) p.dispose()
  return geo
}
const destinations = [
  ['Brickell Ave', 'Downtown'],
  ['Biscayne Blvd', 'Bayfront Park'],
  ['MacArthur', 'Miami Beach'],
  ['NE 2nd Ave', 'Wynwood'],
]
function signMap() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 1024
  const c = canvas.getContext('2d')!
  for (const [street, area] of destinations) {
    c.fillStyle = '#004543'
    c.fillRect(0, 0, 1024, 256)
    c.strokeStyle = '#f1ede0'
    c.lineWidth = 6
    c.strokeRect(7, 7, 1010, 242)
    c.fillStyle = '#fffced'
    c.textAlign = 'center'
    c.font = 'bold 86px Arial'
    c.fillText(street, 542, 117, 542)
    c.font = 'bold 49px Arial'
    c.fillText(area, 538, 195, 542)
    c.fillStyle = '#184788'
    c.beginPath()
    c.moveTo(75, 65)
    c.lineTo(238, 65)
    c.lineTo(226, 167)
    c.lineTo(156, 213)
    c.lineTo(86, 167)
    c.closePath()
    c.fill()
    c.stroke()
    c.fillStyle = '#b73732'
    c.fillRect(78, 68, 157, 31)
    c.fillStyle = 'white'
    c.font = 'bold 24px Arial'
    c.fillText('NORTH', 157, 93)
    c.font = 'bold 69px Arial'
    c.fillText('95', 156, 164)
    c.strokeStyle = '#fff9e9'
    c.lineWidth = 15
    c.beginPath()
    c.moveTo(855, 177)
    c.lineTo(940, 92)
    c.moveTo(866, 92)
    c.lineTo(940, 92)
    c.lineTo(940, 166)
    c.stroke()
    c.translate(0, 256)
  }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}
export function street(scene: T.Scene) {
  const group = new T.Group()
  scene.add(group)
  const range = { value: 175 }
  const facade = new T.ShaderMaterial({
    vertexShader: vs,
    fragmentShader: fs,
    uniforms: { viewRange: range },
  })
  const towers = [new T.InstancedMesh(tower(false), facade, 96), new T.InstancedMesh(tower(true), facade, 96)]
  const row = new T.InstancedMesh(roadside(), new T.MeshBasicMaterial({ vertexColors: true }), 13)
  const matrix = new T.Matrix4(),
    swatch = new T.Color()
  const lamps = new T.InstancedMesh(
    new T.PlaneGeometry(2.7, 2.7),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 v;void main(){vec2 p=abs(v-.5);float d=length(p);float m=exp(-d*12.)+.67*exp(-length(p*vec2(4.,37.))*2.)+.3*exp(-p.y*88.-p.x*5.);gl_FragColor=vec4(1.,.73,.37,m);}`,
    }),
    26,
  )
  const signs = new T.InstancedMesh(new T.PlaneGeometry(8, 2), new T.MeshBasicMaterial({ map: signMap() }), 4)
  const address = new T.InstancedBufferAttribute(new Float32Array(4), 1)
  signs.geometry.setAttribute('address', address)
  signs.material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'attribute float address;\n' +
      shader.vertexShader.replace(
        '#include <uv_vertex>',
        '#include <uv_vertex>\n vMapUv.y = (vMapUv.y+3.-address)*.25;',
      )
  }
  const bridges = new T.InstancedMesh(roadside(true), row.material, 2)
  const posts = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial({ color: 0x554354 }), 12)
  const batches = [...towers, row, lamps, signs, posts, bridges]
  group.add(...batches)
  // The camera travels through a fixed ring of 36-metre street sections. Only
  // crossing a section boundary rewrites instance data or its bounding volume.
  let base = -999,
    level = -1
  let seed = 1
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  function block(x: number, z: number, w: number, h: number, kind: number, cylinder: boolean) {
    const b = towers[cylinder ? 1 : 0],
      index = b.count++
    matrix.makeScale(w, h, w).setPosition(x, -1, z)
    b.setMatrixAt(index, matrix)
    swatch.setRGB(kind, 0, 0)
    b.setColorAt(index, swatch)
  }
  return {
    update(metres: number, quality: number) {
      const start = Math.floor(metres / 36)
      group.position.z = metres - start * 36
      if (start === base && quality === level) return
      base = start
      level = quality
      for (const b of batches) b.count = 0
      range.value = 162 + quality * 16
      for (let j = -1; j < 9 + quality; j++) {
        const k = start + j,
          z = -j * 36 - 10
        row.setMatrixAt(row.count++, matrix.makeTranslation(0, 0, z))
        for (let side = -1; side <= 1; side += 2) {
          if (quality > 0 && j < 6 + quality)
            lamps.setMatrixAt(lamps.count++, matrix.makeTranslation(side * 7.73, 9.815, z + 0.15))
          seed = (k + 993) * 31123 + (side + 1) * 17691
          const w = 18 + random() * 15,
            h = 12 + random() ** 1.27 * 59,
            kind = random()
          // Open gaps in the near skyline for alternating stretches of low-rise waterfront.
          const bay = k % 27 >= 16 && k % 27 < 23 && side === 1
          const inset = random() * 16 + 8 * Math.sin(k * 0.74 + 1.6 * side) + (bay ? 48 : 0)
          const x = side * (26 + w / 2 + inset),
            zz = z + side * 4
          block(x, zz, w, h, kind, kind > 0.7)
          if (h > 41) block(x, zz, w * 0.64, h + 4 + random() * 5, kind, false)
          if (!bay) block(side * 32, zz, 21 + random() * 9, 6 + random() * 6, random(), false)
          if (!bay && j < 7 + quality * 2)
            block(
              side * (66 + random() * 15),
              zz - 9,
              29 + random() * 10,
              38 + random() * 83,
              random(),
              k % 4 === 1,
            )
        }
        if (k % 18 === 11) bridges.setMatrixAt(bridges.count++, matrix.makeTranslation(0, 0, z - 17))
        if (k % 6 === 2) {
          address.setX(signs.count, Math.floor(k / 6) % destinations.length)
          const offset = z + 10
          signs.setMatrixAt(signs.count++, matrix.makeTranslation(6.63, 7.72, offset))
          posts.setMatrixAt(
            posts.count++,
            matrix.makeScale(0.28, 8.82, 0.37).setPosition(11.34, 4.4, offset - 0.35),
          )
          for (let i = 0; i < 2; i++)
            posts.setMatrixAt(
              posts.count++,
              matrix.makeScale(9.36, 0.145, 0.29).setPosition(6.75, 7.16 + 1.22 * i, offset - 0.38),
            )
        }
      }
      address.needsUpdate = true
      for (const b of batches) {
        b.instanceMatrix.needsUpdate = true
        if (b.instanceColor) b.instanceColor.needsUpdate = true
        b.computeBoundingSphere()
      }
    },
    dispose() {
      group.removeFromParent()
      signs.material.map?.dispose()
      for (const b of batches) {
        b.geometry.dispose()
        b.dispose()
      }
      facade.dispose()
      row.material.dispose()
      lamps.material.dispose()
      signs.material.dispose()
      posts.material.dispose()
    },
  }
}
