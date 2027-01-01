// The sun, the moon, wind and water, for everything that is part of the map.
//
// All of it is worked out in the map's own space, so picking the map up and
// turning it carries the light and the shadows along, and nothing has to be done
// again. The shadows are drawn once into a picture seen from the sun, and only
// drawn again when the sun has moved a little or something has been built.
import * as T from './three.mjs'
import { W, H, U } from './layout.mjs'

const vec = (x, y, z) => ({ value: new T.Vector3(x, y, z) })
// Shared by every material below, so one change reaches all of them.
export const sky = {
  sunDir: vec(-0.4, -0.45, 0.8),
  sunCol: vec(0.6, 0.57, 0.5),
  skyCol: vec(0.5, 0.52, 0.56),
  landCol: vec(0.34, 0.31, 0.26),
  shadowMap: { value: null },
  shadowClip: { value: new T.Matrix4() },
  shadowMat: { value: new T.Matrix4() },
  noise: { value: null },
  // Seconds, for wind and water. How strong the wind is, and how thick the cloud.
  clock: { value: 0 },
  wind: { value: 1 },
  cloud: { value: 0.35 },
  // How hard it is raining, and how thick the fog lies.
  rain: { value: 0 },
  mist: { value: 0 },
  // Soft edges to the shadows, and tiles, planks and stones, or neither.
  soft: { value: 1 },
  fine: { value: 1 },
  // How far the evening has got, for anything with a lamp in it. Which buildings
  // have one lit, and the light that lamps, torches and fires throw on whatever
  // is round them, as a picture of the map from above.
  dusk: { value: 0 },
  homes: { value: null },
  glow: { value: null },
}
// How much trouble to go to: 2 for everything, 1 with hard edges to the shadows,
// and 0 with plain colours as well.
export function detail(n) {
  sky.soft.value = n > 1 ? 1 : 0
  sky.fine.value = n > 0 ? 1 : 0
}
// What a surface is made of, kept beside its normal.
export const PLAIN = 0,
  TILES = 1,
  STONE = 2,
  PLANKS = 3,
  LEAVES = 4,
  GLASS = 6,
  GLOWS = 7

// The same light for anything that is not drawn by the graphics card: the 2D map
// and the outline round a chosen building.
const FIXED = new T.Vector3(-0.42, 0.3, 0.86).normalize()
export const shadeOf = (x, y, z) => 0.62 + 0.42 * Math.max(0, x * FIXED.x + y * FIXED.y + z * FIXED.z)

