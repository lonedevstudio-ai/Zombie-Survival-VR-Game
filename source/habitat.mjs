// Somewhere to stand in the headset: a burning waste around the map table, with
// a level horizon and firm ground, darker by night like the village.
// It is one coloured mesh, one sky and some embers, so it costs three draws.
import * as T from './three.mjs'
import { randomSeed } from './layout.mjs'

const rand = randomSeed(77)
const wave = (a, k) =>
  Math.sin(a * 3 + k) * 0.5 + Math.sin(a * 7 + k * 2.3) * 0.3 + Math.sin(a * 13 + k * 0.7) * 0.2
function land() {
  const pos = [],
    rgb = [],
    haze = [],
    tint = new T.Color(),
    turf = new T.Color(),
    patch = new T.Color()
  function tri(a, b, c, color, shade, far) {
    tint.set(color).multiplyScalar(shade)
    for (const p of [a, b, c]) {
      pos.push(...p)
      rgb.push(tint.r, tint.g, tint.b)
      haze.push(far)
    }
  }
  // Firm, level ground nearby, gently uneven further out.
  const radii = [0, 0.9, 1.9, 3.1, 4.8, 7.5, 12, 19, 30, 48],
    parts = 36,
    rocks = [0x3a2a26, 0x44302a, 0x2f2321, 0x4d352c, 0x3b2c2b, 0x33201d, 0x523a30]
  const point = (i, j) => {
    const a = ((j % parts) + (i % 2) * 0.5) * ((Math.PI * 2) / parts),
      r = radii[i],
      up = r < 4 ? 0 : (r - 4) * 0.018 * wave(a, i)
    return [Math.cos(a) * r, up, Math.sin(a) * r]
  }
  for (let i = 0; i + 1 < radii.length; i++)
    for (let j = 0; j < parts; j++) {
      const far = Math.min(0.62, (radii[i] / 48) ** 0.8 * 0.72),
        // Plain ash underfoot, so nothing competes with the map. The broken rock
        // shows further off.
        mix = Math.min(1, 0.18 + radii[i] / 14),
        color = () =>
          turf
            .set(0x3a2d29)
            .lerp(patch.set(rocks[Math.floor(rand() * rocks.length)]), mix)
            .getHex(),
        shade = () => 0.98 + (rand() - 0.5) * (0.07 + 0.16 * mix)
      if (i) tri(point(i, j), point(i + 1, j), point(i, j + 1), color(), shade(), far)
      tri(point(i, j + 1), point(i + 1, j), point(i + 1, j + 1), color(), shade(), far)
    }
  // Cracks full of lava, well clear of where the player stands. A haze below
  // zero marks what gives off its own light.
  const LAVA = -1
  const level = (a, r) => {
    const i = Math.max(0, radii.findIndex((v) => v > r) - 1)
    return r < 4 ? 0 : (r - 4) * 0.018 * Math.max(wave(a, i), wave(a, i + 1)) + 0.09
  }
  for (let n = 0; n < 15; n++) {
    let a = (n / 15) * Math.PI * 2 + rand() * 0.3,
      r = 6.5 + rand() * 3,
      last
    for (let k = 0; k < 9; k++) {
      const wide = (0.1 + r * 0.014) * (k === 0 || k === 8 ? 0.1 : 0.7 + rand() * 0.6),
        x = Math.cos(a) * r,
        z = Math.sin(a) * r,
        y = level(a, r),
        next = [
          [x - Math.sin(a) * wide, y, z + Math.cos(a) * wide],
          [x + Math.sin(a) * wide, y, z - Math.cos(a) * wide],
        ]
      if (last) {
        const color = k % 3 ? 0xff5a12 : 0xffa02c
        tri(last[0], last[1], next[0], color, 1, LAVA)
        tri(last[1], next[1], next[0], color, 1, LAVA)
      }
      last = next
      a += (rand() - 0.5) * 0.26
      r += 1.6 + rand() * 2.4
    }
  }
  // Three lines of jagged peaks, each deeper in the smoke than the last.
  for (const [r, base, high, color, far, k] of [
    [46, 0.8, 6, 0x2a1a18, 0.2, 1],
    [70, 3, 13, 0x2e1a17, 0.42, 4],
    [104, 8, 24, 0x3a1d18, 0.64, 9],
  ]) {
    const parts = 72,
      top = (j) => {
        const a = ((j % parts) / parts) * Math.PI * 2
        // Every other point drops away, which leaves a row of teeth.
        const tooth = j % 2 ? 0.45 : 0.8 + 0.3 * Math.sin(j * 5.3 + k)
        return [Math.cos(a) * r, base + high * tooth * Math.max(0.1, 0.5 + 0.5 * wave(a, k)), Math.sin(a) * r]
      }
    for (let j = 0; j < parts; j++) {
      const a = top(j),
        b = top(j + 1),
        shade = 0.88 + rand() * 0.2
      tri([a[0], -3, a[2]], [b[0], -3, b[2]], b, color, shade, far)
      tri([a[0], -3, a[2]], b, a, color, shade, far)
    }
  }
  function box(x, z, y, w, h, d, color, far, turn = 0) {
    const c = Math.cos(turn),
      s = Math.sin(turn),
      at = (u, v, t) => [x + u * c - v * s, y + t, z + v * c + u * s],
      ring = (t, k) => [
        at(-w * k, -d * k, t),
        at(w * k, -d * k, t),
        at(w * k, d * k, t),
        at(-w * k, d * k, t),
      ],
      lo = ring(0, 0.5),
      hi = ring(h, 0.42)
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4,
        shade = [1, 0.78, 0.62, 0.86][i]
      tri(lo[i], lo[j], hi[j], color, shade, far)
      tri(lo[i], hi[j], hi[i], color, shade, far)
    }
    tri(hi[0], hi[1], hi[2], color, 1.12, far)
    tri(hi[0], hi[2], hi[3], color, 1.12, far)
  }
  // Volcanoes, with lava running down the side that faces the player.
  for (const [a, r, wide, high] of [
    [-1.15, 88, 30, 34],
    [0.75, 96, 24, 25],
    [2.9, 92, 28, 30],
  ]) {
    const x = Math.cos(a) * r,
      z = Math.sin(a) * r,
      ring = (n, k, y) => {
        const b = (n / 14) * Math.PI * 2
        return [x + Math.cos(b) * wide * k, y, z + Math.sin(b) * wide * k]
      }
    for (let n = 0; n < 14; n++) {
      const shade = 0.75 + rand() * 0.4
      tri(ring(n, 1, -2), ring(n + 1, 1, -2), ring(n + 1, 0.17, high), 0x2c1815, shade, 0.4)
      tri(ring(n, 1, -2), ring(n + 1, 0.17, high), ring(n, 0.17, high), 0x2c1815, shade, 0.4)
      tri(ring(n, 0.17, high), ring(n + 1, 0.17, high), [x, high + 1.2, z], 0xff7a1e, 1, LAVA)
    }
    for (const side of [-0.32, 0.05, 0.36]) {
      let last
      for (let k = 0; k <= 7; k++) {
        const t = k / 7,
          out = (0.17 + 0.83 * t * 0.72) * wide + 1.2,
          b = a + Math.PI + side * (0.5 + t) + 0.07 * Math.sin(k * 2.1 + side * 9),
          thin = 0.55 + 0.5 * (1 - t),
          y = high - (high + 2) * t * 0.72,
          px = x + Math.cos(b) * out,
          pz = z + Math.sin(b) * out,
          next = [
            [px - Math.sin(b) * thin, y, pz + Math.cos(b) * thin],
            [px + Math.sin(b) * thin, y, pz - Math.cos(b) * thin],
          ]
        if (last) {
          const color = k < 3 ? 0xffa02c : 0xff4c10
          tri(last[0], last[1], next[0], color, 1, LAVA)
          tri(last[1], next[1], next[0], color, 1, LAVA)
        }
        last = next
      }
    }
  }
  // Spikes of black rock, near enough to give the place a sense of size.
  for (const [a, r, h] of [
    [0.5, 9, 2],
    [1.15, 10.5, 1.5],
    [2.1, 9.5, 2.3],
    [2.9, 11, 1.7],
    [4.3, 10, 1.4],
    [5.4, 9.6, 2.1],
  ]) {
    const x = Math.cos(a) * r,
      z = Math.sin(a) * r
    for (let n = 0; n < 5; n++) {
      const at = (m) => {
        const b = (m / 5) * Math.PI * 2 + a
        return [x + Math.cos(b) * 0.55, -0.1, z + Math.sin(b) * 0.55]
      }
      tri(at(n), at(n + 1), [x + 0.35 * Math.sin(a * 5), h * 1.6, z], 0x34221f, 0.7 + n * 0.12, 0.05)
    }
  }
  // A ruined black chapel on its hill, always ahead and to the left on arrival.
  const [cx, cz] = [-19, -41]
  box(cx, cz, 1.2, 9, 3.1, 4.4, 0x2b1c1a, 0.25, 0.4)
  box(cx - 4.6, cz - 1.9, 1.2, 3.2, 6.6, 3.2, 0x32201d, 0.25, 0.4)
  box(cx - 4.6, cz - 1.9, 7.8, 2.6, 3.6, 2.6, 0x1c1212, 0.25, 0.4)
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  g.setAttribute('haze', new T.Float32BufferAttribute(haze, 1))
  return g
}
export function habitat(scene) {
  const group = new T.Group()
  group.name = 'Hellscape'
  group.visible = false
  const shared = {
    light: { value: new T.Color() },
    horizon: { value: new T.Color() },
    zenith: { value: new T.Color() },
    dark: { value: 0 },
    clock: { value: 0 },
    // From 0, the player's own room, to 1.
    shown: { value: 0 },
    moon: { value: new T.Vector3(0.45, 0.5, -0.74).normalize() },
  }
  const bolt = new T.Color()
  let sky, embers
  // Built the first time someone enters VR. Phones never pay for it.
  function build() {
    const ground = new T.Mesh(
      land(),
      new T.ShaderMaterial({
        uniforms: shared,
        side: T.DoubleSide,
        vertexShader: `
attribute vec3 color;
attribute float haze;
varying vec3 tint;
uniform vec3 light,horizon;
uniform float clock;
void main(){
  // Lava swells and fades slowly, out of step from one place to the next.
  tint=haze<0.?color*(.86+.16*sin(clock*.8+position.x*.35+position.z*.27)):mix(color*light,horizon,haze);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`,
        fragmentShader: `
varying vec3 tint;
uniform float shown;
void main(){gl_FragColor=vec4(tint,1.);
#include <colorspace_fragment>
gl_FragColor*=shown;
}`,
      }),
    )
    ground.name = 'Ground'
    ground.renderOrder = 1
    sky = new T.Mesh(
      new T.SphereGeometry(140, 24, 14),
      new T.ShaderMaterial({
        uniforms: shared,
        side: T.BackSide,
        depthWrite: false,
        vertexShader: `
varying vec3 way;
void main(){way=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: `
varying vec3 way;
uniform vec3 horizon,zenith,moon;
uniform float dark,clock,shown;
void main(){
  vec3 d=normalize(way);
  vec3 c=mix(horizon,zenith,pow(clamp(d.y*1.15,0.,1.),.6));
  // Bands of smoke, lit from beneath by the fires.
  vec2 s=d.xz/(max(d.y,0.)+.22);
  float t=clock*.012;
  float smoke=sin(s.x*2.1+t*3.+sin(s.y*1.7-t)*1.3)*.5+sin(s.y*3.3-t*2.+sin(s.x*2.6)*1.1)*.3+sin((s.x+s.y)*5.7+t*4.)*.2;
  c=mix(c,horizon*.32,smoothstep(-.1,.75,smoke)*.62*smoothstep(0.,.12,d.y));
  c+=horizon*.5*exp(-max(d.y,0.)*9.);
  float m=dot(d,moon);
  c+=dark*(vec3(.85,.16,.07)*smoothstep(.9988,.9991,m)+vec3(.2,.03,.01)*pow(max(m,0.),160.));
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
  gl_FragColor*=shown;
}`,
      }),
    )
    sky.renderOrder = 2
    // Embers drift up all round, but never within arm's reach of the map.
    const at = [],
      pace = []
    for (let i = 0; i < 320; i++) {
      const a = rand() * Math.PI * 2,
        r = 3.2 + 26 * rand() ** 1.4
      at.push(r * Math.cos(a), rand() * 12, r * Math.sin(a))
      pace.push(0.18 + 0.4 * rand())
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(at, 3))
    g.setAttribute('pace', new T.Float32BufferAttribute(pace, 1))
    embers = new T.Points(
      g,
      new T.ShaderMaterial({
        uniforms: shared,
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        // Embers add light and nothing else, so no dark squares over a real room.
        premultipliedAlpha: true,
        vertexShader: `
attribute float pace;
uniform float clock;
varying float life;
void main(){
  vec3 p=position;
  p.y=mod(p.y+clock*pace,12.);
  p.x+=.4*sin(clock*pace*1.7+position.z);
  p.z+=.4*cos(clock*pace*1.3+position.x);
  life=smoothstep(0.,.8,p.y)*(1.-smoothstep(7.,12.,p.y))*(.7+.3*sin(clock*3.*pace+position.x*9.));
  vec4 v=modelViewMatrix*vec4(p,1.);
  gl_PointSize=clamp(34./-v.z,1.5,7.);
  gl_Position=projectionMatrix*v;
}`,
        fragmentShader: `
varying float life;
uniform float shown;
void main(){
  float r=length(gl_PointCoord-.5)*2.;
  gl_FragColor=vec4(vec3(1.,.34,.07)*life*(1.-smoothstep(.2,1.,r)),1.);
  #include <colorspace_fragment>
  gl_FragColor=vec4(gl_FragColor.rgb*shown,0.);
}`,
      }),
    )
    embers.frustumCulled = false
    embers.renderOrder = 3
    group.add(ground, sky, embers)
    scene.add(group)
  }
  let floor = true,
    placed = false,
    now = [1, 0, 1],
    // The colours of the sky before any lightning.
    still = null,
    kind = '',
    part = 0,
    warm = 0
  return {
    group,
    get kind() {
      return kind
    },
    get part() {
      return part
    },
    // 'hell', 'room', or nothing outside the headset. Built and drawn unseen for
    // a few frames on the way in, so the first swap does not stumble.
    show(next, hasFloor = true, smooth = false) {
      if (next && !sky) {
        build()
        this.light(...now)
      }
      if (next && !kind) warm = 4
      kind = next
      floor = hasFloor
      if (!smooth) {
        part = kind === 'hell' ? 1 : 0
        placed = false
      }
      this.fade(0)
    },
    // One world melts into the other in about a second.
    fade(dt) {
      const to = kind === 'hell' ? 1 : 0
      part = to > part ? Math.min(to, part + dt / 1.1) : Math.max(to, part - dt / 1.1)
      shared.shown.value = part * part * (3 - 2 * part)
      if (warm && dt) warm--
      group.visible = !!kind && (part > 0 || to > 0 || warm > 0)
      // Out of sight, it may turn to face the player again.
      if (!part) placed = false
    },
    // Face the landscape the way the player is facing. Without a floor level
    // from the headset, assume someone sitting or standing at average height.
    follow(head, dt = 0, steady = false) {
      this.fade(dt)
      if (!steady) shared.clock.value = (performance.now() / 1000) % 3600
      if (placed || !group.visible || !head.position.lengthSq()) return
      placed = true
      const ahead = new T.Vector3(0, 0, -1).applyQuaternion(head.quaternion)
      group.rotation.y = Math.atan2(-ahead.x, -ahead.z)
      group.position.set(head.position.x, floor ? 0 : head.position.y - 1.4, head.position.z)
    },
    light(bright, glow, elevation, air = {}) {
      now = [bright, glow, elevation, air]
      shared.light.value
        .setRGB(0.42, 0.17, 0.12)
        .lerp(new T.Color(1.25, 0.82, 0.68), bright)
        .lerp(new T.Color(1.2, 0.6, 0.4), glow * 0.4)
      shared.horizon.value
        .setRGB(0.16, 0.022, 0.008)
        .lerp(new T.Color(0.52, 0.13, 0.035), bright)
        .lerp(new T.Color(0.62, 0.17, 0.03), glow * 0.62)
      shared.zenith.value
        .setRGB(0.012, 0.002, 0.003)
        .lerp(new T.Color(0.1, 0.018, 0.014), bright)
        .lerp(new T.Color(0.13, 0.02, 0.02), glow * 0.45)
      // The weather over the map is the weather here.
      const dim = 1 - 0.34 * Math.max(air.rain || 0, 0.5 * (air.fog || 0))
      for (const part of ['light', 'horizon', 'zenith']) shared[part].value.multiplyScalar(dim)
      still = [shared.horizon.value.clone(), shared.zenith.value.clone()]
      shared.dark.value = Math.max(0, 1 - bright * 2.2)
      // Keep the moon clear of the chapel and drifting slowly through the night.
      shared.moon.value.set(0.55 + 0.25 * elevation, 0.5 - 0.12 * elevation, -0.7).normalize()
    },
    // A storm lights up the clouds a little, from 0 to 1. Never enough to dazzle.
    flash(n) {
      if (!still) return
      shared.horizon.value.copy(still[0]).add(bolt.setRGB(0.07 * n, 0.07 * n, 0.1 * n))
      shared.zenith.value.copy(still[1]).add(bolt.setRGB(0.045 * n, 0.05 * n, 0.09 * n))
    },
  }
}
