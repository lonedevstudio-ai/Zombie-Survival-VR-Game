import * as T from './three.mjs'
import { SPOT } from './harvest.mjs'

export const neutral = () => [0, 0, 0, 0, 0, 0]
const zero = neutral(),
  degree = Math.PI / 180
const v = () => new T.Vector3()
// A fingertip this close is touching. It can press again once it is this far back
// in front, and it has gone right through when it is this far behind, in metres.
const CONTACT = 0.003,
  CLEAR = 0.02,
  THROUGH = 0.09,
  // The dot holds on to what it is on a little past the edge, in pixels, so that it
  // never flickers between two rows. A finger has to be well inside instead.
  SLACK = 7,
  INSET = 6,
  // How far the dot may trail the hand, in radians and metres, and how quickly it
  // closes in, in seconds. Bare hands shake more than controllers.
  STEADY = {
    held: { angle: 0.005, length: 0.002, time: 0.045 },
    bare: { angle: 0.013, length: 0.006, time: 0.08 },
  }
const inside = (p, glass) => Math.abs(p.x) < glass.width / 2 && Math.abs(p.y) < glass.tall / 2,
  holds = (r, x, y, more) =>
    x >= r.x - more && x <= r.x + r.w + more && y >= r.y - more && y <= r.y + r.h + more