const common = `
uniform vec3 sunDir,sunCol,skyCol,landCol;
uniform sampler2D noise,glow;
uniform float clock,cloud,dusk,soft,fine,rain,mist;
#ifdef CASTS
uniform highp sampler2DShadow shadowMap;
#endif
// How much sun gets to a place. The four corners of a texel soften the edge.
float sunny(vec3 q){
#ifdef CASTS
  if(soft<.5)return texture(shadowMap,q);
  vec3 e=vec3(.55/${'SIZE'}.,-.55/${'SIZE'}.,0.);
  return .25*(texture(shadowMap,q+e.xxz)+texture(shadowMap,q+e.xyz)+texture(shadowMap,q+e.yxz)+texture(shadowMap,q+e.yyz));
#else
  return 1.;
#endif
}
// Clouds drift over the whole map. xy is in metres.
float overcast(vec2 xy){
  float n=texture2D(noise,xy*.0039+vec2(clock*.0011,clock*.0004)).r;
  return 1.-cloud*smoothstep(.44,.68,n);
}
// Lamplight at a place, and how high up it is, in metres. It never quite holds still.
vec3 lamps(vec2 xy,float tall){
  if(dusk<.01)return vec3(0.);
  return texture2D(glow,xy/vec2(${W}.,${H}.)).rgb*(dusk*1.5*exp(-.1*max(tall-1.5,0.))*
    (.94+.06*sin(clock*9.+xy.x*.7)*sin(clock*5.3+xy.y*.9)));
}
float chance(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
// Fog lies on the ground in banks that drift, and leaves the roofs clear.
vec3 misty(vec3 col,vec2 xy,float tall){
  if(mist<.01)return col;
  float n=texture2D(noise,xy*.0061+vec2(clock*.0019,-clock*.0012)).r;
  return mix(col,skyCol*1.1+sunCol*.45,mist*(.3+.52*smoothstep(.34,.68,n))*exp(-.075*max(tall,0.)));
}
`
// The patterns only show from close enough to make them out, or they would shimmer.
const patterns = `
vec3 surface(vec3 col,vec3 g,float kind){
  // g is across the face, up it, and how far up from the ground, in metres.
  vec2 w=fwidth(g.xy);
  float px=max(w.x,w.y);
  if(kind<.5||kind>4.5||fine<.5)return col;
  if(kind<1.5){
    vec2 q=vec2(g.x*1.7,g.y*2.5);
    q.x+=.5*mod(floor(q.y),2.);
    vec2 f=fract(q);
    float near=clamp(1.7-px*7.,0.,1.),
      seam=smoothstep(0.,.2,f.y)*smoothstep(0.,.1,f.x)*smoothstep(1.,.9,f.x);
    return col*mix(1.,(.74+.26*seam)*(.9+.24*chance(floor(q))),near);
  }
  if(kind<2.5){
    vec2 q=vec2(g.x*1.05,g.y*2.1);
    q.x+=.5*mod(floor(q.y),2.);
    vec2 f=fract(q);
    float near=clamp(1.5-px*6.,0.,1.),
      seam=smoothstep(0.,.13,f.y)*smoothstep(1.,.87,f.y)*smoothstep(0.,.06,f.x)*smoothstep(1.,.94,f.x);
    return col*mix(1.,(.9+.1*seam)*(.95+.1*chance(floor(q))),near);
  }
  if(kind<3.5){
    float q=g.y*2.9,f=fract(q),near=clamp(1.6-px*8.,0.,1.);
    float grain=texture2D(noise,vec2(g.x*.09,g.y*.9)).a;
    return col*mix(1.,(.76+.24*smoothstep(0.,.2,f))*(.88+.24*grain),near);
  }
  // Leaves are darker underneath and towards the trunk.
  float n=texture2D(noise,g.xy*.34).g+texture2D(noise,g.zx*.21).a;
  return col*(.68+.42*smoothstep(.4,6.,g.z))*(.82+.36*(n*.5)*(1.+.4*clamp(1.4-px*3.,0.,1.)));
}
`
// Everything with sides: houses, trees, rocks and cranes. A face is lit from
// whichever side it is seen, so it does not matter which way round it was drawn.
const solidVertex = `
attribute vec4 color,nor;
uniform mat4 shadowMat;
uniform vec3 sunDir;
uniform float clock,wind;
uniform sampler2D homes;
varying vec3 lands,grain,place;
varying vec4 tone,tint;
void main(){
  vec3 p=position,n=normalize(nor.xyz);
  // What it is made of, and which of its windows this is.
  float made=floor(nor.w*127.+.5),kind=mod(made,8.);
  vec2 xy=vec2(p.x/${U}+${W / 2}.,${H / 2}.-p.y/${U});
  float tall=p.z/${U};
  place=vec3(xy,floor(made/8.));
  if(kind>3.5&&kind<4.5){
    // Tops sway more than trunks, in gusts that cross the map.
    float gust=.6+.4*sin(clock*.43+xy.x*.03-xy.y*.021);
    p.xy+=wind*gust*.03*tall*vec2(sin(clock*1.9+xy.x*.31+xy.y*.23),.6*sin(clock*2.3+xy.x*.27))*${U};
  }
  tint=vec4(pow(color.rgb,vec3(2.2)),texelFetch(homes,ivec2(int(color.a*255.+.5),0),0).r);
  // Towards the sun, up, what it is made of, and how high.
  tone=vec4(0.,n.z,kind,tall);
  vec2 along=abs(n.z)>.995?vec2(1.,0.):normalize(vec2(-n.y,n.x));
  grain=vec3(dot(vec2(xy.x,-xy.y),along),abs(n.z)>.995?xy.y:tall,tall);
  lands=vec3(0.);
#ifdef LIT
  tone.x=dot(n,sunDir);
  // Measured a little way off the face, towards the light, or it shades itself.
  vec3 off=n*(tone.x<0.?-1.:1.)*.2*${U};
  lands=(shadowMat*vec4(position+off,1.)).xyz;
#endif
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`
const solidFragment = `
varying vec3 lands,grain,place;
varying vec4 tone,tint;
void main(){
  float side=gl_FrontFacing?1.:-1.,kind=tone.z;
  vec3 col=surface(tint.rgb,grain,kind);
  if(kind>6.5){
    // Fire and lamps need no light of their own.
    gl_FragColor=vec4(tint.rgb*1.25,1.);
  }else{
    float up=tone.y*side,sun=max(tone.x*side,0.)*sunny(lands)*overcast(place.xy);
    vec3 light=mix(landCol,skyCol,up*.5+.5);
    // Less of the sky reaches the foot of a wall.
    if(up<.6)light*=mix(.74,1.,smoothstep(0.,2.4,tone.w));
    light+=sunCol*sun+lamps(place.xy,tone.w);
    // Wet through, and darker for it.
    col*=1.-rain*(.1+.16*max(up,0.));
    if(kind>5.5&&up<.8){
      // Glass, with thin bars across it. After dark a lamp shows behind some of it.
      vec2 q=grain.xz*vec2(.74,.8),f=abs(fract(q)-.5);
      float near=clamp(1.6-6.*max(fwidth(q.x),fwidth(q.y)),0.,1.),
        bars=mix(1.,smoothstep(.49,.43,max(f.x,f.y)),near),
        which=place.z>14.5?chance(floor(grain.xz*vec2(.37,.38))):place.z/15.,
        on=step(which+.01,tint.w)*dusk*bars;
      col=mix(col*.8,skyCol*1.1,.3+.25*bars)*light*mix(.7,1.,bars);
      col=mix(col,vec3(1.3,.74,.27)*(.75+.35*which),on);
    }else col*=light;
    gl_FragColor=vec4(misty(col,place.xy,tone.w),1.);
  }
  #include <colorspace_fragment>
}`
// The ground: the painted picture, with grass close up, cloud passing over, and
// water that moves. \`marks\` says where there is water, and how far from the bank.
const groundVertex = `
uniform mat4 shadowMat;
varying vec2 at,xy;
varying vec3 lands,eye;
void main(){
  at=uv;
  xy=vec2(position.x/${U}+${W / 2}.,${H / 2}.-position.y/${U});
  lands=(shadowMat*vec4(position+vec3(0.,0.,.12*${U}),1.)).xyz;
  mat4 back=inverse(modelMatrix);
  eye=isOrthographic
    ?(back*vec4(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2],0.)).xyz
    :(back*vec4(cameraPosition,1.)).xyz-position;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`
