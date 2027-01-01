// Everything on the map that changes while you watch: health, loads, work in
// progress, claims under way, and a pulse wherever something has gone wrong.
import * as T from './three.mjs'
import { W, H, U, SURVIVORS } from './layout.mjs'
import { wallHP } from './rules.mjs'
import { fed } from './economy.mjs'
import { drawGlyph, goodIcon } from './glyphs.mjs'
import { middle } from './field.mjs'

const local = (x, y) => [(x - W / 2) * U, (H / 2 - y) * U]
const PULSE = 2600,
  LINGER = 6000
// Bars and badges grow with the map until it fills the table, and hardly at all
// after that, or up close they would cover whoever they belong to.
const sized = `float size=length(modelMatrix[0].xyz);size=min(size,.9+.28*size);`
const MAX = SURVIVORS,
  // Flags, tags over trees, and rings on the ground, at the very most.
  MARKED = 420,
  RINGS = SURVIVORS + 12,
  // Up to this many people all have their bars showing.
  CROWD = 24,
  // So does everybody once the map is brought up close. The more there are, the
  // closer that has to be, and with a whole town it never is.
  nearby = (n) => 1.2 + n / 60
// Little bars that always face the player, whichever way the map is turned.
// The ones over people read the same two poses as the bodies on the graphics
// card, so they move as smoothly as the crowd and cost nothing per frame.
// `lift` is how far above its spot a bar floats, so that several can stack.
function bars(name, count, people, lift = '.0042') {
  const g = new T.InstancedBufferGeometry(),
    fill = new T.InstancedBufferAttribute(new Float32Array(count * 3), 3),
    spot = people ? null : new T.InstancedBufferAttribute(new Float32Array(count * 3), 3),
    need = people ? new T.InstancedBufferAttribute(new Float32Array(count * 2).fill(1), 2) : null,
    // Food and water hang under a survivor's health.
    foot = people ? -1.75 : -0.5
  g.setAttribute(
    'position',
    new T.Float32BufferAttribute([-0.5, foot, 0, 0.9, foot, 0, 0.9, 0.5, 0, -0.5, 0.5, 0], 3),
  )
  if (people) g.setAttribute('need', need.setUsage(T.DynamicDrawUsage))
  g.setIndex([0, 1, 2, 0, 2, 3])
  g.setAttribute('fill', fill.setUsage(T.DynamicDrawUsage))
  if (people) for (const name of ['poseA', 'poseB']) g.setAttribute(name, people.geometry.getAttribute(name))
  else g.setAttribute('spot', spot.setUsage(T.DynamicDrawUsage))
  g.instanceCount = 0
  const mesh = new T.Mesh(
    g,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: people ? { mixB: people.uniforms.mixB } : {},
      vertexShader: `
${
  people
    ? `attribute vec4 poseA,poseB;
attribute vec2 need;
varying vec2 fed;
uniform float mixB;
vec3 place(){
  vec2 xy=mix(poseA.xy,poseB.xy,mixB);
  if(poseA.w<0.||poseB.w<0.)xy=(mixB<.5?poseA:poseB).xy;
  return vec3(xy,4.8);
}`
    : 'attribute vec3 spot;vec3 place(){return spot;}'
}
attribute vec3 fill;
varying vec2 at;
varying vec3 state;
void main(){
  state=fill;${people ? 'fed=need;' : ''}
  at=vec2(position.x+.5,position.y+.5);
  vec3 p=place();
  vec4 v=modelViewMatrix*vec4(vec3(p.x-${W / 2}.0,${H / 2}.0-p.y,p.z)*${U},1.);
  ${sized}
  v.xy+=(position.xy*vec2(${people ? '.0142,.0036' : '.021,.0034'})+vec2(0.,${people ? '.0092' : lift}))*size;
  // Slide towards the eye without moving on screen, so roofs and trees never
  // hide a bar but a hand held over the map does.
  if(projectionMatrix[2][3]<0.)v.xyz*=1.-.032*size/length(v.xyz);
  else v.z+=.032*size;
  ${people ? 'if((mixB<.5?poseA:poseB).w<0.)v.w=0.;' : ''}
  gl_Position=fill.x<=0.||v.w==0.?vec4(2.,2.,2.,1.):projectionMatrix*v;
}`,
      fragmentShader: `
varying vec2 at;
varying vec3 state;
${people ? 'varying vec2 fed;' : ''}
void main(){
  vec3 col;
  ${
    people
      ? `if(at.y<0.){
    // Orange for food, blue for water.
    if(at.x>1.)discard;
    bool top=at.y>-.62;
    float y=top?(at.y+.6)/.52:(at.y+1.22)/.52;
    bool in_=at.x>.03&&at.x<.97&&y>.1&&y<.9;
    col=!in_?vec3(.05,.08,.1):(at.x-.03)/.94<(top?fed.x:fed.y)?(top?vec3(1.,.67,.25):vec3(.31,.69,1.)):vec3(.13,.16,.18);
  }else `
      : ''
  }if(at.x<=1.){
    vec3 full=state.y<.5?vec3(.28,1.,.75):state.y<1.5?vec3(1.,.68,.23):state.y<2.5?vec3(1.,.31,.26):state.y<3.5?vec3(.48,.74,1.):vec3(.62,.92,1.);
    bool inside=at.x>.03&&at.x<.97&&at.y>.17&&at.y<.83;
    col=inside?((at.x-.03)/.94<state.x?full:vec3(.13,.16,.18)):vec3(.05,.08,.1);
  }else{
    if(state.z<.5||at.x<1.08)discard;
    col=state.z>1.5?vec3(1.,.7,.17):vec3(.72,.86,.86);
  }
  gl_FragColor=vec4(pow(col,vec3(2.2)),1.);
  #include <colorspace_fragment>
}`,
    }),
  )
  mesh.name = name
  mesh.frustumCulled = false
  mesh.renderOrder = people ? 88 : 86
  return { mesh, fill, spot, need }
}
// How many people are inside each building, as a number over its roof.
const MOST = SURVIVORS,
  ACROSS = 15,
  DOWN = Math.ceil(MOST / ACROSS)