// The whole dot is one small picture: a halo, a dark disc, a bright middle, and a
// ring that fills while the dot is held still.
const dot = () =>
  new T.Mesh(
    new T.PlaneGeometry(0.0104, 0.0104),
    new T.ShaderMaterial({
      uniforms: { tint: { value: new T.Color() }, look: { value: new T.Vector4(1, 1, 0.2, 0) } },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      side: T.DoubleSide,
      forceSinglePass: true,
      vertexShader:
        'varying vec2 p;void main(){p=position.xy*1000.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `
varying vec2 p;
uniform vec3 tint;
uniform vec4 look;
void main(){
  float r=length(p),w=fwidth(r)*.75;
  vec4 c=vec4(tint,look.z*(1.-smoothstep(4.6-w,4.6+w,r)));
  float turn=atan(p.x,p.y)/6.2831853;
  float ring=step(fract(turn+1.),look.w)*smoothstep(3.15-w,3.15+w,r)*(1.-smoothstep(4.1-w,4.1+w,r));
  c=mix(c,vec4(1.,.72,.25,1.),ring);
  c=mix(c,vec4(.002,.01,.019,1.),look.y*(1.-smoothstep(2.65-w,2.65+w,r)));
  c=mix(c,vec4(tint,1.),look.x*(1.-smoothstep(1.85-w,1.85+w,r)));
  gl_FragColor=c;
  #include <colorspace_fragment>
}`,
    }),
  )

// One intersection drives the cursor, highlight, trigger and dwell. There is
// no second ray on click and no visible segment from the controller.
export function fingerLaser(scene, board, surfaces, side) {
  const ray = new T.Ray(),
    sight = new T.Ray(),
    tipRotation = new T.Quaternion(),
    calm = new T.Quaternion(),
    from = v(),
    turn = new T.Euler(0, 0, 0, 'YXZ')
  const group = new T.Group(),
    axis = new T.Object3D(),
    marker = new T.Group()
  group.name = side + ' finger laser'
  axis.name = 'Aim origin'
  marker.name = side + ' aim dot'
  group.add(axis, marker)
  scene.add(group)
  function light(parent, color, opacity, order) {
    const m = new T.Mesh(
      new T.PlaneGeometry(1, 1),
      new T.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        depthWrite: false,
        toneMapped: false,
        side: T.DoubleSide,
        forceSinglePass: true,
      }),
    )
    parent.add(m)
    m.renderOrder = order
    return m
  }
  const face = dot(),
    { tint, look } = face.material.uniforms
  face.renderOrder = 121
  marker.add(face)
  // Shows which way up the dot is, only while it is being lined up.
  const notch = light(marker, 0xffd487, 1, 125)
  notch.material.depthTest = false
  notch.scale.set(0.001, 0.002, 1)
  notch.position.y = 0.005
  // The lit area under the dot, one for each pane of glass.
  const rows = surfaces.map((glass) => {
    const row = light(glass.mesh, 0x9dfff0, 0.16, 115)
    // Adding light lifts dark and bright controls alike.
    row.material.blending = T.AdditiveBlending
    row.name = side + ' row hover'
    return row
  })
  const inner = new T.Ray(),
    back = new T.Matrix4(),
    into = new T.Matrix4(),
    spare = v()
  const end = v(),
    local = v(),
    tip = v(),
    before = v(),
    passed = v(),
    nearest = v(),
    nearTip = v(),
    far = v(),
    normal = v(),
    aimed = v()
  const last = board.buildings.at(-1).end
  const buildingFace = (t) => t.mesh === board.town && t.vertex >= board.firstBuilding && t.vertex < last
  const growing = (t) => t.mesh === board.land
  const result = {
    target: -1,
    glass: null,
    rect: null,
    touch: false,
    // The moment a finger reaches the glass from in front.
    tap: false,
    near: false,
    hit: false,
    point: null,
    ray,
    tip,
  }
  // For each pane: whether a finger may press it, how far in front it was, and
  // whether it has been pushed in.
  const ready = surfaces.map(() => false),
    gaps = surfaces.map(() => 1),
    pushed = surfaces.map(() => false),
    at = { near: false, touch: false, tap: false, dist: 0, gap: 1 },
    kept = { glass: null, x: 0, y: 0, w: 0, h: 0 }
  let pressed = 0,
    used = false,
    fresh = true
  function hide() {
    // Not pointed with since the last frame, so nothing is carried over.
    fresh = !used
    used = false
    group.visible = false
    for (const row of rows) row.visible = false
  }
  // A new page under a finger is not pressed until the finger has come away.
  function settle() {
    ready.fill(false)
  }
  const progress = (ratio) => (look.value.w = Math.min(1, Math.max(0, ratio)))
  // A shaking hand is averaged out. A hand that moves is followed at once, and the
  // dot is never more than a hair behind. It is held steadier while a trigger or a
  // pinch closes, because that always tugs at the hand.
  function steady(bare, closing, dt) {
    const { angle, length, time } = bare ? STEADY.bare : STEADY.held,
      more = closing ? 2.4 : 1
    if (fresh) {
      calm.copy(axis.quaternion)
      from.copy(ray.origin)
      return
    }
    const t = 1 - Math.exp(-dt / (time * more))
    calm.slerp(axis.quaternion, t)
    const off = calm.angleTo(axis.quaternion)
    if (off > angle * more) calm.slerp(axis.quaternion, 1 - (angle * more) / off)
    from.lerp(ray.origin, t)
    const gap = from.distanceTo(ray.origin)
    if (gap > length * more) from.lerp(ray.origin, 1 - (length * more) / gap)
    axis.quaternion.copy(calm)
    ray.origin.copy(from)
  }
  // Direct contact and remote pointing meet in the same picture coordinates,
  // whatever size the pane is or however much of it is in use.
  function onGlass(glass, i, allowTouch) {
    const { mesh, reach } = glass,
      scale = mesh.scale.x
    into.copy(mesh.matrixWorld).invert()
    local.copy(tip).applyMatrix4(into)
    const gap = local.z * scale,
      was = gaps[i]
    gaps[i] = gap
    if (gap > CLEAR) ready[i] = true
    if (gap > 0 || gap < -THROUGH || !inside(local, glass)) pushed[i] = false
    else if (was > 0) pushed[i] = true
    at.tap = false
    if (allowTouch && ready[i] && !fresh) {
      // Only the finger's own movement counts, not glass that slides past it. A
      // quick one may go from well in front to well behind in one frame.
      const start = passed.copy(before).applyMatrix4(into).z * scale
      if (start > CONTACT && start < 0.3 && gap <= CONTACT && gap > -THROUGH) {
        passed.lerp(local, (start - CONTACT) / (start - gap))
        if (inside(passed, glass)) {
          at.tap = true
          ready[i] = false
          local.copy(passed)
        }
      }
    }
    if (at.tap || (allowTouch && inside(local, glass) && (pushed[i] || (gap > 0 && gap < reach)))) {
      local.z = 0
      end.copy(local).applyMatrix4(mesh.matrixWorld)
      at.near = true
      at.touch = gap <= CONTACT
      at.gap = Math.max(0, gap)
      at.dist = 0
      return true
    }
    at.near = at.touch = false
    local.copy(ray.origin).applyMatrix4(into)
    ray.at(1, far).applyMatrix4(into).sub(local)
    if (local.z < 0 || far.z > -0.00001) return false
    at.dist = -local.z / far.z
    local.addScaledVector(far, at.dist)
    if (!inside(local, glass)) return false
    ray.at(at.dist, end)
    return true
  }
  function under(glass, i, finger) {
    const { mesh, width, tall, pixels, height, rects } = glass
    const x = (0.5 + local.x / width) * pixels,
      y = (0.5 - local.y / tall) * height
    let rect = null
    if (!finger && kept.glass === glass && holds(kept, x, y, SLACK))
      for (const r of rects)
        if (r.x === kept.x && r.y === kept.y && r.w === kept.w && r.h === kept.h) rect = r
    if (!rect)
      for (const r of rects)
        if (holds(r, x, y, finger ? -INSET : 0)) {
          rect = r
          break
        }
    kept.glass = rect && glass
    if (rect) {
      kept.x = rect.x
      kept.y = rect.y
      kept.w = rect.w
      kept.h = rect.h
    }
    const row = rows[i]
    row.visible = !!rect && !rect.still
    if (row.visible) {
      row.position.set(
        width * ((rect.x + rect.w / 2) / pixels - 0.5),
        tall * (0.5 - (rect.y + rect.h / 2) / height),
        0.0006 / mesh.scale.x,
      )
      row.scale.set((width * rect.w) / pixels, (tall * rect.h) / height, 1)
      // It grows brighter as a finger comes down on it.
      row.material.opacity = pressed > 0 ? 0.45 : finger ? 0.12 + 0.2 * (1 - at.gap / glass.reach) : 0.14
    }
    return rect
  }
  // Whether the map stands between the player and a place on the glass.
  function covered(eye, index) {
    if (!board.root.visible) return false
    sight.origin.copy(eye)
    const away = sight.direction.subVectors(aimed, eye).length()
    sight.direction.multiplyScalar(1 / (away || 1))
    return !!index.trace(sight, spare) && spare.distanceTo(eye) < away - 0.012
  }
  function point(hand, values = zero, pose, index, live, preview, eye, allowTouch, dt = 0, closing = false) {
    pressed = Math.max(0, pressed - dt)
    for (const row of rows) row.visible = false
    progress(0)
    hand.indexFrame(tip, tipRotation)
    used = true
    // Use the same native Quest aim as the original menu dot. Calibrated
    // fingers (and sources with no targetRaySpace) use the saved tip frame.
    if (pose && !preview && (hand.bare || !values.some(Boolean))) {
      ray.origin.copy(pose.position)
      const q = pose.orientation
      axis.quaternion.set(q.x, q.y, q.z, q.w).normalize()
      steady(hand.bare, closing, dt)
    } else {
      ray.origin.copy(tip).add(local.fromArray(values).multiplyScalar(0.001).applyQuaternion(tipRotation))
      turn.set(values[3] * degree, values[4] * degree, values[5] * degree, 'YXZ')
      axis.quaternion.setFromEuler(turn).premultiply(tipRotation)
    }
    axis.position.copy(ray.origin)
    ray.direction.set(0, 0, -1).applyQuaternion(axis.quaternion).normalize()
    let target = -1,
      hit = false,
      touch = false,
      tap = false,
      near = false,
      glass = null,
      rect = null,
      place = null,
      touching = 1,
      closest = Infinity
    for (let i = 0; i < surfaces.length; i++) {
      const s = surfaces[i]
      if (!s.mesh.visible) {
        ready[i] = pushed[i] = false
        gaps[i] = -1
        continue
      }
      if (!onGlass(s, i, allowTouch) || at.dist >= closest) continue
      // From a hand held low, the bar of stores hangs in front of the last rows of a
      // menu. The menu comes first, or those could not be pressed at all.
      if (s.yields && !at.near && rect && !rect.still) continue
      closest = at.dist
      if (glass) rows[surfaces.indexOf(glass)].visible = false
      glass = s
      near = at.near
      touch = at.touch
      tap = at.tap
      touching = near ? at.gap / s.reach : 1
      rect = under(s, i, near)
      hit = true
      aimed.copy(end)
    }
    before.copy(tip)
    if (glass && !near && covered(eye, index)) {
      for (const row of rows) row.visible = false
      glass = rect = kept.glass = null
      hit = false
    }
    if (glass) end.copy(aimed)
    else if (live) {
      const scale = board.root.scale.x
      const close = allowTouch && index.closest(tip, Math.min(0.019, 0.016 * scale), nearTip, buildingFace)
      const contact = close && nearTip.distanceTo(tip) < Math.min(0.007, 0.006 * scale)
      if (contact) {
        target = board.buildingAt(close.vertex).id
        end.copy(nearTip)
        near = hit = touch = true
      } else {
        const face = index.trace(ray, end)
        hit = !!face
        if (face) place = aimed.copy(end)
        // A cabin or a signpost in front of whatever that was.
        inner.copy(ray).applyMatrix4(back.copy(board.root.matrixWorld).invert())
        const box = board.strike?.(
          inner,
          face ? board.root.worldToLocal(spare.copy(end)).distanceTo(inner.origin) + 0.0005 : Infinity,
        )
        if (box) {
          target = box.id
          end.copy(board.root.localToWorld(inner.at(box.dist, spare)))
          hit = true
        } else if (face && buildingFace(face)) target = board.buildingAt(face.vertex).id
        else if (face && growing(face)) target = SPOT + board.spotAt(face.vertex).key
        // Small roofs far away deserve more help than big ones close up. Snap
        // the dot to the actual wall, never select through trees or the board. Then the same for a tree or rock.
        else if (face?.mesh === board.surface) {
          const kind = Math.max(0.0035 * scale, 0.011 * end.distanceTo(eye)),
            edge = index.closest(end, Math.min(0.009, kind), nearest, buildingFace)
          if (edge) {
            target = board.buildingAt(edge.vertex).id
            end.copy(nearest)
          } else {
            const spot = board.land && index.closest(end, Math.min(0.006, kind * 0.6), nearest, growing)
            if (spot) {
              target = SPOT + board.spotAt(spot.vertex).key
              end.copy(nearest)
            }
          }
        }
        if (close && target < 0) {
          target = board.buildingAt(close.vertex).id
          end.copy(nearTip)
          hit = true
        }
        near = !!close
      }
    }
    if (!hit) ray.at(preview ? 0.29 : 0.5, end)
    tint.value.setHex(target >= 0 || (rect && !rect.still) ? 0xffd674 : 0x4dfff1)
    look.value.set(hit || preview ? 1 : 0.5, hit ? 0.9 : 0.32, hit ? 0.26 : 0.09, 0)
    group.visible = true
    marker.position.copy(end)
    normal.subVectors(eye, end)
    // Keep the dot about the same size to the eye at any distance. It closes up as
    // a finger comes down.
    marker.scale.setScalar(
      T.MathUtils.clamp(normal.length() * 1.85, 0.58, 2.4) *
        (hit || preview ? 1 : 0.66) *
        (pressed > 0 ? 0.72 : 0.7 + 0.3 * touching),
    )
    marker.quaternion.setFromUnitVectors(forward, normal.normalize())
    notch.visible = preview
    if (preview) marker.rotateZ(values[5] * degree)
    marker.userData.target = target
    result.target = target
    result.glass = glass
    result.rect = rect
    result.touch = touch
    result.tap = tap
    result.near = near
    result.hit = hit
    result.point = place
    return result
  }
  const forward = v().set(0, 0, 1)
  hide()
  return { point, hide, settle, progress, press: () => (pressed = 0.13) }
}
