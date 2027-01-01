// Orthographic canvas renderer for mobile browsers that cannot allocate WebGL2.
// Share the village mesh, collision grid, camera, simulation and menus with VR.
import { wallHP } from './rules.mjs'
import * as T from './three.mjs'
import { W, H, U } from './layout.mjs'
import { drawGlyph } from './glyphs.mjs'
import { middle } from './field.mjs'
import { field, signs } from './zones.mjs'
import { shadeOf, sky } from './light.mjs'

export function makeRenderer(useMap) {
  if (!useMap) {
    try {
      const canvas = document.createElement('canvas')
      const opts = { alpha: true, antialias: true, powerPreference: 'high-performance' }
      const context = canvas.getContext('webgl2', opts)
      if (context) return new T.WebGLRenderer({ ...opts, canvas, context })
    } catch (error) {
      console.warn('Using the 2D map', error)
    }
  }
  const domElement = document.createElement('canvas'),
    c = domElement.getContext('2d')
  const xr = Object.assign(new T.EventDispatcher(), { isPresenting: false })
  let last = -Infinity
  return {
    domElement,
    xr,
    flat: true,
    setSize(w, h) {
      const ratio = Math.min(devicePixelRatio, 2)
      domElement.width = Math.round(w * ratio)
      domElement.height = Math.round(h * ratio)
      domElement.style.width = w + 'px'
      domElement.style.height = h + 'px'
    },
    setAnimationLoop(callback) {
      function paint(now) {
        requestAnimationFrame(paint)
        if (!document.hidden && now - last >= 32) {
          last = now
          callback(now)
        }
      }
      requestAnimationFrame(paint)
    },
    draw: (...args) => paintMap(c, ...args),
  }
}
// Project the original pre-shaded triangles once per changed mesh. Skipping
// vertical faces and drawing the lowest surfaces first gives a top-down atlas.
const cache = new WeakMap()
function atlas(geometry, base) {
  const version = geometry.userData.version || 0,
    old = cache.get(geometry)
  if (old?.version === version) return old.canvas
  const canvas = document.createElement('canvas')
  canvas.width = W * 8
  canvas.height = H * 8
  const ctx = canvas.getContext('2d')
  const { position: p, color, nor } = geometry.attributes,
    order = geometry.index,
    at = (i) => (order ? order.getX(i) : i)
  if (!p) return canvas
  const rows = [],
    tint = new T.Color()
  if (base) ctx.drawImage(base, 0, 0, canvas.width, canvas.height)
  const total = Math.min(order ? order.count : p.count, geometry.drawRange.count)
  for (let k = 0; k < total; k += 3) {
    const three = [at(k), at(k + 1), at(k + 2)],
      z = three.reduce((sum, i) => sum + p.getZ(i), 0) / 3
    if (z <= 0) continue
    const xy = []
    for (const j of three) xy.push(8 * (p.getX(j) / U + W / 2), 8 * (H / 2 - p.getY(j) / U))
    const [x, y, u, v, m, n] = xy
    if (Math.abs((x - u) * (y - n) - (x - m) * (y - v)) < 0.02) continue
    const side = [nor.getX(three[0]), nor.getY(three[0]), nor.getZ(three[0])],
      // Seen from above, whichever way round it was drawn.
      lit = shadeOf(...side.map((v) => (side[2] < 0 ? -v : v)))
    rows.push([
      z,
      xy,
      '#' +
        tint
          .setRGB(color.getX(three[0]), color.getY(three[0]), color.getZ(three[0]), T.SRGBColorSpace)
          .multiplyScalar(lit)
          .getHexString(),
    ])
  }
  rows.sort((a, b) => a[0] - b[0])
  ctx.lineWidth = 0.62
  for (const [, [x, y, u, v, m, n], col] of rows) {
    ctx.fillStyle = ctx.strokeStyle = col
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(u, v)
    ctx.lineTo(m, n)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
  }
  cache.set(geometry, { canvas, version })
  return canvas
}
// Walls and signs are already boxes, so seen from above each one is a rectangle.
let fence, fenceVersion
function plan({ mesh, boxes }) {
  if (fenceVersion === mesh.userData.version) return fence
  fenceVersion = mesh.userData.version
  fence ||= document.createElement('canvas')
  fence.width = W * 8
  fence.height = H * 8
  const c = fence.getContext('2d'),
    { count, spot, size, tint } = boxes,
    col = new T.Color(),
    order = Array.from({ length: count }, (_, i) => i).sort(
      (a, b) => spot[a * 4 + 2] + size[a * 4 + 2] - spot[b * 4 + 2] - size[b * 4 + 2],
    )
  c.scale(8, 8)
  for (const i of order) {
    const [x, y, , angle] = spot.subarray(i * 4, i * 4 + 4),
      [w, d] = size.subarray(i * 4, i * 4 + 2)
    c.save()
    c.translate(x, y)
    c.rotate(angle)
    c.fillStyle = '#' + col.fromArray(tint, i * 3).getHexString()
    c.fillRect(-w / 2, -d / 2, w, d)
    c.restore()
  }
  return fence
}
// Rain and fog, over the map and under everybody on it.
function weathered(c, light) {
  const { rain, mist, clock } = sky
  if (rain.value > 0.01) {
    c.fillStyle = 'rgba(38,52,66,' + 0.24 * rain.value + ')'
    c.fillRect(0, 0, W, H)
    c.strokeStyle = 'rgba(206,222,236,.4)'
    c.lineWidth = 0.16
    c.beginPath()
    for (let i = 0; i < 260 * rain.value; i++) {
      const t = i * 0.37 + clock.value * 1.6,
        n = Math.floor(t),
        x = ((i * 0.7548 + n * 0.618) % 1) * W,
        y = ((i * 0.5698 + n * 0.414) % 1) * H,
        down = (t - n) * 5
      c.moveTo(x + down * 0.3, y + down - 5)
      c.lineTo(x + down * 0.3 + 0.7, y + down - 2.6)
    }
    c.stroke()
  }
  if (mist.value > 0.01) {
    const n = Math.round(150 + 60 * light.r)
    c.fillStyle = 'rgba(' + [n, n + 6, n + 10] + ',' + 0.42 * mist.value + ')'
    c.fillRect(0, 0, W, H)
  }
}
function paintMap(c, camera, board, s, crowd, walls, light, marks, paint, homes) {
  const { width: w, height: h } = c.canvas,
    { root, town, surface, buildings } = board
  const unit = (w * camera.zoom) / (camera.right - camera.left)
  const scale = root.scale.x * unit * U
  c.setTransform(1, 0, 0, 1, 0, 0)
  c.clearRect(0, 0, w, h)
  c.save()
  // A menu beside the map moves the middle of the picture.
  const offX = (camera.left + camera.right) / 2,
    offY = (camera.top + camera.bottom) / 2
  c.translate(
    w / 2 + (root.position.x - camera.position.x - offX) * unit,
    h / 2 + (camera.position.y + offY - root.position.y) * unit,
  )
  c.rotate(-root.rotation.z)
  c.scale(scale, scale)
  c.translate(-W / 2, -H / 2)
  function rect(col, x, y, w, h) {
    c.fillStyle = col
    c.fillRect(x, y, w, h)
  }
  function disc(col, x, y, r) {
    c.fillStyle = col
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.fill()
  }
  rect('#996e44', -1, -1, W + 2, H + 2)
  rect('#ffda96', -0.55, -0.55, W + 1.1, H + 1.1)
  c.drawImage(atlas(town.geometry, surface.userData.picture), 0, 0, W, H)
  c.drawImage(atlas(board.land.geometry), 0, 0, W, H)
  c.drawImage(atlas(board.scenery.geometry), 0, 0, W, H)
  if (board.works.visible) c.drawImage(atlas(board.works.geometry), 0, 0, W, H)
  if (walls.mesh.visible) c.drawImage(plan(walls), 0, 0, W, H)
  // The signposts, which have their words on a separate picture.
  c.font = 'bold 1.15px sans-serif'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  for (const { title, sign } of signs) {
    const [x, y] = sign
    rect('#3b2e22', x - 5.2, y - 0.95, 10.4, 1.9)
    rect('#f4e4bf', x - 5, y - 0.75, 10, 1.5)
    c.fillStyle = '#2c2a22'
    c.fillText(title.toUpperCase(), x, y + 0.08, 9.4)
  }
  // Whatever is being put down in the open field, and the squares it goes on.
  if (paint?.on()) {
    for (let j = 0; j <= field.rows; j++)
      for (let i = 0; i <= field.cols; i++) {
        const [x, y] = [field.x + i * field.cell, field.y + j * field.cell]
        rect('#fff4c4aa', x - 0.45, y - 0.09, 0.9, 0.18)
        rect('#fff4c4aa', x - 0.09, y - 0.45, 0.18, 0.9)
      }
    for (const [x, y, w, d, ok] of paint.ghosts)
      rect(ok ? '#46ffb0a0' : '#ff5a48a0', x - w / 2, y - d / 2, w, d)
  }
  // Every place that could be the main settlement.
  for (const [x, y, w, d, angle] of homes?.patches || []) {
    c.save()
    c.translate(x, y)
    c.rotate(angle)
    rect('#ffc93d70', -w / 2, -d / 2, w, d)
    c.restore()
  }
  c.fillStyle = 'rgba(14,28,68,' + Math.max(0, (1 - light.r) * 0.74) + ')'
  c.fillRect(0, 0, W, H)
  if (light.b < 0.7 && light.r > 0.45) rect('rgba(255,138,54,.12)', 0, 0, W, H)
  weathered(c, light)
  const room = root.getObjectByName('Facility interior')
  const busyAt = new Set(s?.jobs.map((j) => (j && !['trade', 'gather', 'raise'].includes(j.op) ? j.id : -1)))
  for (const b of buildings) {
    if (b.absent) continue
    const q = s?.sites[b.id]
    c.save()
    c.translate(b.x, b.y)
    c.rotate(b.angle)
    if (light.r < 0.42 && s?.inside?.[b.id])
      for (const x of [-0.32, 0.32]) rect('#ffcd76', b.w * x - 0.35, b.h * 0.52, 0.7, 0.45)
    if (q?.owned) {
      rect('#1a433d', -b.w * 0.48, -b.h * 0.64, b.w * 0.96, 0.72)
      // As long as the walls are strong.
      const left = q.wall ? q.integrity / wallHP(q) : 1
      rect(
        left > 0.6 ? '#74e99a' : left > 0.3 ? '#ffb13d' : '#ff493a',
        -b.w * 0.46,
        -b.h * 0.61,
        b.w * 0.92 * Math.max(left, 0.04),
        0.46,
      )
    }
    if (q?.threat) disc('#d54134', b.w * 0.45, -b.h * 0.42, 0.71)
    if (q && !q.owned && busyAt.has(b.id)) rect('#ffb933', -1.4, -b.h * 0.5 - 1.6, 2.8, 1.1)
    if (q?.rank) for (let i = 0; i < q.rank; i++) rect('#ffe683', -1.5 + 0.65 * i, -0.24, 0.45, 0.48)
    c.restore()
  }
  for (const [name, color] of [
    ['Left hover', '#26fff1'],
    ['Selected building', '#8fe6f5'],
  ]) {
    const marker = root.getObjectByName(name)
    if (!marker.visible) continue
    const b = buildings[marker.userData.id]
    c.save()
    c.translate(b.x, b.y)
    c.rotate(b.angle)
    if (room && name === 'Selected building')
      rect('#253535', -b.w * 0.64, -b.h * 0.62, b.w * 1.28, b.h * 1.24)
    else rect(color + 'ba', -b.w * 0.56, -b.h * 0.56, b.w * 1.12, b.h * 1.12)
    c.lineWidth = 0.55
    c.strokeStyle = color
    c.strokeRect(-b.w * 0.56 - 0.7, -b.h * 0.56 - 0.7, b.w * 1.12 + 1.4, b.h * 1.12 + 1.4)
    c.restore()
  }
  if (room) c.drawImage(atlas(room.geometry), 0, 0, W, H)
  for (const k of s?.wanted || []) rect('#ffc83d', board.spots[k].x - 0.5, board.spots[k].y - 0.5, 1, 1)
  for (const { ring } of board.rings)
    if (ring.visible) {
      c.lineWidth = 0.35
      c.strokeStyle = '#ffd674'
      c.beginPath()
      c.arc(ring.position.x / U + W / 2, H / 2 - ring.position.y / U, ring.scale.x / U, 0, Math.PI * 2)
      c.stroke()
    }
  if (s && crowd?.frames[crowd.slot]) {
    for (const j of s.jobs)
      if ((j?.arrived || j?.evacuated) && j.total) {
        const [x, y] = j.op === 'raise' && j.keys[0] ? middle(j.keys[0]) : [],
          b =
            j.op === 'gather'
              ? { ...board.spots[j.spot], h: 3 }
              : j.op === 'raise'
                ? { x, y, h: 4 }
                : buildings[j.id]
        rect('#172429', b.x - 3.5, b.y - b.h * 0.55 - 1.8, 7, 0.75)
        rect(
          j.evacuated ? '#ff6644' : '#ffc05a',
          b.x - 3.5,
          b.y - b.h * 0.55 - 1.8,
          (7 * j.done) / j.total,
          0.75,
        )
      }
    // Whoever has just been killed, for as long as they lie there.
    for (const { batch } of crowd.dead) {
      if (!batch.mesh.visible) continue
      const at = batch.buffers[0].array
      batch.died.array.forEach((when, i) => {
        const left = 1 - (crowd.phase - when) / 9
        if (!when || left <= 0 || left > 1) return
        c.globalAlpha = Math.min(1, left * 2) * 0.8
        disc(
          batch.geometry === crowd.dead[1].batch.geometry ? '#2f8f82' : '#7a3a2e',
          at[i * 4],
          at[i * 4 + 1],
          0.8,
        )
        c.globalAlpha = 1
      })
    }
    for (const batch of [crowd.zombies, crowd.people]) {
      if (!batch.mesh.visible) continue
      const people = batch === crowd.people
      const [a, b] = batch.buffers.map((buf) => buf.array),
        t = batch.uniforms.mixB.value,
        total = Math.min(batch.capacity, batch.geometry.instanceCount)
      for (let i = 0; i < total; i++) {
        const k = i * 4,
          sent = (t < 0.5 ? a : b)[k + 3],
          mode = room && sent < -1 ? -2 - sent : sent
        if (mode < 0) continue
        const x = a[k] * (1 - t) + b[k] * t,
          y = a[k + 1] * (1 - t) + b[k + 1] * t
        const r = Math.max(0.35, mode >= 6 ? mode - 6 : 1)
        const col = people ? (s.care[i] && !s.care[i].hidden ? '#76c5ff' : '#40ffde') : '#ff5742'
        // A bright ring for a blow landing, on whichever side it lands.
        if (mode === 5) disc(people ? '#fff3c4' : '#ffd0a8', x, y, r * 1.35)
        disc('#1e2629', x, y, r * 0.96)
        disc(col, x, y, r * 0.66)
        if (people) {
          const j = s.jobs[i]
          const held = batch.held.array[i]
          if (held) rect(held > 1 ? '#1b2226' : '#e6c184', x + 0.35, y - 0.95, 0.32, 1.5)
          if (j?.cargo) rect('#ffc650', x + 0.5, y - 0.5, j.vehicle ? 2 : 1, 1)
          if (!room && (marks?.shows(i) ?? true)) {
            const [food, water] = marks?.needs(i) || [1, 1]
            for (const [y0, h, back, front, full] of [
              [2.75, 0.55, '#4b272b', col, s.hp[i] / 100],
              [2.1, 0.32, '#3a2a14', '#ffab3f', food],
              [1.68, 0.32, '#15283c', '#4fb0ff', water],
            ]) {
              rect(back, x - 1.8, y - y0, 3.6, h)
              rect(front, x - 1.8, y - y0, 3.6 * full, h)
            }
            const need = marks?.badge(i)
            if (need) {
              disc(need[1], x, y - 4.1, 1.15)
              drawGlyph(c, need[0], x, y - 4.1, 0.036, '#0b1a1d', 5)
            }
          }
        }
      }
    }
  }
  if (!room)
    for (const [i, n] of (marks?.inside() || []).entries()) {
      if (!n) continue
      const { x, y } = board.buildings[i]
      disc('#10201f', x, y, 2.1)
      c.fillStyle = '#40ffde'
      c.font = 'bold 2.6px sans-serif'
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.fillText(n, x, y + 0.15)
    }
  if (!room)
    for (const p of marks?.rings(performance.now()) || []) {
      c.globalAlpha = p.light
      c.lineWidth = 0.6
      c.strokeStyle = '#' + p.color.toString(16).padStart(6, '0')
      c.beginPath()
      c.arc(p.x, p.y, p.r, 0, Math.PI * 2)
      c.stroke()
    }
  for (const at of homes?.stars || []) {
    drawGlyph(c, 'star', at.x, at.y, 0.2, '#3a2408', 12)
    drawGlyph(c, 'star', at.x, at.y, 0.2, at.no ? '#ff6a50' : at.now ? '#ffffff' : '#ffc93d', 5)
  }
  // What has just come in, floating up from where it did.
  if (!room)
    for (const p of marks?.rising(performance.now()) || []) {
      c.globalAlpha = p.light
      drawGlyph(c, p.icon, p.x - 2, p.y, 0.062, '#0b1a1d', 12)
      drawGlyph(c, p.icon, p.x - 2, p.y, 0.062, p.tint, 5)
      c.font = 'bold 3.2px sans-serif'
      c.textAlign = 'left'
      c.textBaseline = 'middle'
      c.lineJoin = 'round'
      c.lineWidth = 0.8
      c.strokeStyle = '#0b1a1d'
      c.strokeText(p.text, p.x, p.y + 0.2)
      c.fillStyle = p.color
      c.fillText(p.text, p.x, p.y + 0.2)
    }
  c.globalAlpha = 1
  c.restore()
}
