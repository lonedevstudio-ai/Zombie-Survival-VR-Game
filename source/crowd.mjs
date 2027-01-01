// Everybody on the map: survivors, zombies, the dead, and what people drive.
//
// Each kind is one small jointed figure, drawn once for everybody. The village
// sends where they all are ten times a second, and the graphics card moves the
// arms and legs in between, so four hundred cost the page no more than four.
import * as T from './three.mjs'
import { SURVIVORS, ZOMBIES, TICK, U, W, H, bridges } from './layout.mjs'
import { rig } from './light.mjs'
import { professions } from './catalog.mjs'
import { goodIcon } from './glyphs.mjs'

// The joints everything hangs from, and the extras that only some people wear.
const BASE = 0,
  BODY = 1,
  THIGH = 2,
  SHIN = 3,
  ARM = 4,
  HAND = 5,
  HEAD = 6,
  HELD = 7,
  TOOL = 8,
  PACK = 9,
  CRATE = 10,
  CAP = 11,
  BRIM = 12,
  SKIRT = 13,
  LONG = 14,
  CROSS = 15
// What colours a face: its own colour, or one that depends on who it is.
const OWN = 0,
  COAT = 1,
  TROUSERS = 2,
  SKIN = 3,
  HAIR = 4,
  HAT = 5,
  LOAD = 6,
  WEAPON = 7,
  EYES = 8,
  RING = 9
// What somebody is busy with, sent along with the way they face.
export const ACTS = { chop: 1, hammer: 2, pick: 3, aim: 4, pound: 1, grab: 2 }
// Strokes a second for each of those. The chips fly on the same beat.
export const BEAT = [0, 1.1, 1.7, 0.7]
export const beat = (act, who, phase) => phase * BEAT[act] + who * 0.37
export const STRUCK = 0.66

const hip = 1.12,
  knee = 0.6,
  shoulder = 1.86,
  elbow = 1.4,
  neck = 1.98
class Figure {
  pos = []
  nor = []
  rgb = []
  limb = []
  index = []
  face(points, normal, color, paint, joint, side) {
    const from = this.limb.length / 2
    for (const p of points) {
      this.pos.push(...p)
      this.nor.push(...normal.map((n) => Math.round(n * 127)), paint)
      this.rgb.push((color >> 16) & 255, (color >> 8) & 255, color & 255, 255)
      this.limb.push(joint, side)
    }
    for (let i = 2; i < points.length; i++) this.index.push(from, from + i - 1, from + i)
  }
  // Half as wide each way as `w` and `d`, from `z` up. `skip` leaves out faces
  // that nobody ever sees: 'top', 'foot'.
  box(
    x,
    y,
    z,
    w,
    d,
    h,
    { color = 0xffffff, paint = OWN, joint = BODY, side = 0, skip = 'foot', top = 1 } = {},
  ) {
    const ring = (at, k) => [
        [x - w * k, y - d * k, at],
        [x + w * k, y - d * k, at],
        [x + w * k, y + d * k, at],
        [x - w * k, y + d * k, at],
      ],
      a = ring(z, 1),
      b = ring(z + h, top)
    if (!skip.includes('top')) this.face(b, [0, 0, 1], color, paint, joint, side)
    if (!skip.includes('foot')) this.face([...a].reverse(), [0, 0, -1], color, paint, joint, side)
    ;[
      [0, -1, 0],
      [1, 0, 0],
      [0, 1, 0],
      [-1, 0, 0],
    ].forEach((n, i) => {
      const j = (i + 1) % 4
      this.face([a[i], a[j], b[j], b[i]], n, color, paint, joint, side)
    })
  }
  disc(z, r, sides, color, paint, turn = 0) {
    const p = Array.from({ length: sides }, (_, i) => {
      const a = turn + (i * 2 * Math.PI) / sides
      return [r * Math.cos(a), r * Math.sin(a), z]
    })
    this.face(p, [0, 0, 1], color, paint, BASE, 0)
  }
  finish() {
    const g = new T.InstancedBufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('nor', new T.BufferAttribute(new Int8Array(this.nor), 4, true))
    g.setAttribute('tint', new T.BufferAttribute(new Uint8Array(this.rgb), 4, true))
    g.setAttribute('limb', new T.Float32BufferAttribute(this.limb, 2))
    g.setIndex(this.index)
    return g
  }
}
// Both kinds stand on a base, like pieces on a board: a diamond for survivors
// and a round one for zombies, so they can be told apart without the colours.
function person(friendly) {
  const f = new Figure()
  if (friendly) {
    f.disc(0.03, 1.86, 4, 0x1f2a28, OWN)
    f.disc(0.075, 1.6, 4, 0x0fffdc, RING)
    f.disc(0.1, 0.98, 4, 0x0a8f7f, RING)
  } else {
    f.disc(0.03, 1.03, 8, 0x2c1a18, OWN)
    f.disc(0.075, 0.9, 8, 0xfa422c, RING)
    f.disc(0.1, 0.56, 8, 0x8f2015, RING)
  }
  for (const side of [-1, 1]) {
    const leg = { side, skip: 'top foot' }
    f.box(0, side * 0.19, knee - 0.02, 0.15, 0.14, hip - knee + 0.06, {
      ...leg,
      joint: THIGH,
      paint: TROUSERS,
    })
    f.box(-0.01, side * 0.19, 0.14, 0.115, 0.115, knee - 0.12, { ...leg, joint: SHIN, paint: TROUSERS })
    f.box(0.07, side * 0.19, 0, 0.21, 0.125, 0.17, { side, joint: SHIN, color: 0x231d1a })
    f.box(0, side * 0.47, elbow - 0.04, 0.115, 0.11, shoulder - elbow + 0.12, {
      side,
      joint: ARM,
      paint: COAT,
    })
    f.box(0, side * 0.47, 1.08, 0.095, 0.09, elbow - 1.06, {
      ...leg,
      joint: HAND,
      paint: friendly ? COAT : SKIN,
    })
    f.box(0, side * 0.47, 0.93, 0.085, 0.08, 0.17, { side, joint: HAND, paint: SKIN, skip: 'top' })
  }
  f.box(0, 0, hip - 0.06, 0.23, 0.35, neck - hip + 0.06, { paint: COAT, top: 1.04 })
  f.box(0.02, 0, neck, 0.21, 0.2, 0.44, { joint: HEAD, paint: SKIN })
  for (const y of [-0.09, 0.09])
    f.face(
      [
        [0.236, y - 0.045, 2.2],
        [0.236, y + 0.045, 2.2],
        [0.236, y + 0.045, 2.29],
        [0.236, y - 0.045, 2.29],
      ],
      [1, 0, 0],
      friendly ? 0x1c1614 : 0xff5a2a,
      friendly ? OWN : EYES,
      HEAD,
      0,
    )
  f.box(-0.04, 0, 2.3, 0.21, 0.225, 0.2, { joint: HEAD, paint: HAIR })
  if (!friendly) return f.finish()
  f.box(-0.19, 0, 1.92, 0.07, 0.2, 0.42, { joint: LONG, paint: HAIR })
  // What they wear on their heads goes by what they do.
  f.box(0, 0, 2.36, 0.26, 0.26, 0.23, { joint: CAP, paint: HAT, top: 0.8 })
  f.box(0.05, 0, 2.36, 0.46, 0.42, 0.06, { joint: BRIM, paint: HAT })
  f.box(0, 0, 0.72, 0.25, 0.37, 0.44, { joint: SKIRT, paint: COAT, skip: 'top foot' })
  // The cross on a doctor's back and chest.
  for (const x of [-0.245, 0.245])
    for (const [y, z] of [
      [0.05, 0.17],
      [0.17, 0.05],
    ])
      f.face(
        [
          [x, -y, 1.6 - z],
          [x, y, 1.6 - z],
          [x, y, 1.6 + z],
          [x, -y, 1.6 + z],
        ],
        [Math.sign(x), 0, 0],
        0xd83a30,
        OWN,
        CROSS,
        0,
      )
  f.box(-0.4, 0, 1.26, 0.17, 0.29, 0.62, { joint: PACK, color: 0x8a6a3e })
  f.box(-0.41, 0, 1.88, 0.13, 0.36, 0.17, { joint: PACK, color: 0xb9a27a })
  f.box(0.62, 0, 1.2, 0.33, 0.42, 0.56, { joint: CRATE, paint: LOAD, skip: '' })
  f.box(0.62, 0, 1.76, 0.12, 0.43, 0.03, { joint: CRATE, color: 0x3b2c1d })
  // Down the line of the forearm, so that it swings with it.
  f.box(0.05, -0.47, 0.2, 0.05, 0.05, 0.92, { joint: TOOL, side: -1, color: 0x8a6238, skip: '' })
  f.box(0.13, -0.47, 0.2, 0.22, 0.07, 0.2, { joint: TOOL, side: -1, color: 0x8f9aa0, skip: '' })
  f.box(0.02, -0.47, 0, 0.065, 0.06, 1.1, { joint: HELD, side: -1, paint: WEAPON, skip: '' })
  f.box(0.12, -0.47, 0.72, 0.06, 0.05, 0.34, { joint: HELD, side: -1, paint: WEAPON, skip: '' })
  return f.finish()
}