const groundFragment = `
uniform sampler2D ground,marks;
uniform float wind;
varying vec2 at,xy;
varying vec3 lands,eye;
void main(){
  vec3 col=texture2D(ground,at).rgb;
  vec4 mark=texture2D(marks,at);
  float px=max(fwidth(xy.x),fwidth(xy.y)),water=smoothstep(.42,.58,mark.r);
  // Tufts and grit, which fade out before they are too small to see.
  float near=clamp(1.25-px*3.2,0.,1.);
  float rough=(texture2D(noise,xy*.083).g-.5)*.2+(texture2D(noise,xy*.61).a-.5)*.34*near;
  col*=1.+rough*(1.-water)*(1.-.55*mark.g);
  float pool=0.,ring=0.;
  if(rain>.01){
    // Rain darkens the ground, and lies in a few long puddles, most of all on the
    // roads. A ring spreads wherever a drop lands in one.
    float dry=rain*(1.-water);
    pool=dry*smoothstep(.63,.7,texture2D(noise,xy*vec2(.031,.038)).r+.06*mark.g);
    col*=1.-dry*(.24+.3*pool);
    if(fine>.5&&near>.01){
      vec2 q=xy*1.3,c=floor(q),at_=fract(q)-.5-(vec2(chance(c+3.1),chance(c+7.7))-.5)*.4;
      float t=fract(clock*1.4+chance(c)*7.);
      ring=near*rain*(1.-t)*smoothstep(.07,0.,abs(length(at_)-t*.36))*(.5*water+pool);
    }
  }
  float sun=max(sunDir.z,0.)*sunny(lands)*overcast(xy);
  vec3 light=skyCol+sunCol*sun+lamps(xy,0.);
  if(water>.004){
    // Two sets of slow ripples slide over each other, and drift downstream.
    vec4 a=texture2D(noise,xy*vec2(.034,.021)+vec2(clock*.0035,-clock*.021)),
      b=texture2D(noise,xy*vec2(.061,.045)+vec2(-clock*.008,-clock*.034));
    float calmer=clamp(1.5-px*1.4,.2,1.);
    vec2 slope=vec2(a.g+b.b-1.,a.b+b.g-1.)*(.4+.6*wind)*calmer;
    vec3 n=normalize(vec3(slope*.55,1.)),v=normalize(eye);
    float glance=pow(1.-clamp(dot(v,n),0.,1.),3.);
    // Brighter on the side of each ripple that faces the sky.
    vec3 river=col*light*(.8+slope.x*.42-slope.y*.28)+skyCol*(.05+.42*glance);
    float spark=pow(max(dot(reflect(-sunDir,n),v),0.),24.);
    river+=sunCol*.55*spark*sunny(lands);
    // A little foam where it meets the bank.
    float edge=smoothstep(.74,.56,mark.r)*smoothstep(.44,.54,mark.r);
    river=mix(river,light*vec3(.78,.88,.85),edge*smoothstep(.46,.72,a.g*.5+b.g*.5)*.5);
    col=mix(col*light,river,water);
  }else col*=light;
  if(pool>.004||ring>.004){
    // From straight above a puddle is hardly more than a dark patch. From low
    // down it holds the sky, and any light that is close.
    float glance=pow(1.-clamp(normalize(eye).z,0.,1.),2.);
    col=mix(col,skyCol*1.1+sunCol*.3+lamps(xy,0.)*.4,clamp(pool*(.1+.6*glance)+ring*.4,0.,.8));
  }
  gl_FragColor=vec4(misty(col,xy,0.),1.);
  #include <colorspace_fragment>
}`
// Signs and anything else with words on it.
const boardVertex = `
uniform mat4 shadowMat;
varying vec2 at,xy;
varying vec3 lands;
void main(){
  at=uv;
  xy=vec2(position.x/${U}+${W / 2}.,${H / 2}.-position.y/${U});
  lands=(shadowMat*vec4(position+vec3(0.,0.,.3*${U}),1.)).xyz;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`
