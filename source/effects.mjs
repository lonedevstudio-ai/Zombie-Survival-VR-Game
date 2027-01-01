// Smoke, flames, dust, sparks and everything else too small to have a shape.
//
// Each is a little square that always faces the player. The graphics card works
// out where it has got to from where and when it began, so once one has been
// sent it costs the page nothing more, and all of them are drawn at once.
import * as T from './three.mjs'
import { W, H, U } from './layout.mjs'
import { rig } from './light.mjs'
import { ACTS, BEAT, STRUCK, beat } from './crowd.mjs'
import { middle } from './field.mjs'
import { kinds as crops } from './harvest.mjs'
import { hearthstones } from './scenery.mjs'

const PUFF = 0,
  CHIP = 1,
  FLAME = 2,
  FLASH = 3,
  SPARK = 4
// For each kind: colour, how solid, shape, whether it is a light itself, then how
// much it grows, how fast it falls, how soon the air stops it, and how far the
// wind takes it.
const looks = {
  smoke: [0x8d8880, 0.32, PUFF, 0, 3.6, 0, 0.12, 1],
  dust: [0xc4ab7c, 0.42, PUFF, 0, 2.8, 0, 2.8, 0.45],
  earth: [0x5a4028, 1, CHIP, 0, 1, 9, 0.6, 0],
  wood: [0xd0a468, 1, CHIP, 0, 1, 9, 0.5, 0],
  stone: [0xa9a69c, 1, CHIP, 0, 1, 9, 0.4, 0],
  leaf: [0x5f9140, 1, CHIP, 0, 1, 1.6, 1.4, 0.8],
  blood: [0x7a120c, 0.92, PUFF, 0, 1.5, 6, 1.6, 0],
  spark: [0xffc66e, 1, SPARK, 1, 0.5, 7, 0.8, 0.1],
  flash: [0xffe3a6, 1, FLASH, 1, 1.7, 0, 0, 0],
  flame: [0xffffff, 1, FLAME, 1, 1, 0, 0, 0],
  // The same, but only once it gets dark.
  torch: [0xffffff, 1, FLAME, 1, 1, 0, 0, 0],
  ember: [0xff9a3c, 0.9, SPARK, 1, 0.4, -0.2, 0.2, 0.8],
  mist: [0xdfe6e4, 0.16, PUFF, 0, 1.5, 0, 0, 0.35],
  bolt: [0xdce6ff, 1, SPARK, 1, 0.8, 0, 0, 0],
}
const names = Object.keys(looks),
  number = Object.fromEntries(names.map((k, i) => [k, i])),
  list = (name, read) =>
    `const vec4 ${name}[${names.length}]=vec4[${names.length}](${names
      .map((k) => 'vec4(' + read(looks[k]).map((n) => n.toFixed(4)) + ')')
      .join()});`