const linear = (hex) =>
  'vec3(' +
  new T.Color(hex)
    .toArray()
    .map((n) => n.toFixed(4))
    .join() +
  ')'
const table = (name, list) =>
  `const vec3 ${name}[${list.length}]=vec3[${list.length}](${list.map(linear).join()});`
// Coat, trousers and hat for each line of work, then whether it is a cap, how
// wide the brim is, whether the coat is a long one, and if there is a pack.
const outfits = {
  Builder: [0xf08a24, 0x3b4a5a, 0xffd23e, 1, 0.72, 0, 0],
  'Supply runner': [0x2e7d8c, 0x4a4238, 0xd0503a, 1, 0, 0, 1],
  Doctor: [0xf4f3ec, 0x5a7c8f, 0xf4f3ec, 0, 0, 2, 0],
  Engineer: [0x3f6fb0, 0x2b3e57, 0xf4f4ee, 1, 0.72, 0, 0],
  Farmer: [0x6a963f, 0x6b4c30, 0xe8c66a, 1, 1.25, 0, 0],
  Researcher: [0xcfc8f0, 0x56507a, 0xcfc8f0, 0, 0, 1, 0],
  Blacksmith: [0x6b4530, 0x2c2a2a, 0x3a2f2c, 1, 0, 1, 0],
  Guard: [0x45543f, 0x2c332c, 0x39443a, 1, 0.6, 0, 0],
  Nurse: [0xbfe3ee, 0x8fb6c4, 0xffffff, 1, 0, 2, 0],
  Carpenter: [0xc0833f, 0x4b5a6a, 0x8a5a2e, 1, 0, 0, 0],
  Mechanic: [0x55616c, 0x39424a, 0x1f5f9a, 1, 0.72, 0, 0],
}
const wear = professions.map((k) => outfits[k] || outfits.Builder)
// The colour of what they are carrying, by the picture used for it in the menus.
const loads = ['wood', 'stone', 'metal', 'food', 'water', 'medical', 'ammo', 'power', 'stores'],
  shades = [0xb98146, 0x9a9b94, 0x6f7f8a, 0x7ec34a, 0x4c9fd8, 0xf1efe6, 0x5a6b3c, 0xd5482f, 0xd9a95f]