const boardFragment = `
uniform sampler2D ground;
varying vec2 at,xy;
varying vec3 lands;
void main(){
  vec3 light=skyCol+sunCol*max(sunDir.z,0.)*sunny(lands)+lamps(xy,2.);
  // Never so dark that it cannot be read.
  gl_FragColor=vec4(texture2D(ground,at).rgb*max(light,vec3(.3,.34,.42)),1.);
  #include <colorspace_fragment>
}`

const SIZE = 2048
const material = (vertexShader, fragmentShader, more = {}, defines = {}) => {
  const m = new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexShader,
    fragmentShader: common.replaceAll('SIZE', SIZE) + fragmentShader,
    uniforms: { ...sky, ...more },
    defines: { LIT: '', ...defines },
  })
  return rig.join(m)
}
// Every material made here, to be told when there are shadows to look up.
const lit = []
export const solid = () => material(solidVertex, patterns + solidFragment)
// The inside of a workshop with its roof off: the same shapes, but lit evenly.
export function indoors() {
  const m = new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexShader: `
attribute vec4 color,nor;
varying vec3 tint;
void main(){
  tint=pow(color.rgb,vec3(2.2))*(.66+.38*abs(dot(normalize(nor.xyz),normalize(vec3(-.42,.3,.86)))));
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`,
    fragmentShader: `
varying vec3 tint;
void main(){
  gl_FragColor=vec4(tint,1.);
  #include <colorspace_fragment>
}`,
  })
  return m
}
export const floor = (ground, marks) =>
  material(groundVertex, groundFragment, { ground: { value: ground }, marks: { value: marks } })
