import * as T from 'three'
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'
import { street } from './street'
import { palms } from './palms'

export async function loadSurfaces(renderer: T.WebGLRenderer) {
  const loader = new KTX2Loader().detectSupport(renderer)
  loader.setWorkerLimit(2)
  try {
    const [sky, asphalt] = await Promise.all(
      ['sky', 'asphalt'].map((file) => loader.loadAsync(import.meta.env.BASE_URL + file + '.ktx2')),
    )
    asphalt.wrapS = asphalt.wrapT = T.RepeatWrapping
    asphalt.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy())
    return { sky, asphalt }
  } finally {
    loader.dispose()
  }
}
function environment() {
  // HDR lighting panorama with hard highlights on the glass and paint.
  const w = 1024,
    h = 512,
    texels = new Uint16Array(w * h * 4),
    half = T.DataUtils.toHalfFloat
  for (let x = 0; x < w; x++) {
    const angle = (x / w - 0.5) * Math.PI * 2,
      i = Math.floor(x / 25)
    const roof = 231 + Math.sin(i * 31.67) * 37 + Math.cos(i * 7.2) * 22
    for (let y = 0; y < h; y++) {
      const k = 4 * (x + y * w),
        a = y / h
      const tower = y < 515 - roof && Math.abs(Math.cos(angle)) > 0.26 && y > 249
      const glint = tower && (x % 25 < 2 || (y % 12 < 2 && i % 3 === 0))
      const sunset = Math.exp(-Math.pow((a - 0.51) * 8, 2))
      const sun = 3.8 * Math.exp(-500 * ((a - 0.534) ** 2 + ((angle + 1.68) * 0.16) ** 2))
      const gain = glint ? 2.1 : tower ? 0.13 : a < 0.5 ? 0.065 : 0.82
      texels[k] = half((0.4 + sunset) * gain + sun)
      texels[k + 1] = half((0.45 + sunset * 0.33) * gain + sun * 0.8)
      texels[k + 2] = half((0.85 - sunset * 0.2) * gain + sun * 0.45)
      texels[k + 3] = half(1)
    }
  }
  const map = new T.DataTexture(texels, w, h, T.RGBAFormat, T.HalfFloatType)
  map.mapping = T.EquirectangularReflectionMapping
  map.needsUpdate = true
  map.magFilter = map.minFilter = T.LinearFilter
  return map
}
const skyVS = `
varying vec3 ray;
void main(){
  ray=position;
  gl_Position = (projectionMatrix * vec4(mat3(viewMatrix)*position,1.)).xyww;
}`
const skyFS = `
uniform sampler2D sky;
varying vec3 ray;
void main(){
  vec2 p=ray.xy/max(.1,-ray.z);
  vec3 col=texture2D(sky,vec2(.5+p.x/2.4,p.y/.9)).rgb;
  float r=length(p-vec2(-.036,.073));
  col+=vec3(.17,.10,.04)*exp(-12.*r)+vec3(.26,.16,.07)*exp(-45.*r);
  col=mix(col,vec3(1.,1.,.89),1.-smoothstep(.0195,.021,r));
  gl_FragColor=vec4(col,1.);
}`
const roadVS = `
varying vec3 wp;
void main(){wp=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`
const roadFS = `
varying vec3 wp;
uniform sampler2D surface;
uniform float scroll,bridgeOffset,velocity,detail,shade,braking;
uniform vec2 hero;
float stripe(float x,float w,float aa){return 1.-smoothstep(w-aa,w+aa,abs(x));}
void main(){
  vec2 p=vec2(wp.x,scroll-wp.z);
  vec2 dxy=vec2(fwidth(p.x),fwidth(p.y));
  vec3 v=cameraPosition-wp;
  float d=length(v);
  vec3 base=texture2D(surface,p/6.).rgb;
  vec3 streak=texture2D(surface,p*vec2(.22,.03333333)).rgb;
  vec3 fine=texture2D(surface,p*vec2(.81,.25)).rgb;
  float rock=mix(base.r,fine.r,.54)-.5;
  rock=mix(rock,streak.r-.5,velocity*.31);
  float grain=rock*.345+(base.g-.5)*.072+(streak.g-.5)*.072;
  float lane=fract(p.x/3.85+.5)-.5;
  float wear=stripe(abs(lane)-.248,.052,.065);
  float x=abs(p.x);
  vec3 color=vec3(.205,.219,.285)+grain+wear*.036;
  color-=.035*smoothstep(8.9,10.82,x)+.07*smoothstep(10.,11.1,x);
  float aa=clamp(dxy.x*.56,.001,.13);
  float line=stripe((abs(lane)-.5)*3.85,.078,aa);
  float dash=stripe(mod(p.y+2.,12.)-6.,1.92,clamp(dxy.y,.003,2.));
  float outer=stripe(x-9.625,.097,aa);
  vec3 paint=p.x<0.?vec3(1.,.66,.14):vec3(.95,.89,.82);
  float fading=clamp(.90+grain*1.4,.42,1.);
  color=mix(color,vec3(.96,.92,.91),line*dash*fading);
  color=mix(color,paint,outer*fading);
  float seam=stripe(mod(p.y+.38*sin(p.x*.28),48.)-15.,.026,aa);
  color*=1.-.36*seam;
  float studs=stripe(mod(p.y+2.,12.)-1.,.084,clamp(dxy.y,.006,.2));
  color+=vec3(.9,.58,.2)*line*studs*(1.-smoothstep(18.,70.,d));
  float angle=-v.x/max(.01,v.z);
  float fresnel=pow(1.-clamp(v.y/d,.0,1.),3.);
  float gloss=clamp(.65+grain*1.9+(streak.g-.5)*.77,0.,1.);
  float sun=exp(-abs(angle+.036)*9.5);
  color+=vec3(1.,.54,.26)*gloss*sun*fresnel*.79;
  color+=vec3(.32,.19,.25)*gloss*fresnel*(.5+.5*sin(angle*15.));
  if(detail>0.){
    float pools=pow(max(0.,1.-abs(mod(p.y+16.,36.)-18.)*.13),3.);
    color+=vec3(.34,.22,.11)*gloss*pools*max(0.,1.-abs(x-8.5)*.8);
  }
  color=mix(color,vec3(.97,.638,.553),smoothstep(93.,270.,d));
  float bridge=abs(mod(bridgeOffset-wp.z+549.,648.)-324.);
  float roof=1.-smoothstep(4.5,6.3,bridge);
  color*=1.-.47*roof;
  if(detail>0.)color+=vec3(.21,.15,.07)*gloss*roof*exp(-abs(x-3.85));
  // Contact, soft projected shadow and light reflected off rough pavement.
  vec2 car=wp.xz-hero;
  vec2 q=abs(car)-vec2(.83,2.02);
  float r=length(max(q,0.));
  color*=.25+.75*smoothstep(.075,.69,r);
  if(shade>0.){
    vec2 s=abs(car-vec2(.38,.63))-vec2(.91,2.12);
    color*=.68+.32*smoothstep(.0,.56,length(max(s,0.)));
    color*=1.-.14*stripe(mod(p.y-p.x*.61+6.,36.)-18.,.18,.19)*smoothstep(4.,11.,x);
  }
  if(shade>1.)color*=1.-.1*smoothstep(4.,10.,x)*smoothstep(.1,.6,sin(p.y*.34906585-p.x*.14));
  vec2 light=vec2(abs(car.x)-.72,car.y-2.22);
  float rear=max(0.,1.-length(light*vec2(1.57,.5)));
  color+=gloss*rear*rear*vec3(.82,.027,.012)*(.64+braking);
  gl_FragColor=vec4(color,1.);
}`
export function world(scene: T.Scene, maps: Awaited<ReturnType<typeof loadSurfaces>>) {
  scene.environment = environment()
  scene.fog = new T.FogExp2(0xf8a78e, 0.0056)
  const light = new T.DirectionalLight(0xffcb94, 1.68)
  light.position.set(-4, 5, -7)
  scene.add(light, new T.HemisphereLight(0xffe4f7, 0x847ba6, 1.48))
  const sky = new T.Mesh(
    new T.BoxGeometry(2, 2, 2),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: { sky: { value: maps.sky } },
      vertexShader: skyVS,
      fragmentShader: skyFS,
    }),
  )
  sky.frustumCulled = false
  sky.renderOrder = 11
  scene.add(sky)
  const u = {
    surface: { value: maps.asphalt },
    hero: { value: new T.Vector2() },
    scroll: { value: 0 },
    bridgeOffset: { value: 0 },
    velocity: { value: 0 },
    braking: { value: 0 },
    detail: { value: 0 },
    shade: { value: 0 },
  }
  const road = new T.Mesh(
    new T.PlaneGeometry(24, 400).rotateX(-Math.PI / 2),
    new T.ShaderMaterial({ vertexShader: roadVS, fragmentShader: roadFS, uniforms: u }),
  )
  road.position.z = -184
  scene.add(road)
  const city = street(scene),
    trees = palms(scene)
  return {
    update(metres: number, x: number, speed: number, braking: boolean, quality: number, shadow: number) {
      u.hero.value.x = x
      u.scroll.value = metres % 720
      u.bridgeOffset.value = metres % 648
      u.velocity.value = speed / 90
      u.braking.value = +braking
      u.detail.value = quality
      u.shade.value = shadow
      const bridge = Math.abs(((metres + 549) % 648) - 324)
      const sun = T.MathUtils.smoothstep(bridge, 4.1, 6.8)
      light.intensity = 1.68 * (0.08 + 0.92 * sun)
      scene.environmentIntensity = 0.54 + 0.46 * sun
      city.update(metres, quality)
      trees.update(metres, quality)
    },
    dispose() {
      city.dispose()
      trees.dispose()
      scene.remove(road, sky)
      sky.geometry.dispose()
      sky.material.dispose()
      road.geometry.dispose()
      road.material.dispose()
      scene.environment?.dispose()
      scene.environment = null
      maps.sky.dispose()
      maps.asphalt.dispose()
    },
  }
}