const loadOf = (good) =>
  1 + Math.max(0, loads.includes(goodIcon(good)) ? loads.indexOf(goodIcon(good)) : loads.length - 1)

const TAU = 2 * Math.PI
// Where somebody is between one frame from the village and the next.
const between = `
attribute vec4 poseA,poseB;
uniform float mixB;
uniform bool open;
vec2 xy;
float mode,rising,facing_;
bool soon;
void between_(){
  // Below -1 is somebody indoors, seen only with the roof off.
  float wa=poseA.w,wb=poseB.w;
  if(open){if(wa<-1.5)wa=-2.-wa;if(wb<-1.5)wb=-2.-wb;}
  soon=mixB<.5;
  xy=mix(poseA.xy,poseB.xy,mixB);
  float da=poseB.z-poseA.z;
  facing_=poseA.z+mixB*atan(sin(da),cos(da));
  mode=mixB<.5?wa:wb;
  // Never slide across the map when a place in the list is used again.
  if(wa<0.||wb<0.||((wa>=6.)!=(wb>=6.))){xy=soon?poseA.xy:poseB.xy;facing_=soon?poseA.z:poseB.z;}
  else if(wa>=6.)mode=mix(wa,wb,mixB);
  rising=clamp(mode-6.,0.,1.);
}
// Bridges are raised, and so is the boardwalk in the marsh, so lift the feet of
// whoever is on one.
float deck(vec2 xy){
  float river=131.+3.9*sin(xy.y*.088)+2.6*sin(xy.y*.169+.4),
    walk=(1.-smoothstep(1.7,2.4,abs(xy.y-${bridges[2]}.)))*
      mix(.24*smoothstep(104.,105.5,xy.x),.57,smoothstep(123.,124.,xy.x))*(1.-smoothstep(150.,151.,xy.x));
  return max(walk,.57*(1.-smoothstep(7.,8.,abs(xy.x-river)))*
    (1.-smoothstep(2.,3.,min(abs(xy.y-${bridges[0]}.),abs(xy.y-${bridges[1]}.)))));
}
vec3 board(vec2 at,vec3 p){return vec3(at.x-${W / 2}.+p.x,${H / 2}.-at.y+p.y,p.z)*${U};}
`
const vertexShader = `
${between}
attribute vec4 nor,tint;
attribute vec2 limb,gait;
attribute vec3 gear;
attribute float held,who,died;
uniform float phase;
uniform bool friendly;
uniform mat4 shadowMat;
uniform vec3 sunDir;
varying vec3 colour,lands;
varying vec4 tone;
varying vec2 place;
${table(
  'coats',
  wear.map((v) => v[0]),
)}
${table(
  'legs',
  wear.map((v) => v[1]),
)}
${table(
  'hats',
  wear.map((v) => v[2]),
)}
const vec4 kits[${wear.length}]=vec4[${wear.length}](${wear.map((v) => 'vec4(' + v.slice(3).map((n) => n.toFixed(2)) + ')').join()});
${table('goods', shades)}
${table('skins', [0xf7d9b5, 0xe8b88c, 0xc68a5c, 0x8f5a38, 0x5d3a26])}
${table('hairs', [0x2a1d16, 0x5a3a22, 0xb98a4a, 0x1c1a1c, 0x8a3f22, 0x9a958c])}
${table('dead', [0xc9cf98, 0xa9b98a, 0xb7b49a, 0x93a58f])}
// How big each kind of zombie is, across and up, and how far forward it leans.
const vec3 builds[4]=vec3[4](vec3(1.,1.,0.),vec3(.86,.95,.16),vec3(1.62,1.34,.1),vec3(.9,1.06,-.12));
${table('glares', [0xff5a2a, 0xffe14a, 0xff2a1a, 0xe9fbff])}
${table('rags', [0x9b3628, 0x6d5a3c, 0x4f5f6a, 0x7a6f5c, 0x5a4a5e, 0x47573f, 0x8a5f34, 0x6b2f33])}
float pick(float k){return fract(sin((who+1.7)*k)*43758.5453);}
// Turn about a joint, in the plane somebody is facing. Forwards is above zero for
// anything that hangs down.
vec3 swing(vec3 v,vec3 at,float a){
  float c=cos(a),s=sin(a);
  v-=at;
  return vec3(v.x*c-v.z*s,v.y,v.x*s+v.z*c)+at;
}
float same(float a,float b){return 1.-step(.5,abs(a-b));}
void main(){
  between_();
  int joint=int(limb.x+.5),paint=int(nor.w*127.+.5),role=int(gear.x+.5);
  float side=limb.y,fallen=died>0.?phase-died:-1.;
  // The same person in both frames, doing one thing and then another.
  float act=floor(((soon?poseA.z:poseB.z)+3.14159265)/${TAU});
  bool busy=act>.5&&act<3.5,laden=gear.y>.5&&!busy&&gear.z<.5,driving=gear.z>1.5;
  vec4 kit=friendly?kits[role]:vec4(0.);
  bool gone=mode<-.4||(fallen>=0.&&joint==${BASE})||(friendly&&(
    (joint==${HELD}&&(held<.5||laden||busy))||(joint==${TOOL}&&!(act>.5&&act<2.5))||
    (joint==${PACK}&&kit.w<.5)||(joint==${CRATE}&&!laden)||(joint==${CAP}&&kit.x<.5)||
    (joint==${BRIM}&&kit.y<.1)||(joint==${SKIRT}&&kit.z<.5)||(joint==${CROSS}&&kit.z<1.5)||
    (joint==${LONG}&&pick(3.1)<.55)||(driving&&joint!=${BASE})));
  if(gone){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec3 p=position,n=nor.xyz;
  if(joint==${BRIM})p.xy*=kit.y;
  // Bases are for finding people from afar. Close up they need not be so big.
  if(joint==${BASE}&&!friendly)p.xy*=mix(1.,builds[role].x,.6);
  if(joint==${BASE})p.xy*=1.-.36*smoothstep(1.1,3.2,length(modelMatrix[0].xyz));

  // How far they went since the last frame sets how they move, so feet never slide.
  float went=mode>=6.||fallen>=0.?0.:distance(poseA.xy,poseB.xy),going=smoothstep(.008,.05,went),
    fast=friendly?smoothstep(.2,.42,went):smoothstep(.14,.26,went),
    f=mix(gait.x,gait.y,mixB)*(friendly?2.8:3.9)+who*2.4,
    hunt=mix(same(poseA.w,3.),same(poseB.w,3.),mixB),
    blow=mix(same(poseA.w,5.),same(poseB.w,5.),mixB),
    leg=going*mix(.44,.8,fast)*sin(f)*side,
    bend=going*mix(.5,1.25,fast)*max(0.,cos(f)*side),
    lean,armed,crook,nod=0.,roll=0.,dip=0.,lunge=0.;
  if(friendly){
    float idle=1.-going;
    lean=.05+.05*going+.2*fast;
    armed=.06-side*going*mix(.42,.85,fast)*sin(f)+.03*idle*sin(phase*1.7+who);
    crook=.18+.25*going+.75*fast;
    nod=idle*.4*sin(phase*.55+who*2.);
    if(laden){armed=.95;crook=.62;lean-=.06;}
    if(act>.5&&act<1.5){
      // Up over the shoulder with both hands, then down hard.
      float c=fract(phase*${BEAT[1]}+who*.37),up=smoothstep(0.,.5,c)*(1.-smoothstep(.56,.68,c));
      armed=mix(.75,2.75,up);crook=mix(.1,.5,up);lean=mix(.5,-.14,up);dip=.1*(1.-up);nod=0.;
    }else if(act>1.5&&act<2.5){
      float c=fract(phase*${BEAT[2]}+who*.37),up=smoothstep(0.,.5,c)*(1.-smoothstep(.56,.68,c));
      armed=side<0.?mix(.7,1.95,up):.95;crook=side<0.?mix(.15,.8,up):.5;lean=.34;dip=.2;nod=0.;
    }else if(act>2.5&&act<3.5){
      float c=phase*${BEAT[3]}+who*.37;
      armed=1.05+.4*sin(6.2831853*c+side*1.57);crook=.3;lean=.75;dip=.52;nod=0.;
    }else if(act>3.5){
      // Taking aim. The shot throws both arms up a little.
      armed=1.42+.22*blow;crook=.08;lean=-.02;nod=0.;
    }else if(blow>.01){
      float c=fract(phase*2.5+who*.37);
      armed=side<0.?mix(armed,mix(2.9,.35,smoothstep(.2,.55,c)),blow):.7;
      lean+=.3*blow;lunge=.25*blow;
    }else if(!laden&&going<.9){
      // With nothing to do they shift their weight, and now and then clasp their
      // hands, talk with them, stretch or squat down, each in their own time.
      float turn_=phase/8.+pick(11.3)*8.,t=fract(turn_),k=fract(sin(floor(turn_)*78.233+who*12.99)*43758.5453),
        e=idle*smoothstep(0.,.1,t)*(1.-smoothstep(.9,1.,t));
      roll=.04*idle*sin(phase*.7+who*3.);
      if(k<.2){armed=mix(armed,.6,e);crook=mix(crook,1.5,e);}
      else if(k<.44){
        armed=mix(armed,side<0.?.95+.28*sin(phase*2.9+who):.14,e);
        crook=mix(crook,side<0.?1.+.3*sin(phase*4.1+who):.35,e);
        nod+=.14*e*sin(phase*4.7+who);
      }else if(k<.52){armed=mix(armed,2.8,e);crook=mix(crook,.5,e);lean=mix(lean,-.15,e);}
      else if(k<.62){dip=.42*e;lean=mix(lean,.4,e);armed=mix(armed,.85,e);crook=mix(crook,.6,e);}
    }
  }else{
    float sway=sin(phase*1.3+who*2.1),odd=pick(5.3)-.5;
    // One leg drags.
    if(side>0.){leg*=mix(.55,1.,fast);bend*=.5;}
    lean=.2+.1*pick(2.2)+.16*hunt+builds[role].z;
    roll=.09*going*sin(f)+.05*sway;
    armed=mix(.38+.5*pick(7.7+side)+.12*sin(f)*side*going+.05*sway,1.42+.16*sin(phase*5.+side*1.3+who),hunt);
    crook=.25;
    nod=.35*odd+.12*sway;
    if(role==3&&hunt>.5){
      // Head back and both hands to its face, screaming.
      armed=2.1+.1*sin(phase*17.+side);crook=1.9;lean=-.1+.05*sin(phase*23.);
    }
    if(act>.5&&act<1.5){
      // Beating on a wall with one fist and then the other.
      armed=1.9+.8*sin(phase*8.+side*1.57+who);crook=.45;lean=.16;
    }else if(act>1.5){armed=1.45;crook=.5;lean=.46+.12*sin(phase*13.+who);nod=.2*sin(phase*11.+who);}
    // Knocked back on its heels.
    lean=mix(lean,-.5,blow);armed=mix(armed,1.9+.5*side,blow);
    if(mode>=6.)armed=mix(2.8,armed,smoothstep(.5,1.,rising))+.25*sin(16.*rising+side);
  }
  float over=0.;
  if(fallen>=0.){
    // Down like a felled tree, a little bounce, and still.
    over=smoothstep(0.,.45,fallen)+.07*sin(clamp((fallen-.45)*9.,0.,3.14159));
    float back=pick(8.8)<.7||friendly?1.:-1.;
    leg=.25*side*over;bend=.5*pick(4.+side)*over;armed=mix(armed,(1.2+1.4*pick(6.+side))*back,over);
    lean=.1;over*=1.52*back;roll=0.;
  }
  if(dip>0.){
    // Bent knees. Both halves of a leg are about as long as each other.
    float a=acos(clamp(1.-dip/1.08,-1.,1.));
    leg+=a;bend+=2.*a;
  }
  vec3 hips=vec3(0.,0.,${hip}),none=vec3(0.);
  bool above=joint!=${BASE}&&joint!=${THIGH}&&joint!=${SHIN};
  if(joint==${SHIN}){p=swing(p,vec3(0.,0.,${knee}),-bend);n=swing(n,none,-bend);}
  if(joint==${THIGH}||joint==${SHIN}){p=swing(p,hips,leg);n=swing(n,none,leg);}
  if(joint==${HAND}||joint==${HELD}||joint==${TOOL}){p=swing(p,vec3(0.,0.,${elbow}),crook);n=swing(n,none,crook);}
  if(joint==${ARM}||joint==${HAND}||joint==${HELD}||joint==${TOOL}){
    p=swing(p,vec3(0.,0.,${shoulder}),armed);n=swing(n,none,armed);
  }
  if(joint==${HEAD}||joint==${CAP}||joint==${BRIM}||joint==${LONG}){
    // Looking about. The dead let theirs hang to one side.
    float c=cos(nod),s=sin(nod);
    if(friendly){p.xy=mat2(c,s,-s,c)*p.xy;n.xy=mat2(c,s,-s,c)*n.xy;}
    else{p.yz=mat2(c,s,-s,c)*(p.yz-vec2(0.,${neck}))+vec2(0.,${neck});n.yz=mat2(c,s,-s,c)*n.yz;}
  }
  if(above){
    p=swing(p,hips,-lean);n=swing(n,none,-lean);
    p.y-=(p.z-${hip})*roll;
  }
  if(joint!=${BASE}){
    p.x+=lunge;
    p.z+=.085-dip+going*mix(.03,.1,fast)*abs(cos(f));
    p*=vec3(vec2(mix(.94,1.08,pick(9.1))),mix(friendly?.96:.9,friendly?1.05:1.1,pick(1.3)));
    if(!friendly)p*=builds[role].xxy;
    if(over!=0.){
      p=swing(p,vec3(0.,0.,.1),over);n=swing(n,none,over);
      p.z+=.2-1.3*smoothstep(7.,9.5,fallen);
    }
  }
  vec3 earth=vec3(.16,.06,.018);
  if(mode>=6.&&mode<7.5){
    // Out of the ground, reaching up first.
    float pull=smoothstep(.12,.86,rising);
    if(joint==${BASE})p.xy*=1.+.62*sin(3.14159*rising);
    else{p.z-=(friendly?2.7:2.7*builds[role].y+.3*float(role==2))*(1.-pull);p.x+=.3*(1.-pull)*max(p.z,0.);}
  }
  float c=cos(facing_),s=sin(facing_);
  p.xy=mat2(c,s,-s,c)*p.xy;
  n.xy=mat2(c,s,-s,c)*n.xy;
  p.z+=deck(xy)+.02;
  vec3 at=board(xy,p);

  vec3 col=pow(tint.rgb,vec3(2.2));
  float own=0.;
  if(paint==${COAT})col=friendly?coats[role]:rags[int(pick(1.9)*7.99)];
  else if(paint==${TROUSERS})col=friendly?legs[role]:rags[int(pick(6.1)*7.99)]*.55;
  else if(paint==${SKIN})col=friendly?skins[int(pick(2.7)*4.99)]:dead[int(pick(4.3)*3.99)];
  else if(paint==${HAIR})col=friendly?hairs[int(pick(5.9)*5.99)]:hairs[int(pick(5.9)*3.99)]*.7;
  else if(paint==${HAT})col=hats[role];
  else if(paint==${LOAD})col=goods[int(max(gear.y-1.,0.)+.5)];
  else if(paint==${WEAPON})col=held>1.5?vec3(.035,.042,.05):vec3(.45,.27,.12);
  else if(paint==${EYES}){own=fallen>=0.?0.:1.;col=glares[role]*1.4;}
  else if(paint==${RING})own=.55;
  if(!friendly){
    // Runners are pale, brutes are dark and swollen, and screamers bone white.
    if(paint==${SKIN})col=role==1?col*1.15:role==2?col*vec3(.75,.55,.5):role==3?vec3(.78,.8,.76):col;
    if(paint==${COAT}&&role==2)col=mix(col,vec3(.055,.045,.04),.6);
    if(paint==${COAT}&&role==3)col=mix(col,vec3(.62,.6,.55),.75);
  }
  // Old blood down the front of some of them.
  if(!friendly&&paint==${COAT}&&nor.x>.5&&pick(7.1)>.45)col=mix(col,vec3(.16,.012,.008),.75);
  if(mode>=6.&&mode<7.5&&joint==${BASE})col=mix(earth,col,smoothstep(.45,1.,rising));
  colour=col;
  n=normalize(n);
  place=xy;
  tone=vec4(dot(n,sunDir),n.z,p.z,own);
  lands=(shadowMat*vec4(at+n*.12*${U},1.)).xyz;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(at,1.);
}`
const fragmentShader = `
varying vec3 colour,lands;
varying vec4 tone;
varying vec2 place;
void main(){
  vec3 light=mix(landCol,skyCol,tone.y*.5+.5)+sunCol*max(tone.x,0.)*sunny(lands)*overcast(place)+lamps(place,tone.z);
  // Never so dark that they cannot be found.
  vec3 col=colour*mix(max(light,vec3(.12,.14,.18)),vec3(1.),tone.w);
  gl_FragColor=vec4(misty(col,place,tone.z+3.),1.);
  #include <colorspace_fragment>
}`
// The shade each of them throws: a soft patch, stretched away from the sun.
const shadeVertex = `
${rig.common}
${between}
attribute vec3 gear;
uniform mat4 shadowMat;
uniform float tall;
varying vec2 at;
varying float lit;
void main(){
  between_();
  if(mode<-.4||(mode>=6.&&mode<7.5)){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec2 away=-sunDir.xy/max(sunDir.z,.25);
  // A van or a lorry throws a bigger one.
  float big=1.+1.1*step(1.5,gear.z),far=length(away)*tall;
  vec2 dir=normalize(away+vec2(1e-5,0.)),across=vec2(-dir.y,dir.x);
  at=position.xy*2.;
  vec2 p=dir*mix(-.75*big*big,far+.75*big*big,position.x+.5)+across*position.y*1.7*big*big;
  // There is little left of it in the shadow of a house.
  lit=mix(.3,1.,sunny((shadowMat*vec4(board(xy,vec3(0.,0.,1.2)),1.)).xyz));
  gl_Position=projectionMatrix*modelViewMatrix*vec4(board(xy,vec3(p,deck(xy)+.028)),1.);
}`
const shadeFragment = `
uniform float amount;
varying vec2 at;
varying float lit;
void main(){
  vec2 q=vec2(max(abs(at.x)-.35,0.)/.65,at.y);
  gl_FragColor=vec4(.03,.025,.05,lit*amount*smoothstep(1.,.25,length(q)));
}`

