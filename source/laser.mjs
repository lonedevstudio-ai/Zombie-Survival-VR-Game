import * as T from './three.mjs'
import { SPOT, PLACE } from './harvest.mjs'

export const neutral = () => [0, 0, 0, 0, 0, 0]
const zero = neutral(),
  degree = Math.PI / 180
const v = () => new T.Vector3()

// One intersection drives the cursor, highlight, trigger and dwell. There is
// no second ray on click and no visible segment from the controller.
export function fingerLaser(scene, board, surfaces, side) {
  const ray = new T.Ray(),
    tipRotation = new T.Quaternion(),
    turn = new T.Euler(0, 0, 0, 'YXZ')
  const group = new T.Group(),
    axis = new T.Object3D(),
    marker = new T.Group()
  group.name = side + ' finger laser'
  axis.name = 'Aim origin'
  marker.name = side + ' aim dot'
  group.add(axis, marker)
  scene.add(group)
  function light(parent, geometry, color, opacity, order, depthTest = false) {
    const m = new T.Mesh(
      geometry,
      new T.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        depthWrite: false,
        depthTest,
        toneMapped: false,
        side: T.DoubleSide,
        forceSinglePass: true,
      }),
    )
    parent.add(m)
    m.renderOrder = order
    return m
  }
  const halo = light(marker, new T.CircleGeometry(0.0046, 32), 0x30fff2, 0.19, 121)
  const disc = light(marker, new T.CircleGeometry(0.00265, 32), 0x051a25, 0.95, 122)
  const core = light(marker, new T.CircleGeometry(0.00185, 32), 0x52fff2, 1, 123)
  const arc = light(marker, new T.RingGeometry(0.00315, 0.0041, 48, 1, Math.PI * 0.5), 0xffdd88, 1, 124)
  const notch = light(marker, new T.PlaneGeometry(0.001, 0.002), 0xffd487, 1, 125)
  notch.position.y = 0.005
  // The lit area under the dot, one for each pane of glass.
  const rows = surfaces.map((glass) => {
    const row = light(glass.mesh, new T.PlaneGeometry(1, 1), 0x9dfff0, 0.16, 115, true)
    // Adding light lifts dark and bright controls alike.
    row.material.blending = T.AdditiveBlending
    row.name = side + ' row hover'
    return row
  })
  const inner = new T.Ray(),
    back = new T.Matrix4(),
    spare = v()
  const end = v(),
    local = v(),
    tip = v(),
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
    near: false,
    hit: false,
    point: null,
    ray,
    tip,
  }
  let pressed = 0
  function hide() {
    group.visible = false
    for (const row of rows) row.visible = false
  }
  function progress(ratio) {
    arc.visible = ratio > 0
    arc.geometry.setDrawRange(0, Math.min(48, Math.ceil(ratio * 48)) * 6)
  }
  // Direct contact and remote pointing meet in the same picture coordinates,
  // whatever size the pane is or however much of it is in use.
  function onGlass(glass, allowTouch) {
    const { mesh, width, tall } = glass,
      scale = mesh.scale.x,
      halfW = width / 2,
      halfH = tall / 2
    mesh.worldToLocal(local.copy(tip))
    if (
      allowTouch &&
      Math.abs(local.x) < halfW &&
      Math.abs(local.y) < halfH &&
      Math.abs(local.z) * scale < 0.024
    ) {
      const depth = local.z * scale
      local.z = 0
      mesh.localToWorld(end.copy(local))
      return { near: true, touch: Math.abs(depth) < 0.012, dist: 0 }
    }
    mesh.worldToLocal(local.copy(ray.origin))
    mesh.worldToLocal(ray.at(1, far)).sub(local)
    if (local.z < 0 || far.z > -0.00001) return null
    const dist = -local.z / far.z
    local.addScaledVector(far, dist)
    if (Math.abs(local.x) > halfW || Math.abs(local.y) > halfH) return null
    ray.at(dist, end)
    return { near: false, touch: false, dist }
  }
  function under(glass, i) {
    const { mesh, width, tall, pixels, height, rects } = glass
    const x = (0.5 + local.x / width) * pixels,
      y = (0.5 - local.y / tall) * height
    const rect = rects.find((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h)
    const row = rows[i]
    row.visible = !!rect && !rect.still
    if (row.visible) {
      row.position.set(
        width * ((rect.x + rect.w / 2) / pixels - 0.5),
        tall * (0.5 - (rect.y + rect.h / 2) / height),
        0.0006 / mesh.scale.x,
      )
      row.scale.set((width * rect.w) / pixels, (tall * rect.h) / height, 1)
      row.material.opacity = pressed > 0 ? 0.45 : 0.14
    }
    return rect || null
  }
  function point(hand, values = zero, pose, index, live, preview, eye, allowTouch, dt = 0) {
    pressed = Math.max(0, pressed - dt)
    for (const row of rows) row.visible = false
    progress(0)
    hand.indexFrame(tip, tipRotation)
    // Use the same native Quest aim as the original menu dot. Calibrated
    // fingers (and sources with no targetRaySpace) use the saved tip frame.
    if (pose && !preview && (hand.bare || !values.some(Boolean))) {
      ray.origin.copy(pose.position)
      const q = pose.orientation
      axis.quaternion.set(q.x, q.y, q.z, q.w).normalize()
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
      near = false,
      glass = null,
      rect = null,
      place = null,
      closest = Infinity
    surfaces.forEach((s, i) => {
      if (!s.mesh.visible || s.idle) return
      const at = onGlass(s, allowTouch)
      if (!at || at.dist >= closest) return
      closest = at.dist
      if (glass) rows[surfaces.indexOf(glass)].visible = false
      glass = s
      rect = under(s, i)
      near = at.near
      touch = at.touch
      hit = true
      aimed.copy(end)
    })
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
    const active = target >= 0 || (!!rect && !rect.still)
    const tint = active ? 0xffd674 : 0x4dfff1
    halo.material.color.setHex(tint)
    halo.material.opacity = hit ? 0.26 : 0.09
    core.material.color.setHex(tint)
    core.material.opacity = hit || preview ? 1 : 0.5
    disc.material.opacity = hit ? 0.9 : 0.32
    group.visible = true
    marker.position.copy(end)
    normal.subVectors(eye, end)
    // Keep the dot about the same size to the eye at any distance.
    marker.scale.setScalar(
      T.MathUtils.clamp(normal.length() * 1.85, 0.58, 2.4) *
        (hit || preview ? 1 : 0.66) *
        (pressed > 0 ? 0.72 : 1),
    )
    marker.quaternion.setFromUnitVectors(forward, normal.normalize())
    notch.visible = preview
    if (preview) marker.rotateZ(values[5] * degree)
    marker.userData.target = target
    result.target = target
    result.glass = glass
    result.rect = rect
    result.touch = touch
    result.near = near
    result.hit = hit
    result.point = place
    return result
  }
  const forward = v().set(0, 0, 1)
  hide()
  return { point, hide, progress, press: () => (pressed = 0.13) }
}
