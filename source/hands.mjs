import * as T from './three.mjs'

// Order of the joints a headset reports for a bare hand (WebXR Hand Input).
const fingersOf = (name) =>
  ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'].map(
    (j) => name + '-' + j,
  )
export const jointNames = [
  'wrist',
  'thumb-metacarpal',
  'thumb-phalanx-proximal',
  'thumb-phalanx-distal',
  'thumb-tip',
  ...['index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'].flatMap(fingersOf),
]
const at = (name) => jointNames.indexOf(name)
const WRIST = 0,
  KNUCKLE = at('middle-finger-phalanx-proximal'),
  THUMB_TIP = at('thumb-tip'),
  INDEX_TIP = at('index-finger-tip')
// Glove digits run index to little finger, then thumb.
const chains = [6, 11, 16, 21, 1].map((start) => [start, start + 1, start + 2, start + 3])

export function makeHand(side) {
  const root = new T.Group(),
    palm = new T.Group(),
    fingers = [],
    flip = side === 'left' ? -1 : 1
  const parts = []
  palm.scale.set(0.001 * flip, 0.001, 0.001)
  palm.rotation.z = -1.22 * flip
  const leather = 0x283643,
    pad = 0x546371,
    trim = 0xff8b43
  function part(parent, x, y, z, w, h, d, m = leather) {
    const mesh = new T.Object3D()
    parts.push({ mesh, m })
    mesh.position.set(x, y, z)
    mesh.scale.set(w, h, d)
    parent.add(mesh)
  }
  part(palm, 0, 0, 3, 44, 19, 57)
  part(palm, 0, 12, 0, 35, 9, 41, pad)
  part(palm, -19, -8, 15, 23, 15, 34)
  part(palm, 0, 0, 53, 35, 23, 26)
  part(palm, 0, 0, 44, 36, 24, 8, trim)
  part(palm, 0, 19, 3, 4, 3, 23, trim)
  const palmParts = parts.length
  const girths = []
  function digit(x, y, z, r, lengths, spread) {
    let parent = palm
    const joints = lengths.map((l, i) => {
      const j = new T.Group()
      parent.add(j)
      if (i === 0) j.position.set(x, y, z)
      else j.position.z = -lengths[i - 1]
      part(j, 0, 0, -l / 2, r, r, l / 2 + 5)
      part(j, 0, r * 0.73, -l * 0.44, r * 0.78, r * 0.36, l * 0.45, pad)
      girths.push(r)
      parent = j
      r *= 0.91
      return j
    })
    fingers.push({ joints, spread })
  }
  digit(-29, 0, -31, 10, [36, 23, 17], 0.1)
  digit(-9, 0, -37, 10, [39, 25, 18], 0.025)
  digit(11, 0, -34, 9.8, [36, 23, 17], -0.055)
  digit(29, 0, -24, 8.6, [30, 18, 15], -0.16)
  digit(-29, -7, 21, 12, [26, 22, 18], 0.83)
  // Keep the original articulated rig, draw all its ellipsoids with one batch.
  const batch = new T.InstancedMesh(new T.SphereGeometry(1, 10, 7), new T.MeshLambertMaterial(), parts.length)
  batch.frustumCulled = false
  batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
  root.add(batch)
  parts.forEach(({ m }, i) => batch.setColorAt(i, new T.Color(m)))
  const mat = new T.Matrix4(),
    zero = [0, 0, 0, 0, 0, 0],
    k = Math.PI / 180
  let oldIndex = -1,
    oldGrip = -1,
    oldThumb = -1,
    bare = false
  // Controllers: fingers curl with the grip and the index finger always points.
  function pose(index = 0, grip = 0, thumb = 0, offset = zero) {
    root.position.fromArray(offset).multiplyScalar(0.001)
    root.rotation.set(offset[3] * k, offset[4] * k, offset[5] * k)
    if (!bare && index === oldIndex && grip === oldGrip && thumb === oldThumb) return
    bare = false
    oldIndex = index
    oldGrip = grip
    oldThumb = thumb
    fingers.forEach(({ joints, spread }, i) => {
      const v = i === 0 ? index : i === 4 ? thumb : grip
      joints.forEach((j, k) => {
        if (i === 4)
          j.rotation.set(
            k === 0 ? -0.43 - 0.46 * v : -0.12 - 0.28 * v,
            k === 0 ? spread - 0.78 * v : -0.24 - 0.38 * v,
            0,
            'YXZ',
          )
        else j.rotation.set(-0.055 - [1.26, 1.62, 1.03][k] * v, k ? 0 : spread * (1 - v), 0, 'YXZ')
      })
    })
    palm.updateMatrixWorld(true)
    for (let i = 0; i < parts.length; i++) {
      mat.copy(parts[i].mesh.matrixWorld)
      // Mirroring a sphere on its own X leaves its shape unchanged and fixes winding.
      if (side === 'left') for (let n = 0; n < 3; n++) mat.elements[n] *= -1
      batch.setMatrixAt(i, mat)
    }
    batch.instanceMatrix.needsUpdate = true
  }
  pose()

  // Bare hands: the same glove, with every part laid along the real bones.
  const v = () => new T.Vector3(),
    joints = jointNames.map(() => v()),
    turns = jointNames.map(() => new T.Quaternion()),
    toRoot = new T.Matrix4(),
    frame = new T.Matrix4(),
    local = new T.Matrix4(),
    size = v(),
    X = v(),
    Y = v(),
    Z = v(),
    origin = v(),
    none = v()
  // A frame whose -Z runs from one point towards another with the back of the hand up.
  function along(from, to, up) {
    Z.subVectors(from, to)
    const length = Math.max(1e-5, Z.length())
    Z.multiplyScalar(1 / length)
    Y.set(0, 1, 0).applyQuaternion(up)
    X.crossVectors(Y, Z).normalize()
    Y.crossVectors(Z, X)
    frame.makeBasis(X, Y, Z)
    return length
  }
  function put(i, x, y, z, w, h, d, unit) {
    local.makeScale(w * unit, h * unit, d * unit).setPosition(x * unit, y * unit, z * unit)
    batch.setMatrixAt(i, mat.multiplyMatrices(toRoot, local.premultiply(frame)))
  }
  // Column-major matrices for the 25 joints, in the order above.
  function follow(poses) {
    bare = true
    joints.forEach((p, i) => {
      frame.fromArray(poses, i * 16)
      frame.decompose(p, turns[i], size)
    })
    root.position.set(0, 0, 0)
    root.quaternion.identity()
    root.updateWorldMatrix(true, false)
    toRoot.copy(root.matrixWorld).invert()
    const reach = along(joints[WRIST], joints[KNUCKLE], turns[WRIST]),
      unit = reach / 90
    frame.setPosition(origin.lerpVectors(joints[KNUCKLE], joints[WRIST], 0.41))
    for (let i = 0; i < palmParts; i++) {
      const { position: p, scale: s } = parts[i].mesh
      put(i, p.x * flip, p.y, p.z, s.x * 0.94, s.y * 0.86, s.z, unit)
    }
    let i = palmParts
    for (const [d, chain] of chains.entries())
      for (let n = 0; n < 3; n++) {
        const from = joints[chain[n]],
          to = joints[chain[n + 1]],
          l = along(from, to, turns[chain[n]]) * 1000,
          r = girths[d * 3 + n] * 0.86
        frame.setPosition(from)
        put(i++, 0, 0, -l / 2, r, r, l / 2 + 4, 0.001)
        put(i++, 0, r * 0.73, -l * 0.44, r * 0.78, r * 0.36, l * 0.45, 0.001)
      }
    batch.instanceMatrix.needsUpdate = true
  }
  // How far the hand is closed into a fist, and how near thumb and index are.
  // People curl their other fingers to point, so a fist needs the index as well.
  const curl = (f) =>
    1.62 -
    joints[chains[f][3]].distanceTo(joints[WRIST]) / (joints[WRIST].distanceTo(joints[KNUCKLE]) || 0.09)
  const squeeze = () =>
    T.MathUtils.clamp(Math.min(curl(0) * 1.3, (curl(1) + curl(2) + curl(3)) / 3) / 0.62, 0, 1)
  const pinch = () =>
    T.MathUtils.clamp(1 - (joints[THUMB_TIP].distanceTo(joints[INDEX_TIP]) - 0.012) / 0.03, 0, 1)

  const basis = new T.Matrix4()
  const unscale = new T.Vector3(1000 * flip, 1000, 1000)
  return {
    root,
    pose,
    follow,
    squeeze,
    pinch,
    fingers,
    get bare() {
      return bare
    },
    // Just ahead of the knuckles, which stays put as the fingers close.
    grasp: (out) => out.lerpVectors(joints[WRIST], joints[KNUCKLE], 1.4),
    // How squarely the palm is turned to somewhere. A pinch with the palm to the
    // face is the headset's own, for its menu.
    palmTo(at) {
      Y.set(0, -1, 0).applyQuaternion(turns[WRIST])
      return Z.subVectors(at, joints[WRIST]).normalize().dot(Y)
    },
    // Where a watch sits on a bare wrist: on the back, just behind the joint.
    wrist(position, rotation) {
      along(joints[WRIST], joints[KNUCKLE], turns[WRIST])
      frame.setPosition(none)
      rotation.setFromRotationMatrix(frame)
      position.set(0, 0.021, 0.026).applyQuaternion(rotation).add(joints[WRIST])
    },
    indexFrame(origin, rotation) {
      if (bare) {
        origin.copy(joints[INDEX_TIP])
        rotation.copy(turns[INDEX_TIP])
        return
      }
      this.indexTip(origin)
      // Undo the millimetre scale and left-hand reflection before extracting a rotation.
      basis.multiplyMatrices(root.matrixWorld, fingers[0].joints[2].matrixWorld).scale(unscale)
      rotation.setFromRotationMatrix(basis).normalize()
    },
    indexTip(out) {
      if (bare) return out.copy(joints[INDEX_TIP])
      out.set(0, 0, -17)
      fingers[0].joints[2].localToWorld(out)
      return root.localToWorld(out)
    },
  }
}