const numbers = (n) => Float32Array.from({ length: n }, (_, i) => i)
class Batch {
  constructor(root, friendly, room, name) {
    const g = (this.geometry = person(friendly))
    this.capacity = room
    const add = (key, size, array) => {
      const attr = new T.InstancedBufferAttribute(array || new Float32Array(room * size), size)
      attr.setUsage(T.DynamicDrawUsage)
      g.setAttribute(key, attr)
      return attr
    }
    this.who = add('who', 1, numbers(room))
    this.held = add('held', 1)
    // How far each has walked by either frame, and what they wear, carry and drive.
    this.gait = add('gait', 2)
    this.gear = add('gear', 3)
    this.died = add('died', 1)
    this.buffers = ['poseA', 'poseB'].map((key) => add(key, 4))
    this.uniforms = {
      ...rig.uniforms,
      mixB: { value: 0 },
      phase: { value: 0 },
      friendly: { value: friendly },
      open: { value: false },
    }
    const mesh = (this.mesh = new T.Mesh(
      g,
      rig.join(
        new T.ShaderMaterial({
          vertexShader,
          fragmentShader: rig.common + fragmentShader,
          uniforms: this.uniforms,
          side: T.DoubleSide,
        }),
      ),
    ))
    mesh.name = name
    mesh.frustumCulled = false
    mesh.visible = false
    mesh.renderOrder = friendly ? 21 : 20
    root.add(mesh)
  }
  // A patch of shade under each, that reads the same two frames.
  ground(root, tall) {
    const g = new T.InstancedBufferGeometry(),
      { geometry, uniforms } = this
    g.setAttribute(
      'position',
      new T.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3),
    )
    g.setIndex([0, 1, 2, 0, 2, 3])
    for (const key of ['poseA', 'poseB', 'gear']) g.setAttribute(key, geometry.getAttribute(key))
    this.shade = new T.Mesh(
      g,
      rig.join(
        new T.ShaderMaterial({
          vertexShader: shadeVertex,
          fragmentShader: shadeFragment,
          uniforms: {
            ...rig.uniforms,
            mixB: uniforms.mixB,
            open: uniforms.open,
            tall: { value: tall },
            amount: { value: 0.4 },
          },
          transparent: true,
          depthWrite: false,
        }),
      ),
    )
    this.shade.name = this.mesh.name + ' shade'
    this.shade.frustumCulled = false
    this.shade.visible = false
    this.shade.renderOrder = -1
    root.add(this.shade)
  }
  attach(slot, array, count) {
    const attr = this.buffers[slot]
    if (array.length !== this.capacity * 4 || count > this.capacity) throw Error('Invalid crowd buffer')
    this.stride(slot, array, count)
    // Replace the CPU view, not the attribute or VBO. Three issues one bufferSubData
    // on version change. No array.set, object transforms or per-frame CPU loop.
    attr.array = array
    attr.needsUpdate = true
    this.geometry.instanceCount = count
    this.mesh.visible = true
    if (!this.shade) return
    this.shade.geometry.instanceCount = count
    this.shade.visible = true
  }
  // Add on how far everybody has walked since the frame before.
  stride(slot, array, count) {
    const old = this.buffers[1 - slot].array,
      walked = this.gait.array
    if (!old.length) return
    for (let i = 0; i < count; i++) {
      const k = i * 4,
        far = Math.hypot(array[k] - old[k], array[k + 1] - old[k + 1]),
        from = walked[i * 2 + 1 - slot],
        // Long before the numbers lose their accuracy they start again.
        back = from > 400 ? 400 : 0
      walked[i * 2 + 1 - slot] = from - back
      walked[i * 2 + slot] = from - back + (far < 3 ? far : 0)
    }
    this.gait.needsUpdate = true
  }
  dispose() {
    for (const m of [this.mesh, this.shade]) {
      if (!m) continue
      m.removeFromParent()
      m.geometry.dispose()
      rig.leave(m.material)
      m.material.dispose()
    }
  }
}