const vertexShader = `
${rig.common}
${list('inks', (v) => [...new T.Color(v[0]).toArray(), v[1]])}
${list('ways', (v) => v.slice(4))}
${list('forms', (v) => [v[2], v[3], 0, 0])}
attribute vec4 from,way;
attribute vec3 look;
uniform float wind;
varying vec2 at;
varying vec4 ink;
varying vec3 form;
void main(){
  // Below nothing, its life goes round and round.
  float life=abs(way.w),age=way.w<0.?fract(clock/life+look.z):(clock-from.w)/life,size=look.y;
  int kind=int(look.x+.5);
  if(kind==${number.torch})size*=smoothstep(.2,.7,dusk);
  if(kind==${number.mist})size*=smoothstep(.02,.3,dusk);
  if(size<=0.||age<0.||age>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec4 move=ways[kind];
  ink=inks[kind];
  form=vec3(forms[kind].xy,look.z);
  float t=age*life,shape=form.x;
  vec3 p=from.xyz+way.xyz*(move.z>.01?(1.-exp(-move.z*t))/move.z:t);
  p.z-=.5*move.y*t*t;
  p.xy+=vec2(.95,-.36)*move.w*t*(.25+.75*wind);
  // Chips stay where they land.
  if(shape==${CHIP}.)p.z=max(p.z,.07);
  size*=mix(1.,move.x,pow(age,.6));
  if(shape==${PUFF}.)ink.a*=smoothstep(0.,.14,age)*(1.-smoothstep(.4,1.,age));
  else if(shape==${CHIP}.)ink.a*=1.-smoothstep(.8,1.,age);
  else if(shape!=${FLAME}.)ink.a*=1.-age*age;
  vec4 v=modelViewMatrix*vec4(vec3(p.x-${W / 2}.,${H / 2}.-p.y,p.z)*${U},1.);
  float s=length(modelMatrix[0].xyz)*${U}*size;
  at=position.xy*2.;
  vec2 off=at;
  if(shape==${FLAME}.){
    // It burns upwards on the map, whichever way the map is held.
    vec2 up=(modelViewMatrix*vec4(0.,0.,1.,0.)).xy/length(modelMatrix[0].xyz);
    up=normalize(up+vec2(0.,.12));
    off=vec2(up.y,-up.x)*at.x*.6+up*(at.y+.8);
  }else{
    float turn=look.z*6.283+(shape==${CHIP}.?t*11.*(look.z-.5):shape==${PUFF}.?t*.35:0.);
    off=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*off;
  }
  v.xy+=off*s;
  // A little towards the eye, so that the ground does not cut it in half.
  if(projectionMatrix[2][3]<0.)v.xyz*=1.-.7*s/length(v.xyz);
  else v.z+=.7*s;
  if(form.y<.5)ink.rgb*=mix(landCol,skyCol,.75)+sunCol*.75*overcast(p.xy)+lamps(p.xy,p.z);
  gl_Position=projectionMatrix*v;
}`
const fragmentShader = `
${rig.common}
varying vec2 at;
varying vec4 ink;
varying vec3 form;
void main(){
  float r=length(at),a=ink.a;
  vec3 col=ink.rgb;
  if(form.x<.5){
    float n=texture2D(noise,at*.12+form.z).g*.65+texture2D(noise,at*.31+form.z*1.7).b*.35;
    a*=smoothstep(1.,.15,r+(n-.5)*.95);
    col*=.8+.4*n;
  }else if(form.x<1.5){
    a*=step(max(abs(at.x),abs(at.y)),.9);
  }else if(form.x<2.5){
    float y=at.y*.5+.5,
      n=texture2D(noise,vec2(at.x*.09+form.z,y*.17-clock*.42+form.z*3.)).g-.5,
      wide=mix(.95,.04,pow(y,.75))*smoothstep(-.03,.16,y),
      f=smoothstep(1.,.3,abs(at.x+n*1.5*y)/max(wide,.02))*smoothstep(1.,.7,y+n*.7);
    a*=f;
    col=mix(vec3(1.,.2,.02),vec3(1.4,1.,.45),smoothstep(.25,1.,f)*(1.-.75*y));
  }else if(form.x<3.5){
    float rays=.5+.5*cos(atan(at.y,at.x)*5.);
    a*=smoothstep(1.,0.,r*(1.35-.6*rays));
  }else a*=smoothstep(1.,.15,r);
  gl_FragColor=vec4(col,a);
  #include <colorspace_fragment>
  gl_FragColor.rgb*=gl_FragColor.a;
  // Light is added to whatever is behind it. Smoke covers it up.
  gl_FragColor.a*=1.-form.y;
}`

// Rain is thin streaks over the whole map, all in one draw. Each falls again and
// again, somewhere else every time.
const DROPS = 1700,
  HIGH = 24