function counters(count) {
  const canvas = document.createElement('canvas'),
    atlas = new T.CanvasTexture(canvas)
  atlas.colorSpace = T.SRGBColorSpace
  canvas.width = ACROSS * 64
  canvas.height = DOWN * 64
  const c = canvas.getContext('2d')
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.font = 'bold 34px sans-serif'
  for (let n = 1; n <= MOST; n++) {
    const x = ((n - 1) % ACROSS) * 64 + 32,
      y = Math.floor((n - 1) / ACROSS) * 64 + 32
    c.fillStyle = '#10201f'
    c.beginPath()
    c.arc(x, y, 30, 0, Math.PI * 2)
    c.fill()
    c.fillStyle = '#40ffde'
    c.font = n < 100 ? 'bold 34px sans-serif' : 'bold 27px sans-serif'
    c.fillText(String(n), x, y + 2)
  }
  const g = new T.InstancedBufferGeometry(),
    spot = new T.InstancedBufferAttribute(new Float32Array(count * 3), 3),
    n = new T.InstancedBufferAttribute(new Float32Array(count), 1)
  g.setAttribute(
    'position',
    new T.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3),
  )
  g.setIndex([0, 1, 2, 0, 2, 3])
  g.setAttribute('spot', spot.setUsage(T.DynamicDrawUsage))
  g.setAttribute('n', n.setUsage(T.DynamicDrawUsage))
  g.instanceCount = 0
  const mesh = new T.Mesh(
    g,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { atlas: { value: atlas } },
      vertexShader: `
attribute vec3 spot;
attribute float n;
varying vec2 at;
void main(){
  float k=n-1.;
  at=(vec2(mod(k,${ACROSS}.),${DOWN - 1}.-floor(k/${ACROSS}.))+position.xy+.5)/vec2(${ACROSS}.,${DOWN}.);
  vec4 v=modelViewMatrix*vec4(vec3(spot.x-${W / 2}.0,${H / 2}.0-spot.y,spot.z)*${U},1.);
  ${sized}
  // Above the bars for work and walls.
  v.xy+=(position.xy*.0125+vec2(0.,.0172))*size;
  if(projectionMatrix[2][3]<0.)v.xyz*=1.-.032*size/length(v.xyz);
  else v.z+=.032*size;
  gl_Position=projectionMatrix*v;
}`,
      fragmentShader: `
uniform sampler2D atlas;
varying vec2 at;
void main(){
  gl_FragColor=texture2D(atlas,at);
  if(gl_FragColor.a<.5)discard;
  #include <colorspace_fragment>
}`,
    }),
  )
  mesh.name = 'Inside'
  mesh.frustumCulled = false
  mesh.renderOrder = 87
  return { mesh, spot, n }
}
// What somebody needs, as a small round badge over their head.
export const badges = [
  ['medical', '#ff5a48'],
  ['water', '#4fb0ff'],
  ['food', '#ffab3f'],
  ['clock', '#b9d6d2'],
]
// 0 for nobody, or 1 to 4 for the badges above. The most serious comes first.
export function badge(s, i, tick) {
  if (!s.hp[i]) return 0
  const c = s.crew[i],
    j = s.jobs[i]
  if (s.care[i]?.infected) return 1
  if (fed(c.drink, tick) < 0.35) return 2
  if (fed(c.meal, tick) < 0.35) return 3
  return !s.care[i] && (!j || j.op === 'standby') ? 4 : 0
}
function signs(people) {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 64
  const c = canvas.getContext('2d'),
    atlas = new T.CanvasTexture(canvas)
  atlas.colorSpace = T.SRGBColorSpace
  badges.forEach(([icon, color], i) => {
    c.fillStyle = color
    c.beginPath()
    c.arc(i * 64 + 32, 32, 30, 0, Math.PI * 2)
    c.fill()
    drawGlyph(c, icon, i * 64 + 32, 32, 0.95, '#0b1a1d', 5)
  })
  const g = new T.InstancedBufferGeometry(),
    kind = new T.InstancedBufferAttribute(new Float32Array(SURVIVORS), 1)
  g.setAttribute(
    'position',
    new T.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3),
  )
  g.setIndex([0, 1, 2, 0, 2, 3])
  g.setAttribute('kind', kind.setUsage(T.DynamicDrawUsage))
  for (const name of ['poseA', 'poseB']) g.setAttribute(name, people.geometry.getAttribute(name))
  g.instanceCount = 0
  const mesh = new T.Mesh(
    g,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { atlas: { value: atlas }, mixB: people.uniforms.mixB },
      vertexShader: `
attribute vec4 poseA,poseB;
attribute float kind;
uniform float mixB;
varying vec2 at;
void main(){
  vec4 now=mixB<.5?poseA:poseB;
  vec2 xy=poseA.w<0.||poseB.w<0.?now.xy:mix(poseA.xy,poseB.xy,mixB);
  at=vec2((kind-1.+position.x+.5)/4.,position.y+.5);
  vec4 v=modelViewMatrix*vec4(vec3(xy.x-${W / 2}.0,${H / 2}.0-xy.y,4.8)*${U},1.);
  ${sized}
  v.xy+=(position.xy*.0096+vec2(0.,.0172))*size;
  if(projectionMatrix[2][3]<0.)v.xyz*=1.-.032*size/length(v.xyz);
  else v.z+=.032*size;
  gl_Position=kind<.5||now.w<0.?vec4(2.,2.,2.,1.):projectionMatrix*v;
}`,
      fragmentShader: `
uniform sampler2D atlas;
varying vec2 at;
void main(){
  gl_FragColor=texture2D(atlas,at);
  if(gl_FragColor.a<.5)discard;
  #include <colorspace_fragment>
}`,
    }),
  )
  mesh.name = 'Needs'
  mesh.frustumCulled = false
  mesh.renderOrder = 89
  return { mesh, kind }
}
// ------------------------------------------------------- what has just come in
// A small picture of something and how many of it, floating up from where it came
// in. The pictures and figures are painted once and the graphics card moves them,
// so all of them together are one draw, and nothing at all when none is rising.
const LIFE = 2.4,
  // The most at once, how soon one may follow another from the same place, in
  // seconds, how many can wait for that, and how close counts as the same place.
  MOVING = 6,
  AFTER = 0.45,
  QUEUE = 10,
  SAME = 5