export const board = (words) => material(boardVertex, boardFragment, { ground: { value: words } })
// Lines for a shader of somebody else's that wants the same light.
export const rig = {
  common: common.replaceAll('SIZE', SIZE),
  uniforms: sky,
  join(m) {
    lit.push(m)
    if (sky.shadowMap.value) m.defines.CASTS = ''
    return m
  },
  leave: (m) => lit.splice(lit.indexOf(m), 1),
}

// ------------------------------------------------------------------ the noise
// One small picture that repeats: slow clouds, tufts, ripples and grit.
export function noisy(size = 256) {
  const out = new Uint8Array(size * size * 4)
  let seed = 4711
  const rand = () => ((seed = (seed * 48271) % 2147483647) & 65535) / 65535
  const layer = (cells) => {
    const grid = Float32Array.from({ length: cells * cells }, rand),
      at = (x, y) => grid[(x % cells) + (y % cells) * cells]
    return (x, y) => {
      const u = (x / size) * cells,
        v = (y / size) * cells,
        i = Math.floor(u),
        j = Math.floor(v),
        s = (u - i) ** 2 * (3 - 2 * (u - i)),
        t = (v - j) ** 2 * (3 - 2 * (v - j))
      return (
        (at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) +
        (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t
      )
    }
  }
  const mixes = [
    [4, 8, 16, 32],
    [16, 32, 64],
    [24, 48, 96],
    [64, 128, 256],
  ].map((list) => list.map(layer))
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      mixes.forEach((list, k) => {
        let sum = 0,
          all = 0
        list.forEach((f, n) => {
          const w = 0.55 ** n
          sum += f(x, y) * w
          all += w
        })
        out[(x + y * size) * 4 + k] = Math.round(
          255 * Math.min(1, Math.max(0, 0.5 + (sum / all - 0.5) * 1.5)),
        )
      })
  const tex = new T.DataTexture(out, size, size, T.RGBAFormat)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}
sky.noise.value = noisy()

// ------------------------------------------------------------------- lamplight
// One number for each building: none, or how many of its windows are lit. The
// first is for everything that is not a building.
const HOMES = 128,
  homes = new T.DataTexture(new Uint8Array(HOMES), HOMES, 1, T.RedFormat)
// One dot for each metre of the map.
const glow = new T.DataTexture(new Uint8Array(W * H * 4), W, H, T.RGBAFormat)
glow.minFilter = glow.magFilter = T.LinearFilter
homes.needsUpdate = glow.needsUpdate = true
sky.homes.value = homes
sky.glow.value = glow
// `lit` is how brightly each building is lit, from 0 to 1. `lights` are the
// places where something burns: x, y, how far it reaches, and its colour.
export function kindle(lit, lights) {
  const at = homes.image.data
  at.fill(0)
  lit.forEach((n, id) => (at[id + 1] = Math.round(255 * n)))
  homes.needsUpdate = true
  const sum = new Float32Array(W * H * 3)
  for (const { x, y, reach, color } of lights)
    for (let v = Math.max(0, Math.ceil(y - reach)); v < Math.min(H, y + reach); v++)
      for (let u = Math.max(0, Math.ceil(x - reach)); u < Math.min(W, x + reach); u++) {
        const far = 1 - ((u + 0.5 - x) ** 2 + (v + 0.5 - y) ** 2) / reach ** 2
        if (far > 0) for (let k = 0; k < 3; k++) sum[(u + v * W) * 3 + k] += color[k] * far * far
      }
  const out = glow.image.data
  for (let i = 0; i < W * H; i++)
    for (let k = 0; k < 3; k++) out[i * 4 + k] = Math.min(255, Math.round(255 * sum[i * 3 + k]))
  glow.needsUpdate = true
}

// ---------------------------------------------------------------- the sun's way
const smooth = (x, a, b) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const blend = (list, x, out) => {
  // `list` is stops of [x, r, g, b] in order.
  let i = 0
  while (i < list.length - 2 && x > list[i + 1][0]) i++
  const [a, b] = [list[i], list[i + 1]],
    t = Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0])))
  return out.set(a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t)
}
// By how high the sun is, from -1 at midnight to 1 at one o'clock.
const SUN = [
    [-0.08, 0, 0, 0],
    [0.02, 0.42, 0.18, 0.07],
    [0.16, 0.86, 0.5, 0.25],
    [0.4, 0.78, 0.63, 0.45],
    [1, 0.66, 0.62, 0.53],
  ],
  SKY = [
    [-0.4, 0.07, 0.12, 0.27],
    [-0.12, 0.12, 0.16, 0.32],
    [0.05, 0.33, 0.3, 0.38],
    [0.3, 0.41, 0.44, 0.5],
    [1, 0.43, 0.47, 0.54],
  ],
  LAND = [
    [-0.4, 0.035, 0.05, 0.11],
    [-0.1, 0.07, 0.07, 0.12],
    [0.1, 0.25, 0.19, 0.16],
    [1, 0.33, 0.3, 0.24],
  ]