function rainfall(root) {
  const g = new T.InstancedBufferGeometry(),
    seeds = new Float32Array(DROPS * 4)
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random()
  g.setAttribute('position', new T.Float32BufferAttribute([0, -1, 0, 0, 1, 0, 1, 1, 0, 1, -1, 0], 3))
  g.setIndex([0, 1, 2, 0, 2, 3])
  g.setAttribute('seed', new T.InstancedBufferAttribute(seeds, 4))
  g.instanceCount = DROPS
  const mesh = new T.Mesh(
    g,
    rig.join(
      new T.ShaderMaterial({
        uniforms: { ...rig.uniforms },
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        vertexShader: `
${rig.common}
attribute vec4 seed;
uniform float wind;
varying vec3 at;
vec4 seen(vec3 p){return modelViewMatrix*vec4(vec3(p.x-${W / 2}.,${H / 2}.-p.y,p.z)*${U},1.);}
void main(){
  // The first drops are few, and the last ones too.
  if(seed.w>rain){gl_Position=vec4(2.,2.,2.,1.);return;}
  float t=seed.z*7.+clock*(1.3+.4*seed.w),fall=fract(t);
  vec2 xy=fract(seed.xy+floor(t)*vec2(.618,.414))*vec2(${W}.,${H}.);
  vec3 up=vec3(vec2(-.95,.36)*(.06+.13*wind),1.);
  vec3 p=vec3(xy,.1)+up*${HIGH}.*(1.-fall);
  vec4 a=seen(p),b=seen(p+up*2.6);
  bool deep=projectionMatrix[2][3]<0.;
  // Never thinner than a dot of the picture, or it would flicker.
  float dot_=deep?-a.z*.0008:1.4/(projectionMatrix[0][0]*1000.),
    wide=max(.035*length(modelMatrix[0].xyz)*${U},dot_*.8);
  vec3 side=normalize(cross(b.xyz-a.xyz,deep?a.xyz:vec3(0.,0.,1.)));
  vec4 v=mix(a,b,position.x);
  v.xyz+=side*position.y*wide;
  at=vec3(position.y,position.x,smoothstep(0.,.3,fall));
  gl_Position=projectionMatrix*v;
}`,
        fragmentShader: `
${rig.common}
varying vec3 at;
void main(){
  gl_FragColor=vec4(skyCol*1.6+sunCol*.4+.12,.5*at.z*(.25+.75*at.y)*(1.-at.x*at.x*.5));
  #include <colorspace_fragment>
}`,
      }),
    ),
  )
  mesh.name = 'Rain'
  mesh.frustumCulled = false
  mesh.renderOrder = 41
  mesh.visible = false
  root.add(mesh)
  return mesh
}

// Room for what burns all the time, and for what is over in a moment.
const KEPT = 420,
  LOOSE = 680
