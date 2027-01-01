// Grass that bends in the wind, and birds that wheel over the map. Neither does
// anything, and neither can be pressed. One draw call each.
import * as T from './three.mjs'
import { W, H, U, randomSeed } from './layout.mjs'
import { zoneAt, wet } from './zones.mjs'
import { rig } from './light.mjs'

// How thick the grass grows in each place, or none where it is paved or dug up.
const thick = { village: 1, field: 1, forest: 0.7, marsh: 1, farm: 0.7 },
  TUFTS = 3400,
  BLADES = 5
export function meadow(root, picture, free) {
  // The colour of the ground there, from a small copy of the painted map.
  const small = document.createElement('canvas')
  small.width = W
  small.height = H
  const c = small.getContext('2d', { willReadFrequently: true })
  c.drawImage(picture, 0, 0, W, H)
  const seen = c.getImageData(0, 0, W, H)?.data,
    rand = randomSeed(3907),
    spot = [],
    tint = [],
    col = new T.Color()
  for (let tries = 0; tries < TUFTS * 3 && spot.length < TUFTS * 4; tries++) {
    const x = 2 + rand() * (W - 4),
      y = 2 + rand() * (H - 4),
      turn = rand() * 6.283,
      size = 0.6 + rand() * 0.75
    if (rand() > (thick[zoneAt(x, y).key] || 0) || wet(x, y, 6.2) || !free(x, y)) continue
    const k = (Math.floor(x) + Math.floor(y) * W) * 4,
      at = (n) => seen?.[k + n] ?? 150
    col.setRGB(at(0) / 255, at(1) / 255, at(2) / 255, T.SRGBColorSpace)
    spot.push(x, y, turn, size)
    // A little greener than the ground, some of it dry.
    tint.push(col.r * (0.55 + rand() * 0.35), col.g * (0.68 + rand() * 0.3), col.b * 0.55)
  }
  const pos = []
  for (let i = 0; i < BLADES; i++) {
    const a = (i / BLADES) * 6.283 + (i % 2) * 0.5,
      far = 0.1 + (i % 3) * 0.13,
      [u, v] = [Math.cos(a) * far, Math.sin(a) * far],
      [p, q] = [-Math.sin(a) * 0.09, Math.cos(a) * 0.09]
    pos.push(u - p, v - q, 0, u + p, v + q, 0, u * 2.4, v * 2.4, 0.75 + (i % 2) * 0.35)
  }
  const g = new T.InstancedBufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('spot', new T.InstancedBufferAttribute(new Float32Array(spot), 4))
  g.setAttribute('tint', new T.InstancedBufferAttribute(new Float32Array(tint), 3))
  g.instanceCount = spot.length / 4
  const mesh = new T.Mesh(
    g,
    rig.join(
      new T.ShaderMaterial({
        side: T.DoubleSide,
        uniforms: { ...rig.uniforms },
        vertexShader: `
${rig.common}
attribute vec4 spot;
attribute vec3 tint;
uniform mat4 shadowMat;
uniform float wind;
varying vec3 col;
void main(){
  float c=cos(spot.z),s=sin(spot.z),near=smoothstep(.95,1.5,length(modelMatrix[0].xyz));
  vec3 p=position*spot.w*near;
  p.xy=mat2(c,s,-s,c)*p.xy;
  float gust=.6*sin(clock*1.7+spot.x*.35+spot.y*.21)+.4*sin(clock*3.3+spot.x*.9);
  p.xy+=vec2(.95,.36)*wind*p.z*p.z*(.16+.2*gust);
  vec3 foot=vec3(spot.x-${W / 2}.,${H / 2}.-spot.y,0.);
  vec3 light=skyCol+sunCol*max(sunDir.z,0.)*sunny((shadowMat*vec4((foot+vec3(0.,0.,.3))*${U},1.)).xyz)*overcast(spot.xy)
    +lamps(spot.xy,0.);
  col=misty(tint*mix(.75,1.5,position.z)*light*(1.-.2*rain),spot.xy,position.z);
  gl_Position=projectionMatrix*modelViewMatrix*vec4((foot+p)*${U},1.);
}`,
        fragmentShader: `
varying vec3 col;
void main(){
  gl_FragColor=vec4(col,1.);
  #include <colorspace_fragment>
}`,
      }),
    ),
  )
  mesh.name = 'Grass'
  mesh.frustumCulled = false
  root.add(mesh)
  return mesh
}