const tints = {
  wood: '#eebf7c',
  stone: '#d9d8cf',
  metal: '#bcd3e4',
  food: '#ffb44f',
  water: '#62bbff',
  medical: '#ff9a8a',
  ammo: '#ffe08a',
  weapon: '#e6eef0',
  shield: '#b9d2ff',
  power: '#ffe35c',
  craft: '#e9cda0',
  research: '#cbc2ff',
  bed: '#ecdcc0',
  bell: '#ffe08a',
  stores: '#eee0bf',
  people: '#40ffde',
}
const pictures = Object.keys(tints),
  // After the pictures come ten figures, a plus and a minus, eight to a row.
  FIGURES = pictures.length,
  WIDE = 8,
  ROWS = Math.ceil((FIGURES + 12) / WIDE),
  // A figure takes up this much of the width of a picture.
  SLIM = 0.56
const pictureOf = (good) => (good === 'People' ? 'people' : goodIcon(good))
function risers() {
  const canvas = document.createElement('canvas'),
    size = 64
  canvas.width = WIDE * size
  canvas.height = ROWS * size
  const c = canvas.getContext('2d'),
    atlas = new T.CanvasTexture(canvas)
  atlas.colorSpace = T.SRGBColorSpace
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.font = 'bold 54px sans-serif'
  c.lineJoin = 'round'
  c.lineWidth = 12
  // Everything has a dark edge, so that it can be read over snow or tarmac.
  ;[...pictures, ...'0123456789+−'].forEach((k, i) => {
    const x = (i % WIDE) * size + size / 2,
      y = Math.floor(i / WIDE) * size + size / 2
    if (tints[k]) {
      drawGlyph(c, k, x, y, 1, '#0b1a1d', 12)
      drawGlyph(c, k, x, y, 1, tints[k], 5)
      return
    }
    c.strokeStyle = '#0b1a1d'
    c.strokeText(k, x, y + 3)
    c.fillStyle = '#ffffff'
    c.fillText(k, x, y + 3)
  })
  const g = new T.InstancedBufferGeometry(),
    spot = new T.InstancedBufferAttribute(new Float32Array(MOVING * 4).fill(-99), 4),
    what = new T.InstancedBufferAttribute(new Float32Array(MOVING * 3), 3)
  g.setAttribute(
    'position',
    new T.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3),
  )
  g.setIndex([0, 1, 2, 0, 2, 3])
  g.setAttribute('spot', spot.setUsage(T.DynamicDrawUsage))
  g.setAttribute('what', what.setUsage(T.DynamicDrawUsage))
  g.instanceCount = MOVING
  const clock = { value: 0 }
  const mesh = new T.Mesh(
    g,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { atlas: { value: atlas }, clock },
      vertexShader: `
attribute vec4 spot;
attribute vec3 what;
uniform float clock;
varying vec2 at;
varying vec4 tells;
varying float gone;
void main(){
  // Where it is, when it set off, which picture, how many, and whether it is lost.
  float age=(clock-spot.w)/${LIFE},figures=what.y<9.5?1.:what.y<99.5?2.:3.,wide=1.+(1.+figures)*${SLIM};
  if(age<0.||age>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
  at=vec2((position.x+.5)*wide,position.y+.5);
  tells=vec4(what.xy,figures,smoothstep(0.,.06,age)*(1.-smoothstep(.6,1.,age)));
  gone=what.z;
  vec4 v=modelViewMatrix*vec4(vec3(spot.x-${W / 2}.0,${H / 2}.0-spot.y,spot.z)*${U},1.);
  ${sized}
  float up=1.-(1.-age)*(1.-age);
  v.xy+=(vec2(position.x*wide,position.y)*.0118*(.7+.3*smoothstep(0.,.08,age))+vec2(0.,.02+.026*up))*size;
  if(projectionMatrix[2][3]<0.)v.xyz*=1.-.034*size/length(v.xyz);
  else v.z+=.034*size;
  gl_Position=projectionMatrix*v;
}`,
      fragmentShader: `
uniform sampler2D atlas;
varying vec2 at;
varying vec4 tells;
varying float gone;
void main(){
  float cell=floor(tells.x+.5),x=at.x,k=floor((at.x-1.)/${SLIM});
  if(at.x>=1.){
    x=${(1 - SLIM) / 2}+at.x-1.-k*${SLIM};
    cell=k<.5?${FIGURES + 10}.+floor(gone+.5):${FIGURES}.+mod(floor((floor(tells.y+.5)+.01)/pow(10.,floor(tells.z+.5)-k)),10.);
  }
  vec2 many=vec2(${WIDE}.,${ROWS}.);
  vec4 col=textureGrad(atlas,(vec2(mod(cell,${WIDE}.),${ROWS - 1}.-floor(cell/${WIDE}.))+vec2(x,at.y))/many,dFdx(at)/many,dFdy(at)/many);
  if(gone>.5&&at.x>=1.)col.rgb*=vec3(1.,.4,.32);
  col.a*=tells.w;
  if(col.a<.02)discard;
  gl_FragColor=col;
  #include <colorspace_fragment>
}`,
    }),
  )
  mesh.name = 'Coming in'
  mesh.frustumCulled = false
  mesh.renderOrder = 92
  mesh.visible = false
  return { mesh, spot, what, clock }
}
export function movingMarks({ root, buildings, spots }) {
  const rise = risers()
  root.add(rise.mesh)
  // What is waiting to set off, and what is on its way up. Times are in seconds.
  let queue = [],
    aloft = []
  const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < SAME,
    seconds = (clock) => (clock / 1000) % 3600,
    // Far off, or with a crowd about, numbers everywhere would only be in the way.
    quiet = () => {
      const n = news?.[0].hp.filter(Boolean).length || 0
      return root.scale.x < (n > CROWD ? nearby(n) : 0.5)
    }
  function launch(p, slot, now) {
    Object.assign(p, { slot, start: now })
    aloft.push(p)
    rise.spot.setXYZW(slot, p.x, p.y, p.z, now)
    tell(p)
    rise.spot.needsUpdate = true
  }
  function tell(p) {
    rise.what.setXYZ(p.slot, pictures.indexOf(p.icon), Math.min(999, Math.abs(p.n)), p.n < 0 ? 1 : 0)
    rise.what.needsUpdate = true
  }
  function float(clock, shown) {
    const now = seconds(clock)
    aloft = aloft.filter((p) => now >= p.start && now - p.start < LIFE)
    for (const p of [...queue]) {
      if (aloft.length >= MOVING) break
      // One after another, so that they make a column and not a heap.
      if (aloft.some((o) => near(o, p) && now - o.start < AFTER)) continue
      queue.splice(queue.indexOf(p), 1)
      const taken = aloft.map((o) => o.slot)
      launch(
        p,
        [0, 1, 2, 3, 4, 5].find((k) => !taken.includes(k)),
        now,
      )
    }
    rise.clock.value = now
    rise.mesh.visible = shown && aloft.length > 0
  }
  const heads = counters(buildings.length)
  root.add(heads.mesh)
  const walls = bars('Walls', buildings.length, null, '.0084')
  root.add(walls.mesh)
  function barricades(s) {
    let k = 0
    s.sites.forEach((q, i) => {
      if (!q.wall) return
      const b = buildings[i],
        left = q.integrity / wallHP(q)
      walls.spot.setXYZ(k, b.x, b.y, b.height + 4)
      // Green while sound, amber then red as it gives way. A sliver when it is down.
      walls.fill.setXYZ(k++, Math.max(0.02, Math.min(1, left)), left > 0.6 ? 0 : left > 0.3 ? 1 : 2, 0)
    })
    walls.mesh.geometry.instanceCount = k
    walls.spot.needsUpdate = walls.fill.needsUpdate = true
  }
  let indoors = []
  function count(s) {
    indoors = s.inside || []
    let k = 0
    indoors.forEach((n, i) => {
      if (!n) return
      const b = buildings[i]
      heads.spot.setXYZ(k, b.x, b.y, b.height + 4)
      heads.n.setX(k++, Math.min(MOST, n))
    })
    heads.mesh.geometry.instanceCount = k
    heads.spot.needsUpdate = heads.n.needsUpdate = true
  }
  const matrix = new T.Matrix4(),
    tint = new T.Color()
  // A small flag on any building that is being searched or taken over.
  const flags = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), new T.MeshBasicMaterial(), MARKED),
    work = bars('Work', MAX)
  const rings = new T.InstancedMesh(
      new T.RingGeometry(0.74, 1, 40),
      new T.MeshBasicMaterial({
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        blending: T.AdditiveBlending,
        toneMapped: false,
      }),
      RINGS,
    ),
    // A shaft of light down onto whoever has been picked out.
    beams = new T.InstancedMesh(
      new T.CylinderGeometry(0.5, 0.5, 1, 6, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5),
      new T.MeshBasicMaterial({
        color: 0x4dffd9,
        transparent: true,
        opacity: 0.38,
        depthWrite: false,
        side: T.DoubleSide,
        blending: T.AdditiveBlending,
        toneMapped: false,
      }),
      SURVIVORS,
    )
  for (const [m, order, name] of [
    [flags, 0, 'Flags'],
    [rings, 90, 'Pulses'],
    [beams, 91, 'Picked out'],
  ]) {
    m.name = name
    m.frustumCulled = false
    m.renderOrder = order
    m.count = 0
    root.add(m)
  }
  root.add(work.mesh)
  let lives,
    over,
    people,
    picked = [],
    until = Infinity,
    before,
    pulses = [],
    now = 0,
    steady = false
  function detach() {
    if (!lives) return
    root.remove(lives.mesh)
    lives.mesh.geometry.dispose()
    lives.mesh.material.dispose()
    lives = null
    root.remove(over.mesh)
    over.mesh.geometry.dispose()
    over.mesh.material.uniforms.atlas.value.dispose()
    over.mesh.material.dispose()
    over = null
  }
  let hunger = [],
    wants = [],
    shows = [],
    news = null,
    close = false
  function health(s, tick) {
    news = [s, tick]
    hunger = s.crew.map((c) => [fed(c.meal, tick), fed(c.drink, tick)])
    wants = s.hp.map((_, i) => badge(s, i, tick))
    // Two hundred sets of bars would hide the streets. With a crowd, only those
    // in some kind of trouble have them until the map is brought up close.
    const crowd = !close && s.hp.filter(Boolean).length > CROWD,
      chosen = new Set(performance.now() < until ? picked : [])
    shows = s.hp.map(
      (hp, i) =>
        !crowd ||
        chosen.has(i) ||
        hp <= 70 ||
        !!s.care[i] ||
        Math.min(...hunger[i]) < 0.35 ||
        !!s.jobs[i]?.cargo,
    )
    if (crowd) wants = wants.map((n, i) => (n === 4 && !chosen.has(i) ? 0 : n))
    if (!lives) return
    wants.forEach((n, i) => over.kind.setX(i, n))
    over.kind.needsUpdate = true
    over.mesh.geometry.instanceCount = s.hp.length
    hunger.forEach(([food, water], i) => lives.need.setXY(i, food, water))
    lives.need.needsUpdate = true
    s.hp.forEach((hp, i) => {
      const j = s.jobs[i],
        tone = s.care[i]?.arrived ? 3 : hp > 70 ? 0 : hp > 35 ? 1 : 2
      lives.fill.setXYZ(
        i,
        shows[i] ? hp / 100 : 0,
        tone,
        j?.op === 'trade' ? (j.cargo ? 2 : j.vehicle ? 1 : 0) : 0,
      )
    })
    lives.mesh.geometry.instanceCount = s.hp.length
    lives.fill.needsUpdate = true
  }
  // What a builder in the open field is working on.
  const piece = ({ keys: [key] }) => {
    if (!key) return null
    const [x, y] = middle(key)
    return { x, y, tall: 6 }
  }
  function jobs(s) {
    let n = 0
    flags.count = 0
    function block(x, y, z, w, h, d, color) {
      if (flags.count >= MARKED) return
      const i = flags.count++
      const [u, v] = local(x, y)
      flags.setMatrixAt(i, matrix.makeScale(w * U, h * U, d * U).setPosition(u, v, z * U))
      flags.setColorAt(i, tint.setHex(color))
    }
    const flagged = new Set()
    for (const j of s.jobs) {
      if (!j || j.op === 'trade') continue
      const out = j.op === 'gather' || j.op === 'raise',
        b = j.op === 'gather' ? spots[j.spot] : j.op === 'raise' ? piece(j) : buildings[j.id]
      if (!b) continue
      if (!out && !s.sites[j.id].owned && !flagged.has(j.id)) {
        flagged.add(j.id)
        block(b.x, b.y, b.height + 1.5, 0.32, 0.32, 5, 0x463d31)
        block(b.x + 1.1, b.y, b.height + 3.2, 2, 0.45, 1.5, 0xffb933)
      }
      if (!j.total || !(j.arrived || j.evacuated) || n >= MAX) continue
      work.spot.setXYZ(n, b.x, b.y, out ? b.tall : b.height + 4)
      work.fill.setXYZ(
        n++,
        Math.min(1, Math.max(0.02, j.done / j.total)),
        j.evacuated || j.stalled ? 2 : 4,
        0,
      )
    }
    // A bright tag over each tree or rock that has been asked for.
    for (const k of s.wanted || []) {
      const p = spots[k]
      block(p.x, p.y, p.tall + 1.7, 1, 1, 1, 0xffc83d)
    }
    // A laden cart stands at the gate while there are traders.
    const gate = s.trader && s.yards?.find((v) => v.ids.includes(s.trader.id))?.gates[0]
    if (gate) {
      const { x, y } = gate
      block(x, y, 0.9, 3, 1.7, 0.5, 0x7a5230)
      block(x, y, 1.9, 2.6, 1.5, 1.4, 0xf4d35e)
      block(x, y, 2.9, 2, 1.2, 0.8, 0xd1495b)
      block(x + 1.9, y, 0, 0.25, 0.25, 9, 0x463d31)
      block(x + 0.7, y, 3.8, 2.2, 0.3, 1.3, 0xd1495b)
    }
    work.mesh.geometry.instanceCount = n
    work.spot.needsUpdate = work.fill.needsUpdate = true
    flags.instanceMatrix.needsUpdate = true
    if (flags.instanceColor) flags.instanceColor.needsUpdate = true
  }
  function pulse(at, color) {
    pulses.push({ ...at, color, start: now })
    if (pulses.length > 12) pulses.shift()
  }
  const place = (p) => {
    if (p.who === undefined) return [p.x, p.y]
    const k = p.who * 4
    // Someone indoors still has a place: the building they are in.
    return people && k + 3 < people.length ? [people[k], people[k + 1]] : null
  }
  // One list drives both the 3D rings and the flat map.
  function visible(clock) {
    const out = []
    for (const p of pulses) {
      const age = (clock - p.start) / PULSE,
        at = place(p)
      if (age >= 1 || !at) continue
      const beat = steady ? 0.5 : (age * 2) % 1
      out.push({
        x: at[0],
        y: at[1],
        r: 1.5 + 6.5 * beat,
        light: (1 - beat) * (1 - age * 0.5),
        color: p.color,
      })
    }
    if (clock < until)
      for (const who of picked) {
        const at = place({ who })
        if (at && before?.hp[who])
          out.push({
            x: at[0],
            y: at[1],
            r: 3 + (steady ? 0 : 0.35 * Math.sin(clock * 0.005)),
            light: 0.95,
            color: 0x4dffd9,
            who,
          })
      }
    return out
  }
  return {
    // So many of something came in here, or went if there are fewer than none. The
    // same thing at the same place is added to what is already on its way.
    gain(x, y, good, n) {
      if (quiet()) return
      const p = { x, y, icon: pictureOf(good), good, n },
        now = seconds(performance.now()),
        same = (o) => o.good === good && near(o, p) && o.n > 0 === n > 0,
        old = queue.find(same) || aloft.find((o) => same(o) && now - o.start < 0.8)
      if (old) {
        old.n += n
        if (old.slot !== undefined) tell(old)
        return
      }
      const b = buildings.find((b) => !b.absent && Math.hypot(b.x - x, b.y - y) < 1)
      p.z = b ? b.height + 3 : 3
      queue.push(p)
      if (queue.length > QUEUE) queue.shift()
    },
    // The same for the flat map: where each one is by now, and how solid.
    rising(clock) {
      const now = seconds(clock)
      return aloft.map(({ x, y, icon, n, start }) => {
        const age = Math.max(0, Math.min(1, (now - start) / LIFE))
        return {
          x,
          y: y - 4 - 6 * (1 - (1 - age) ** 2),
          icon,
          tint: tints[icon],
          text: (n < 0 ? '−' : '+') + Math.min(999, Math.abs(n)),
          color: n < 0 ? '#ff9a86' : '#ffffff',
          light: Math.min(1, age / 0.06, (1 - age) / 0.4),
        }
      })
    },
    // Rings that stay as they are, for anybody who wants less movement.
    steady: (on) => (steady = on),
    // A ring spreading out from somewhere, for a scream or a bell.
    pulse: (x, y, color) => pulse({ x, y }, color),
    attach(crowd) {
      detach()
      lives = bars('Health', SURVIVORS, crowd.people)
      root.add(lives.mesh)
      over = signs(crowd.people)
      root.add(over.mesh)
      before = null
      pulses = []
    },
    hide() {
      detach()
      flags.count = rings.count = work.mesh.geometry.instanceCount = 0
      heads.mesh.geometry.instanceCount = walls.mesh.geometry.instanceCount = 0
      indoors = []
      picked = []
      queue = []
      aloft = []
      rise.mesh.visible = false
      beams.count = 0
      people = before = news = null
      pulses = []
    },
    move: (positions) => (people = positions),
    update(s, tick) {
      now = performance.now()
      const seen = { hp: s.hp, walls: s.sites.map((q) => (q.wall ? q.integrity : -1)) }
      if (before && before.hp !== seen.hp) {
        seen.hp.forEach((hp, i) => {
          if (hp < before.hp[i])
            pulse(
              hp ? { who: i } : { x: place({ who: i })?.[0] ?? 0, y: place({ who: i })?.[1] ?? 0 },
              0xff4a38,
            )
        })
        seen.walls.forEach((n, i) => {
          if (!n && before.walls[i] > 0) pulse({ x: buildings[i].x, y: buildings[i].y }, 0xff8a2a)
        })
      }
      before = seen
      health(s, tick)
      jobs(s)
      count(s)
      barricades(s)
    },
    // Light these people up. They stay lit a few seconds after a menu closes, so
    // that they can still be found.
    follow(list) {
      if (list.length) {
        if (until === Infinity && list.join() === picked.join()) return
        picked = list
        until = Infinity
      } else if (until === Infinity) until = performance.now() + LINGER
      else return
      if (news) health(...news)
    },
    shows: (i) => shows[i] !== false,
    picked: () => (performance.now() < until ? picked : []),
    rings: visible,
    inside: () => indoors,
    needs: (i) => hunger[i],
    // Whoever is closest to a place on the map, within reach of the dot.
    near(x, y) {
      let best = 2.2 * 2.2,
        who = -1
      if (people)
        for (let i = 0; i < wants.length; i++) {
          const k = i * 4
          if (!(people[k + 3] >= 0)) continue
          const r = (people[k] - x) ** 2 + (people[k + 1] - y) ** 2
          if (r < best) {
            best = r
            who = i
          }
        }
      return who
    },
    place: (who) => place({ who }),
    badge: (i) => badges[wants[i] - 1],
    draw(clock, shown) {
      if (lives) lives.mesh.visible = over.mesh.visible = shown
      if (root.scale.x > nearby(news?.[0].hp.length || 0) !== close) {
        close = !close
        if (news) health(...news)
      }
      flags.visible = work.mesh.visible = heads.mesh.visible = walls.mesh.visible = shown
      if (queue.length || aloft.length || rise.mesh.visible) float(clock, shown)
      const list = shown ? visible(clock) : []
      rings.count = Math.min(RINGS, list.length)
      beams.count = 0
      if (!list.length) return
      list.slice(0, RINGS).forEach((p, i) => {
        const [x, y] = local(p.x, p.y)
        if (p.who !== undefined)
          beams.setMatrixAt(beams.count++, matrix.makeScale(1.5 * U, 1.5 * U, 26 * U).setPosition(x, y, 0))
        rings.setMatrixAt(i, matrix.makeScale(p.r * U, p.r * U, 1).setPosition(x, y, 0.006))
        rings.setColorAt(i, tint.setHex(p.color).multiplyScalar(p.light))
      })
      rings.instanceMatrix.needsUpdate = true
      beams.instanceMatrix.needsUpdate = true
      rings.instanceColor.needsUpdate = true
    },
  }
}