// The hours the sun is up, a little longer than the working day at either end.
const NOON = 13,
  HALF = 7.6
const flat = new T.Vector3(),
  bare = new T.Vector3()
// Lightning, from 0 to 1, on top of whatever light there is.
export function flash(n) {
  sky.skyCol.value.set(bare.x + 0.55 * n, bare.y + 0.62 * n, bare.z + 0.8 * n)
}
export function heavens(hour, { cloud = 0.3, rain = 0, fog = 0 } = {}) {
  const turn = ((((hour - NOON + 12 + 24) % 24) - 12) / HALF) * (Math.PI / 2),
    up = Math.abs(turn) < Math.PI / 2 ? Math.cos(turn) : -Math.min(1, (Math.abs(turn) - Math.PI / 2) * 1.2),
    { sunDir, sunCol, skyCol, landCol } = sky
  blend(SUN, up, sunCol.value)
  blend(SKY, up, skyCol.value)
  blend(LAND, up, landCol.value)
  sky.cloud.value = cloud
  sky.rain.value = rain
  sky.mist.value = fog
  if (up > -0.08) {
    // Up in the east, round by the south. Never so low that shadows cross the map.
    sunDir.value.set(-Math.sin(turn), -0.46, Math.max(0.24, Math.cos(turn)))
  } else {
    // Moonlight is faint, and comes from the other side.
    const moon = smooth(-up, 0.08, 0.3)
    sunCol.value.set(0.1 * moon, 0.15 * moon, 0.27 * moon)
    sunDir.value.set(0.46, -0.3, 0.84)
  }
  sunDir.value.normalize()
  sky.dusk.value = 1 - smooth(up, -0.06, 0.3)
  // Under thick cloud there is little sun, hardly a shadow, and a greyer light.
  const grey = Math.max(rain, fog * 0.85, Math.max(0, cloud - 0.5) * 0.7)
  if (grey) {
    const { x, y, z } = skyCol.value,
      even = (x + y + z) / 3
    sunCol.value.multiplyScalar(1 - 0.76 * grey)
    skyCol.value.lerp(flat.set(even * 0.96, even, even * 1.07), 0.55 * grey).multiplyScalar(1 - 0.06 * grey)
    // Lamps are lit in broad daylight if it is dark enough.
    sky.dusk.value = Math.max(sky.dusk.value, 0.3 * rain)
  }
  bare.copy(skyCol.value)
  return up
}

// ------------------------------------------------------------------ the shadows
const depthOnly = `void main(){gl_FragColor=vec4(1.);}`
const plainDepth = new T.ShaderMaterial({
  side: T.DoubleSide,
  colorWrite: false,
  vertexShader: 'uniform mat4 shadowClip;void main(){gl_Position=shadowClip*vec4(position,1.);}',
  fragmentShader: depthOnly,
  uniforms: { shadowClip: sky.shadowClip },
})
// For shapes made of boxes the graphics card builds by itself.
export const blockDepth = (place) =>
  new T.ShaderMaterial({
    side: T.DoubleSide,
    colorWrite: false,
    vertexShader:
      'uniform mat4 shadowClip;' + place + 'void main(){gl_Position=shadowClip*vec4(place(),1.);}',
    fragmentShader: depthOnly,
    uniforms: { shadowClip: sky.shadowClip },
  })