const rand = (a, b) => a + (b - a) * Math.random()
export function effects(root) {
  const g = new T.InstancedBufferGeometry(),
    room = KEPT + LOOSE,
    add = (name, size) => {
      const a = new T.InstancedBufferAttribute(new Float32Array(room * size), size).setUsage(
        T.DynamicDrawUsage,
      )
      g.setAttribute(name, a)
      return a
    },
    from = add('from', 4),
    way = add('way', 4),
    look = add('look', 3),
    all = [from, way, look]
  g.setAttribute(
    'position',
    new T.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3),
  )
  g.setIndex([0, 1, 2, 0, 2, 3])
  g.instanceCount = room
  const mesh = new T.Mesh(
    g,
    rig.join(
      new T.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: { ...rig.uniforms },
        transparent: true,
        depthWrite: false,
        blending: T.CustomBlending,
        blendSrc: T.OneFactor,
        blendDst: T.OneMinusSrcAlphaFactor,
      }),
    ),
  )
  mesh.name = 'Effects'
  mesh.frustumCulled = false
  mesh.renderOrder = 40
  root.add(mesh)
  const drops = rainfall(root)

  let next = 0,
    clock = 0,
    sent = [],
    before = 0
  function put(i, kind, x, y, z, u, v, w, life, size, seed = Math.random()) {
    from.setXYZW(i, x, y, z, clock)
    way.setXYZW(i, u, v, w, life)
    look.setXYZ(i, number[kind], size, seed)
  }
  function touch(start, count) {
    for (const a of all) {
      a.addUpdateRange(start * a.itemSize, count * a.itemSize)
      a.needsUpdate = true
    }
  }
  function one(kind, x, y, z, u, v, w, life, size) {
    const i = KEPT + (next++ % LOOSE)
    put(i, kind, x, y, z, u, v, w, life, size)
    sent.push(i)
  }
  // Some of it thrown out one way, or every way if `angle` is left out. Angles
  // are the ones the crowd uses, turning from east towards north.
  function burst(
    kind,
    x,
    y,
    z,
    n,
    { angle, wide = 0.7, out = 1.5, up = 1.5, life = 0.7, size = 0.2, near = 0 } = {},
  ) {
    for (let k = 0; k < n; k++) {
      const a = angle === undefined ? rand(0, 6.283) : angle + rand(-wide, wide),
        c = Math.cos(a),
        s = -Math.sin(a),
        go = out * rand(0.45, 1.2)
      one(
        kind,
        x + c * near * Math.random(),
        y + s * near * Math.random(),
        z,
        c * go,
        s * go,
        up * rand(0.4, 1.25),
        life * rand(0.7, 1.2),
        size * rand(0.7, 1.3),
      )
    }
  }
  const step = (x, y, angle, far) => [x + Math.cos(angle) * far, y - Math.sin(angle) * far]
  // Lightning: a jagged line of light from the cloud down to where it strikes, and
  // a branch or two that lead nowhere.
  function bolt(x, y) {
    const life = rand(0.24, 0.34),
      line = (u, v, from, to, wide, off) => {
        for (let z = from; z > to;) {
          // One straight piece, and then it turns.
          const down = Math.min(rand(2.5, 6), z - to),
            left = down / z,
            p = u + rand(-2.4, 2.4) + (off || (x - u) * left),
            q = v + rand(-2, 2) + (off ? 0 : (y - v) * left),
            [a, b] = z - down > 0.1 || off ? [p, q] : [x, y]
          for (let n = 0; n < down; n += 0.5) {
            const k = n / down
            one('bolt', u + (a - u) * k, v + (b - v) * k, z - n, 0, 0, 0, life, wide)
          }
          ;[u, v, z] = [a, b, z - down]
          if (!off && z > 12 && Math.random() < 0.28) line(u, v, z, z - rand(5, 11), wide * 0.6, rand(-3, 3))
        }
      }
    line(x + rand(-14, 14), y + rand(-9, 9), 52, 0, 1.15)
    burst('spark', x, y, 0.4, 14, { out: 6, up: 5, life: 0.6, size: 0.24 })
    burst('smoke', x, y, 0.6, 5, { out: 0.7, up: 1.2, life: 3, size: 0.9 })
  }
  // Only the page knows how much of the map can be seen, and small things far
  // away are not worth sending.
  let close = true
  return {
    mesh,
    burst,
    // Called before each picture.
    draw(now, visible, scale) {
      clock = now
      mesh.visible = visible
      drops.visible = visible && rig.uniforms.rain.value > 0.01
      close = scale > 0.55
      if (!sent.length) return
      // What was sent since the last picture is always one run, or two.
      sent.sort((a, b) => a - b)
      let start = sent[0],
        end = start
      for (const i of [...sent, Infinity]) {
        if (i <= end + 1) {
          end = Math.max(end, i)
          continue
        }
        touch(start, end - start + 1)
        start = end = i
      }
      sent = []
    },
    // Whatever burns, smokes or steams all the time.
    keep(items) {
      let n = 0
      for (const { kind, x, y, z = 0, up = 0, life = 1, size = 1, many = 1 } of items)
        for (let k = 0; k < many && n < KEPT; k++)
          put(n++, kind, x, y, z, 0, 0, up, -life, size, (k + 0.31 * (n % 7)) / many)
      for (let i = n; i < Math.max(n, before); i++) look.setY(i, 0)
      touch(0, Math.max(1, n, before))
      before = n
    },
    // What has just happened, as the village tells it.
    show(events, crowd, steady = false) {
      for (let i = 0; i < events.length; i += 6) {
        const [kind, x, y, angle, who, far] = events.slice(i, i + 6)
        if (kind === 'fell' || kind === 'lost') {
          crowd.fall(kind === 'fell', x, y, angle, who)
          if (close)
            burst('dust', ...step(x, y, angle, -1.2), 0.2, 4, { out: 1.4, up: 0.3, size: 0.7, life: 1 })
        }
        if (kind === 'thunder' && !steady) bolt(x, y)
        if (!close) continue
        if (kind === 'shot') {
          const [u, v] = step(x, y, angle, 1.55)
          one('flash', u, v, 1.95, 0, 0, 0, 0.09, 1.1)
          burst('spark', u, v, 1.95, 4, { angle, wide: 0.25, out: 11, up: 0.6, life: 0.22, size: 0.13 })
          burst('smoke', u, v, 1.95, 2, { angle, out: 0.8, up: 0.5, life: 1.1, size: 0.35 })
          burst('blood', ...step(x, y, angle, Math.max(1, far - 0.3)), 1.6, 5, {
            angle,
            out: 2.6,
            up: 1.1,
            life: 0.5,
            size: 0.24,
          })
        } else if (kind === 'blow')
          burst('blood', x, y, 1.7, 5, { angle, out: 2, up: 1.2, life: 0.5, size: 0.24 })
        else if (kind === 'bite') burst('blood', x, y, 1.8, 6, { out: 1.2, up: 1.3, life: 0.6, size: 0.26 })
        else if (kind === 'wall') {
          const [u, v] = step(x, y, angle, 0.7)
          burst('wood', u, v, 1.5, 3, { angle: angle + Math.PI, wide: 1, out: 1.8, up: 2, size: 0.13 })
          burst('dust', u, v, 1.1, 2, { out: 0.6, up: 0.4, size: 0.45, life: 0.8 })
        }
      }
    },
    // What feet and tools throw up. Called for each frame from the village.
    stir(d, s, spots, phase) {
      if (!close || !s) return
      const { people, zombies } = d.frame,
        t = d.tick
      // Out of the ground, in a shower of earth.
      for (let i = 0; i < d.count; i++) {
        const k = i * 4,
          mode = zombies[k + 3]
        if (mode >= 6) {
          if (mode < 6.85 && (t + i) % 3 === 0) {
            burst('earth', zombies[k], zombies[k + 1], 0.1, 2, {
              out: 1.3,
              up: 3,
              life: 0.8,
              size: 0.17,
              near: 0.7,
            })
            if (i % 2)
              burst('dust', zombies[k], zombies[k + 1], 0.1, 1, { out: 0.7, up: 0.5, size: 0.8, life: 1.1 })
          }
        } else if (mode === 3 && (t + i * 3) % 7 === 0)
          one('dust', zombies[k], zombies[k + 1], 0.12, 0, 0, 0.25, 0.8, 0.42)
      }
      s.hp.forEach((hp, i) => {
        const k = i * 4,
          mode = people[k + 3]
        if (!hp || !(mode >= 0)) return
        const x = people[k],
          y = people[k + 1],
          turn = people[k + 2],
          act = Math.floor((turn + Math.PI) / (2 * Math.PI))
        if (mode === 1 && (t + i * 3) % 6 === 0) one('dust', x, y, 0.12, 0, 0, 0.3, 0.8, 0.45)
        if (act < ACTS.chop || act > ACTS.pick) return
        // On the very stroke that is seen to land.
        const at = beat(act, i, phase),
          was = at - BEAT[act] * 0.1,
          land = Math.floor(at - STRUCK)
        if (land === Math.floor(was - STRUCK)) return
        const j = s.jobs[i],
          spot = j?.op === 'gather' ? spots[j.spot] : null,
          sound = spot && crops[spot.kind].sound,
          [u, v] = step(x, y, turn, 1.1)
        if (act === ACTS.pick) {
          if (spot && /crop|herb|reeds/.test(spot.kind))
            burst('leaf', u, v, 0.5, 2, { out: 0.7, up: 1.6, life: 1, size: 0.13 })
          return
        }
        if (sound === 'iron') {
          burst('stone', u, v, 0.8, 3, { angle: turn + Math.PI, wide: 1.3, out: 1.8, up: 2.2, size: 0.13 })
          burst('spark', u, v, 0.8, 3, { out: 2.6, up: 2, life: 0.3, size: 0.1 })
        } else
          burst('wood', u, v, 0.8, 3, { angle: turn + Math.PI, wide: 1.2, out: 1.6, up: 2.2, size: 0.14 })
        if (spot?.kind === 'tree')
          burst('leaf', spot.x, spot.y, spot.tall * 0.6, 2, {
            out: 0.9,
            up: 0.3,
            life: 1.9,
            size: 0.16,
            near: spot.r,
          })
      })
    },
    // Something has gone up, come down, or changed into something else.
    settle(x, y, r, n = 14) {
      for (let k = 0; k < n; k++) {
        const a = (k / n) * 6.283
        one(
          'dust',
          x + Math.cos(a) * r,
          y + Math.sin(a) * r,
          0.3,
          Math.cos(a) * 1.3,
          Math.sin(a) * 1.3,
          0.5,
          1.5,
          1.2,
        )
      }
    },
    clear() {
      for (let i = 0; i < room; i++) look.setY(i, 0)
      touch(0, room)
      sent = []
      before = 0
    },
  }
}