// Three flocks of crows: the middle and size of the circle each flies in, how
// fast, and how high.
const flocks = [
    [96, 60, 34, 0.11, 24],
    [238, 60, 30, -0.13, 38],
    [120, 158, 40, 0.09, 20],
  ],
  BIRDS = 6
export function crows(root) {
  const ring = [],
    bird = []
  flocks.forEach(([x, y, r, speed, high], f) => {
    for (let i = 0; i < BIRDS; i++) {
      ring.push(x, y, r, speed)
      // Strung out behind the first, some wide of it and some below.
      bird.push(
        f * 2 - Math.sign(speed) * i * 0.085,
        ((i * 37) % 11) - 5,
        high + ((i * 23) % 7) - 3,
        i * 1.7 + f,
      )
    }
  })
  const g = new T.InstancedBufferGeometry(),
    body = [
      [0.75, 0, 0],
      [-0.5, 0.16, 0],
      [-0.5, -0.16, 0],
      [-0.4, 0, 0],
      [-1.05, 0.22, 0],
      [-1.05, -0.22, 0],
    ],
    wing = (s) => [
      [0.3, 0.05 * s, 0],
      [-0.3, 0.05 * s, 0],
      [0.1, 0.85 * s, 0],
      [-0.3, 0.05 * s, 0],
      [-0.3, 0.8 * s, 0],
      [0.1, 0.85 * s, 0],
      [0.1, 0.85 * s, 0],
      [-0.3, 0.8 * s, 0],
      [-0.35, 1.6 * s, 0],
    ]
  g.setAttribute('position', new T.Float32BufferAttribute([...body, ...wing(1), ...wing(-1)].flat(), 3))
  g.setAttribute('ring', new T.InstancedBufferAttribute(new Float32Array(ring), 4))
  g.setAttribute('bird', new T.InstancedBufferAttribute(new Float32Array(bird), 4))
  g.instanceCount = ring.length / 4
  const mesh = new T.Mesh(
    g,
    new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: {
        clock: rig.uniforms.clock,
        dusk: rig.uniforms.dusk,
        rain: rig.uniforms.rain,
        skyCol: rig.uniforms.skyCol,
      },
      vertexShader: `
attribute vec4 ring,bird;
uniform float clock,dusk,rain;
varying float up;
void main(){
  // They roost once it gets dark, and while it rains.
  float out_=1.-smoothstep(.25,.7,max(dusk,rain));
  float a=clock*ring.w+bird.x,far=ring.z+bird.y+5.*sin(clock*.11+bird.x*3.);
  vec2 at=ring.xy+far*vec2(cos(a),sin(a))+9.*vec2(sin(clock*.047+ring.x),cos(clock*.039+ring.y));
  // A few beats of the wings, and then a glide.
  float beat=smoothstep(-.2,.5,sin(clock*.9+bird.w*2.)),flap=mix(.22,.75*sin(clock*13.+bird.w),beat);
  vec3 p=position*1.35*out_;
  p.z+=abs(p.y)*flap;
  float go=-(a+1.5707963*sign(ring.w)),c=cos(go),s=sin(go);
  up=.6+.4*flap*sign(position.y);
  p.z+=p.y*.35*sign(ring.w);
  p.xy=mat2(c,s,-s,c)*p.xy;
  p+=vec3(at.x-${W / 2}.,${H / 2}.-at.y,bird.z+1.5*sin(clock*.23+bird.w));
  gl_Position=out_<.01?vec4(2.,2.,2.,1.):projectionMatrix*modelViewMatrix*vec4(p*${U},1.);
}`,
      fragmentShader: `
uniform vec3 skyCol;
varying float up;
void main(){
  gl_FragColor=vec4(vec3(.07,.075,.09)*(.4+up)*(.6+skyCol),1.);
  #include <colorspace_fragment>
}`,
    }),
  )
  mesh.name = 'Crows'
  mesh.frustumCulled = false
  root.add(mesh)
  return mesh
}