const TALL = 30 * U,
  // How far the sun has to move before it is worth drawing them again.
  STEP = Math.cos(0.011)
export function shadows(casters) {
  const scene = new T.Scene(),
    camera = new T.Camera(),
    was = new T.Vector3(),
    stamps = casters.map(() => -1),
    proxies = casters.map(({ mesh, depth }) => {
      const m = new T.Mesh(mesh.geometry, depth || plainDepth)
      m.frustumCulled = false
      scene.add(m)
      return m
    })
  scene.matrixWorldAutoUpdate = false
  let target = null,
    last = -Infinity
  const f = new T.Vector3(),
    r = new T.Vector3(),
    u = new T.Vector3(),
    p = new T.Vector3()
  // Everything that could throw or catch a shadow, seen from the sun.
  function aim() {
    f.copy(sky.sunDir.value)
    r.set(0, 1, 0).cross(f).normalize()
    u.crossVectors(f, r)
    const lo = [Infinity, Infinity, Infinity],
      hi = [-Infinity, -Infinity, -Infinity]
    for (let i = 0; i < 8; i++) {
      p.set((i & 1 ? 0.505 : -0.505) * W * U, (i & 2 ? 0.505 : -0.505) * H * U, i & 4 ? TALL : -0.2 * U)
      ;[r, u, f].forEach((axis, k) => {
        const d = p.dot(axis)
        lo[k] = Math.min(lo[k], d)
        hi[k] = Math.max(hi[k], d)
      })
    }
    const row = (axis, k, sign = 1) => {
      const s = (2 / (hi[k] - lo[k])) * sign
      return [axis.x * s, axis.y * s, axis.z * s, (-(hi[k] + lo[k]) / (hi[k] - lo[k])) * sign]
    }
    sky.shadowClip.value.set(...row(r, 0), ...row(u, 1), ...row(f, 2, -1), 0, 0, 0, 1)
    sky.shadowMat.value
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.4992, 0, 0, 0, 1)
      .multiply(sky.shadowClip.value)
    was.copy(f)
  }
  function make() {
    const depthTexture = new T.DepthTexture(SIZE, SIZE, T.UnsignedIntType)
    depthTexture.compareFunction = T.LessEqualCompare
    depthTexture.minFilter = depthTexture.magFilter = T.LinearFilter
    target = new T.WebGLRenderTarget(SIZE, SIZE, {
      depthTexture,
      format: T.RedFormat,
      generateMipmaps: false,
    })
    sky.shadowMap.value = depthTexture
    for (const m of lit) {
      m.defines.CASTS = ''
      m.needsUpdate = true
    }
  }
  return {
    // Draws them again if anything has changed. Says whether it did.
    refresh(renderer, now) {
      const moved = was.dot(sky.sunDir.value) < STEP
      let changed = !target
      casters.forEach(({ mesh }, i) => {
        const stamp = mesh.visible ? (mesh.geometry.userData.version || 0) + (mesh.userData.version || 0) : -2
        if (stamp === stamps[i] && proxies[i].geometry === mesh.geometry) return
        stamps[i] = stamp
        proxies[i].geometry = mesh.geometry
        proxies[i].visible = mesh.visible
        changed = true
      })
      // A felled tree can wait a moment for its shadow to go.
      if (!(moved || changed) || (now - last < 180 && target)) {
        if (changed) stamps[0] = -1
        return false
      }
      last = now
      if (!target) make()
      aim()
      const { enabled } = renderer.xr,
        before = renderer.getRenderTarget()
      renderer.xr.enabled = false
      renderer.setRenderTarget(target)
      renderer.clear()
      renderer.render(scene, camera)
      renderer.setRenderTarget(before)
      renderer.xr.enabled = enabled
      return true
    },
    // The graphics card has forgotten everything, so draw them again.
    lost() {
      target?.dispose()
      target = null
    },
  }
}