// ------------------------------------------------------------ carts and lorries
// A handcart pulled behind, a van and a truck. Whoever is on a trade run with one
// is drawn with it, or in it.
function wheels(f, kind, list, r, col = 0x1f2224) {
  for (const [x, y] of list) {
    f.box(x, y, 0.06, r, 0.13, r * 2, { joint: kind, color: col })
    f.box(x, y, 0.06 + r * 0.55, r * 0.45, 0.15, r * 0.9, { joint: kind, color: 0x9aa3a6 })
  }
}
function traffic() {
  const f = new Figure(),
    cart = { joint: 1, skip: '' }
  f.box(-1.75, 0, 0.62, 0.95, 0.62, 0.12, { ...cart, color: 0x8a6238 })
  for (const y of [-0.62, 0.62]) f.box(-1.75, y, 0.74, 0.95, 0.05, 0.42, { ...cart, color: 0xa77a48 })
  for (const x of [-2.68, -0.82]) f.box(x, 0, 0.74, 0.05, 0.62, 0.42, { ...cart, color: 0xa77a48 })
  for (const y of [-0.4, 0.4]) f.box(-0.45, y, 0.8, 0.5, 0.04, 0.08, { ...cart, color: 0x6e4c2b })
  f.box(-1.8, 0, 0.74, 0.7, 0.48, 0.62, { ...cart, paint: LOAD })
  wheels(
    f,
    1,
    [
      [-1.9, -0.78],
      [-1.9, 0.78],
    ],
    0.45,
    0x4b3726,
  )
  const van = { joint: 2 },
    white = 0xe9e7dc
  f.box(-0.45, 0, 0.45, 1.75, 0.92, 1.75, { ...van, color: white })
  f.box(1.6, 0, 0.45, 0.62, 0.9, 0.95, { ...van, color: white })
  f.box(1.36, 0, 1.4, 0.4, 0.84, 0.66, { ...van, color: 0x33505c, top: 0.86 })
  f.box(-0.45, 0, 1, 1.77, 0.94, 0.26, { ...van, color: 0x2bb3a0, skip: 'top foot' })
  for (const y of [-0.6, 0.6]) {
    f.box(2.23, y, 0.75, 0.03, 0.17, 0.2, { ...van, color: 0xfff1b8, paint: RING })
    f.box(-2.21, y, 0.75, 0.03, 0.14, 0.24, { ...van, color: 0xe03a2a, paint: RING })
  }
  wheels(
    f,
    2,
    [-1.4, 1.3].flatMap((x) => [-0.88, 0.88].map((y) => [x, y])),
    0.4,
  )
  const lorry = { joint: 3 }
  f.box(1.85, 0, 0.55, 0.75, 1.05, 1.75, { ...lorry, color: 0xc4553a })
  f.box(2.05, 0, 1.5, 0.58, 0.96, 0.62, { ...lorry, color: 0x33505c })
  f.box(-0.9, 0, 0.75, 2.0, 1.12, 0.2, { ...lorry, color: 0x3b3f42 })
  for (const y of [-1.08, 1.08]) f.box(-0.9, y, 0.95, 2.0, 0.05, 0.7, { ...lorry, color: 0x7a5a3c, skip: '' })
  f.box(-0.9, 0, 0.95, 1.85, 0.98, 1.15, { ...lorry, paint: LOAD })
  f.box(-2.88, 0, 0.95, 0.05, 1.1, 0.7, { ...lorry, color: 0x7a5a3c, skip: '' })
  for (const y of [-0.75, 0.75]) {
    f.box(2.61, y, 0.85, 0.03, 0.2, 0.24, { ...lorry, color: 0xfff1b8, paint: RING })
    f.box(-2.94, y, 0.75, 0.03, 0.16, 0.2, { ...lorry, color: 0xe03a2a, paint: RING })
  }
  wheels(
    f,
    3,
    [-2.1, -1.1, 1.85].flatMap((x) => [-1.02, 1.02].map((y) => [x, y])),
    0.46,
  )
  return f.finish()
}
const trafficVertex = `
${between}
attribute vec4 nor,tint;
attribute vec2 limb,gait;
attribute vec3 gear;
uniform mat4 shadowMat;
uniform vec3 sunDir;
uniform float dusk;
varying vec3 colour,lands;
varying vec4 tone;
varying vec2 place;
${table('goods', shades)}
void main(){
  between_();
  int paint=int(nor.w*127.+.5);
  if(mode<-.4||abs(limb.x-gear.z)>.5||(paint==${LOAD}&&gear.y<.5)){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec3 p=position,n=normalize(nor.xyz);
  // Shaken about by the road.
  float f=mix(gait.x,gait.y,mixB);
  p.z+=.03*sin(f*5.)+.02*sin(f*8.3+p.x);
  float c=cos(facing_),s=sin(facing_);
  p.xy=mat2(c,s,-s,c)*p.xy;
  n.xy=mat2(c,s,-s,c)*n.xy;
  p.z+=deck(xy)+.02;
  vec3 at=board(xy,p);
  colour=paint==${LOAD}?goods[int(max(gear.y-1.,0.)+.5)]:pow(tint.rgb,vec3(2.2));
  place=xy;
  tone=vec4(dot(n,sunDir),n.z,p.z,paint==${RING}?.35+.65*dusk:0.);
  lands=(shadowMat*vec4(at+n*.12*${U},1.)).xyz;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(at,1.);
}`
class Traffic {
  constructor(root, people) {
    const g = traffic()
    for (const key of ['poseA', 'poseB', 'gait', 'gear'])
      g.setAttribute(key, people.geometry.getAttribute(key))
    this.mesh = new T.Mesh(
      g,
      rig.join(
        new T.ShaderMaterial({
          vertexShader: trafficVertex,
          fragmentShader: rig.common + fragmentShader,
          uniforms: { ...rig.uniforms, mixB: people.uniforms.mixB, open: { value: false } },
          side: T.DoubleSide,
        }),
      ),
    )
    this.mesh.name = 'Traffic'
    this.mesh.frustumCulled = false
    this.mesh.visible = false
    this.mesh.renderOrder = 22
    root.add(this.mesh)
  }
  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    rig.leave(this.mesh.material)
    this.mesh.material.dispose()
  }
}

