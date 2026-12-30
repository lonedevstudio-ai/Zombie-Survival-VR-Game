// Somewhere to stand in the headset: open moorland around the map table, with
// a level horizon and firm ground, lit by the same clock as the village.
// It is one coloured mesh, one sky and some stars, so it costs three draws.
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
    greens = [0x4e5f3f, 0x57663f, 0x485a3c, 0x5f6a45, 0x5a5748, 0x54503f, 0x655a5e]
  const point = (i, j) => {
    const a = ((j % parts) + (i % 2) * 0.5) * ((Math.PI * 2) / parts),
      r = radii[i],
      up = r < 4 ? 0 : (r - 4) * 0.018 * wave(a, i)
    return [Math.cos(a) * r, up, Math.sin(a) * r]
  }
  for (let i = 0; i + 1 < radii.length; i++)
    for (let j = 0; j < parts; j++) {
      const far = Math.min(0.62, (radii[i] / 48) ** 0.8 * 0.72),
        // Plain turf underfoot, so nothing competes with the map. The heather
        // and bracken show further off.
        mix = Math.min(1, 0.18 + radii[i] / 14),
        color = () =>
          turf
            .set(0x505f40)
            .lerp(patch.set(greens[Math.floor(rand() * greens.length)]), mix)
            .getHex(),
        shade = () => 0.98 + (rand() - 0.5) * (0.07 + 0.16 * mix)
      if (i) tri(point(i, j), point(i + 1, j), point(i, j + 1), color(), shade(), far)
      tri(point(i, j + 1), point(i + 1, j), point(i + 1, j + 1), color(), shade(), far)
    }
  // Three lines of hills, each paler than the last.
  for (const [r, base, high, color, far, k] of [
    [46, 0.6, 3.4, 0x46563e, 0.55, 1],
    [70, 3, 6.5, 0x495a4a, 0.72, 4],
    [104, 8, 11, 0x54665f, 0.85, 9],
  ]) {
    const parts = 72,
      top = (j) => {
        const a = ((j % parts) / parts) * Math.PI * 2
        return [Math.cos(a) * r, base + high * Math.max(0, 0.45 + 0.55 * wave(a, k)), Math.sin(a) * r]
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
  // Old standing stones, near enough to give the place a sense of size.
  for (const [a, r, h] of [
    [0.5, 9, 2],
    [1.15, 10.5, 1.5],
    [2.1, 9.5, 2.3],
    [2.9, 11, 1.7],
    [4.3, 10, 1.4],
    [5.4, 9.6, 2.1],
  ])
    box(Math.cos(a) * r, Math.sin(a) * r, -0.1, 0.9, h, 0.55, 0x7a7d74, 0.16, a * 2.3)
  // The real chapel on its hill, always ahead and to the left on arrival.
  const [cx, cz] = [-19, -41]
  box(cx, cz, 1.2, 9, 3.1, 4.4, 0x6f6a5c, 0.5, 0.4)
  box(cx - 4.6, cz - 1.9, 1.2, 3.2, 6.6, 3.2, 0x77705f, 0.5, 0.4)
  box(cx - 4.6, cz - 1.9, 7.8, 2.6, 3.6, 2.6, 0x40484c, 0.5, 0.4)
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  g.setAttribute('haze', new T.Float32BufferAttribute(haze, 1))
  return g
}
export function habitat(scene) {
  const group = new T.Group()
  group.name = 'Moorland'
  group.visible = false
  const shared = {
    light: { value: new T.Color() },
    horizon: { value: new T.Color() },
    zenith: { value: new T.Color() },
    dark: { value: 0 },
    moon: { value: new T.Vector3(0.45, 0.5, -0.74).normalize() },
  }
  let sky, stars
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
void main(){
  tint=mix(color*light,horizon,haze);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`,
        fragmentShader: `
varying vec3 tint;
void main(){gl_FragColor=vec4(tint,1.);
#include <colorspace_fragment>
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
uniform float dark;
void main(){
  vec3 d=normalize(way);
  vec3 c=mix(horizon,zenith,pow(clamp(d.y*1.15,0.,1.),.6));
  float m=dot(d,moon);
  c+=dark*(vec3(.75,.82,.9)*smoothstep(.9996,.99972,m)+vec3(.035,.045,.065)*pow(max(m,0.),260.));
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
}`,
      }),
    )
    sky.renderOrder = 2
    const at = []
    for (let i = 0; i < 420; i++) {
      const a = rand() * Math.PI * 2,
        y = 0.06 + 0.94 * rand(),
        r = Math.sqrt(1 - y * y)
      at.push(132 * r * Math.cos(a), 132 * y, 132 * r * Math.sin(a))
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(at, 3))
    stars = new T.Points(
      g,
      new T.PointsMaterial({
        color: 0xdfe9ff,
        size: 2.4,
        sizeAttenuation: false,
        transparent: true,
        depthWrite: false,
      }),
    )
    stars.renderOrder = 3
    group.add(ground, sky, stars)
    scene.add(group)
  }
  let floor = true,
    placed = false,
    now = [1, 0, 1]
  return {
    group,
    show(kind, hasFloor = true) {
      if (kind === 'moor' && !sky) {
        build()
        this.light(...now)
      }
      group.visible = kind === 'moor'
      floor = hasFloor
      placed = false
    },
    // Face the landscape the way the player is facing. Without a floor level
    // from the headset, assume someone sitting or standing at average height.
    follow(head) {
      if (placed || !group.visible || !head.position.lengthSq()) return
      placed = true
      const ahead = new T.Vector3(0, 0, -1).applyQuaternion(head.quaternion)
      group.rotation.y = Math.atan2(-ahead.x, -ahead.z)
      group.position.set(head.position.x, floor ? 0 : head.position.y - 1.4, head.position.z)
    },
    light(bright, glow, elevation) {
      now = [bright, glow, elevation]
      shared.light.value
        .setRGB(0.06, 0.085, 0.14)
        .lerp(new T.Color(0.92, 0.96, 0.9), bright)
        .lerp(new T.Color(1, 0.72, 0.5), glow * 0.4)
      shared.horizon.value
        .setRGB(0.012, 0.022, 0.05)
        .lerp(new T.Color(0.36, 0.47, 0.5), bright)
        .lerp(new T.Color(0.72, 0.42, 0.26), glow * 0.62)
      shared.zenith.value
        .setRGB(0.002, 0.004, 0.014)
        .lerp(new T.Color(0.075, 0.17, 0.25), bright)
        .lerp(new T.Color(0.13, 0.13, 0.22), glow * 0.45)
      const dark = Math.max(0, 1 - bright * 2.2)
      shared.dark.value = dark
      if (stars) {
        stars.material.opacity = dark
        stars.visible = dark > 0.02
      }
      // Keep the moon clear of the chapel and drifting slowly through the night.
      shared.moon.value.set(0.55 + 0.25 * elevation, 0.5 - 0.12 * elevation, -0.7).normalize()
    },
  }
}