// Which windows are lit and what is burning, going by who is where. `lit` is a
// number for each building, `lights` go to light.mjs, and `flames` to the above.
const FIRE = [1, 0.44, 0.14],
  LAMP = [1, 0.58, 0.26],
  WHITE = [0.7, 0.78, 0.85]
const dim = (c, n) => c.map((v) => v * n)
export function hearths(s, { buildings }) {
  const lit = buildings.map(() => 0),
    lights = [],
    flames = []
  const torch = (x, y, z, reach = 8.5, bright = 0.52) => {
    flames.push({ kind: 'torch', x, y, z, size: 0.95 })
    lights.push({ x, y, reach, color: dim(FIRE, bright) })
  }
  // The country has a few fires that never seem to go out.
  for (const { x, y, z, size } of hearthstones) {
    flames.push(
      { kind: 'flame', x, y, z, size, many: 1 },
      { kind: 'flame', x: x + size * 0.45, y: y + 0.2, z, size: size * 0.66 },
      { kind: 'smoke', x, y, z: z + size, up: 1.3, life: 7, size: size * 0.75, many: 7 },
      { kind: 'ember', x, y, z: z + size * 0.5, up: 1.6, life: 2.4, size: 0.12, many: 4 },
    )
    lights.push({ x, y, reach: 13, color: dim(FIRE, 0.85) })
  }
  if (!s) return { lit, lights, flames }
  for (const b of buildings) {
    if (b.absent) continue
    const q = s.sites[b.id],
      inside = s.inside?.[b.id] || 0,
      wide = Math.hypot(b.w, b.h) / 2
    if (inside) {
      // With power every room has a light. Without, they share a few candles.
      lit[b.id] = q.powered ? 0.95 : Math.min(0.9, 0.42 + inside * 0.08)
      lights.push({ x: b.x, y: b.y, reach: wide + 7, color: dim(LAMP, q.powered ? 0.5 : 0.34) })
      if (b.vent) flames.push({ kind: 'smoke', ...b.vent, up: 1.05, life: 6, size: 0.55, many: 5 })
    }
    if (q.owned && q.mods?.Lights && q.powered)
      lights.push({ x: b.x, y: b.y, reach: wide + 15, color: dim(WHITE, 0.6) })
  }
  for (const { line, gates, field } of s.yards || []) {
    if (field) continue
    for (const { x, y, side, wide } of gates) {
      const [a, b] = line[side],
        [u, v] = line[(side + 1) % line.length],
        n = Math.hypot(u - a, v - b) || 1
      for (const e of [-1, 1]) torch(x + (e * (u - a) * wide) / 2 / n, y + (e * (v - b) * wide) / 2 / n, 3.7)
    }
  }
  for (const [key, p] of Object.entries(s.field?.pieces || {})) {
    if (!p.done) continue
    const [x, y] = middle(key)
    if (p.kind === 'gate') {
      const up = key[0] === 'v'
      for (const e of [-1.75, 1.75]) torch(x + (up ? 0 : e), y + (up ? e : 0), 3.5 + p.tier * 0.4)
    } else if (p.kind === 'tower') torch(x, y, 5.9 + p.tier * 0.5, 13, 0.6)
    else if (p.kind === 'tent') lights.push({ x, y, reach: 6, color: dim(LAMP, 0.35) })
  }
  if (s.trader) {
    const gate = s.yards?.find((v) => v.ids.includes(s.trader.id))?.gates[0]
    if (gate) lights.push({ x: gate.x, y: gate.y, reach: 9, color: dim(LAMP, 0.6) })
  }
  return { lit, lights, flames }
}