// How many of the dead lie where they fell at once, and for how long in seconds.
const BODIES = 48,
  LIES = 10
class Fallen {
  constructor(root, live, friendly) {
    this.live = live
    this.batch = new Batch(root, friendly, BODIES, friendly ? 'Dead survivors' : 'Dead zombies')
    this.batch.geometry.instanceCount = BODIES
    this.next = 0
    this.last = -Infinity
    this.clear()
  }
  clear() {
    this.batch.mesh.visible = false
    for (const b of this.batch.buffers) for (let i = 0; i < BODIES; i++) b.setW(i, -1)
  }
  add(x, y, angle, who, phase) {
    const { batch, live } = this,
      i = this.next++ % BODIES
    for (const b of batch.buffers) {
      b.setXYZW(i, x, y, angle, 0)
      b.needsUpdate = true
    }
    batch.who.setX(i, who)
    batch.died.setX(i, Math.max(0.001, phase))
    batch.gear.setXYZ(i, live.gear.getX(who), 0, 0)
    for (const key of ['who', 'died', 'gear']) batch[key].needsUpdate = true
    batch.mesh.visible = true
    this.last = phase
  }
  draw(phase) {
    this.batch.uniforms.phase.value = phase
    if (this.batch.mesh.visible && (phase > this.last + LIES || phase < this.last - 1)) this.clear()
  }
}

export class Crowd {
  constructor(root, worker, report) {
    this.zombies = new Batch(root, false, ZOMBIES, 'Zombies')
    this.people = new Batch(root, true, SURVIVORS, 'Survivors')
    this.zombies.ground(root, 2)
    this.people.ground(root, 2.2)
    this.traffic = new Traffic(root, this.people)
    this.dead = [new Fallen(root, this.zombies, false), new Fallen(root, this.people, true)]
    this.worker = worker
    this.frames = [null, null]
    this.slot = 1
    this.received = 0
    this.count = 0
    this.tick = -1
    this.phase = 0
    worker.onmessage = ({ data }) => {
      if (!data.frame) {
        report(data)
        return
      }
      const { frame, count, tick } = data
      this.slot = 1 - this.slot
      const old = this.frames[this.slot]
      this.frames[this.slot] = frame
      if (data.breeds) {
        const { gear } = this.zombies
        for (let i = 0; i < data.breeds.length; i++) gear.setX(i, data.breeds[i])
        gear.needsUpdate = true
      }
      if (data.arms) {
        this.people.held.array = data.arms
        this.people.held.needsUpdate = true
      }
      this.zombies.attach(this.slot, frame.zombies, count)
      this.people.attach(this.slot, frame.people, data.people ?? SURVIVORS)
      this.traffic.mesh.geometry.instanceCount = data.people ?? SURVIVORS
      this.snap = this.count !== count || tick !== this.tick + 1
      this.tick = tick
      this.count = count
      this.received = performance.now()
      if (old) worker.postMessage({ frame: old }, [old.people.buffer, old.zombies.buffer])
      report(data)
    }
  }
  // Clothes, loads and vehicles, whenever the village sends word of them.
  dress(s) {
    const { gear } = this.people
    let driven = false,
      changed = false
    s.crew.forEach((c, i) => {
      const j = s.jobs[i],
        ride = j?.op === 'trade' && !s.care[i] ? j.vehicle || 0 : 0,
        look = [Math.max(0, professions.indexOf(c.role)), j?.cargo ? loadOf(j.good) : 0, ride]
      driven ||= ride > 0 && !!s.hp[i]
      look.forEach((n, k) => {
        if (gear.array[i * 3 + k] === n) return
        gear.array[i * 3 + k] = n
        changed = true
      })
    })
    if (changed) gear.needsUpdate = true
    this.traffic.mesh.visible = driven
  }
  // Somebody has been killed. `zombie` is whether they already were.
  fall(zombie, x, y, angle, who) {
    this.dead[zombie ? 0 : 1].add(x, y, angle, who, this.tick * 0.1)
  }
  dispose() {
    this.worker.terminate()
    for (const b of [this.zombies, this.people, this.traffic, ...this.dead.map((d) => d.batch)]) b.dispose()
  }
  draw(now) {
    const t = this.snap ? 1 : Math.min(1, Math.max(0, (now - this.received) / (TICK / (this.speed || 1))))
    const mix = this.slot ? t : 1 - t
    this.phase = (this.tick - 1 + t) * 0.1
    for (const b of [this.zombies, this.people]) {
      b.uniforms.mixB.value = mix
      b.uniforms.phase.value = this.phase
      // Moonlight throws a fainter shadow than the sun.
      b.shade.material.uniforms.amount.value = Math.min(0.46, 0.1 + 0.62 * b.uniforms.sunCol.value.x)
    }
    for (const d of this.dead) d.draw(this.phase)
  }
}
