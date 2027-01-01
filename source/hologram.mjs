// Paint the headset's glass: menus, the sign above the map, name tags and the
// watch. Hit areas are returned exactly as painted, so nothing is measured twice.
import { drawGlyph } from './glyphs.mjs'
import { spans } from './rows.mjs'

const ice = '#74f9f0',
  white = '#f3fffb',
  amber = '#ffcf82',
  muted = '#b4d8dc',
  // Whatever is chosen, or best to press. Amber and red are kept for trouble.
  chosen = '#8fe6f5',
  dark = '#05262f'
const tones = { good: '#74e99a', warn: '#ffc56e', bad: '#ff8f78' }
export const WIDE = 1024
const EDGE = 38,
  FULL = WIDE - EDGE * 2,
  GAP = 9,
  HALF = (FULL - GAP) / 2,
  HEAD = 122,
  TABS = 88
const font = (size, bold) => (bold ? '600 ' : '') + size + 'px system-ui, sans-serif'
function width(c, text) {
  // Canvases without text metrics still lay out sensibly.
  return c.measureText?.(text)?.width ?? text.length * 15
}
function write(c, text, x, y, size, color, max = FULL, bold = false, align = 'left') {
  c.font = font(size, bold)
  c.fillStyle = color
  c.textAlign = align
  let out = text
  // Squeezed letters are hard to read in a headset. A name that nearly fits is
  // set a touch smaller, and anything longer is shortened.
  if (width(c, out) > max) c.font = font(Math.max(26, Math.floor(size * 0.88)), bold)
  if (width(c, out) > max) {
    let lo = 0,
      hi = text.length
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (width(c, text.slice(0, mid) + '…') <= max) lo = mid
      else hi = mid - 1
    }
    out = text.slice(0, lo).trimEnd() + '…'
  }
  c.fillText(out, x, y)
}
function wrap(c, text, size, max, limit = 9, bold = false) {
  c.font = font(size, bold)
  const lines = []
  for (const part of text.split('\n')) {
    let line = ''
    for (const word of part.split(' ')) {
      const next = line ? line + ' ' + word : word
      if (line && width(c, next) > max) {
        lines.push(line)
        line = word
      } else line = next
    }
    if (line) lines.push(line)
  }
  if (lines.length > limit) {
    lines.length = limit
    lines[limit - 1] += '…'
  }
  return lines
}
function plate(c, x, y, w, h, cut) {
  c.beginPath()
  c.moveTo(x + cut, y)
  c.lineTo(x + w, y)
  c.lineTo(x + w, y + h - cut)
  c.lineTo(x + w - cut, y + h)
  c.lineTo(x, y + h)
  c.lineTo(x, y + cut)
  c.closePath()
}
// A small disc with a ! in it, so that trouble is never told by colour alone.
function mark(c, x, y, tone) {
  c.fillStyle = tones[tone]
  c.beginPath()
  c.arc(x, y, 14, 0, Math.PI * 2)
  c.fill()
  write(c, '!', x, y + 9, 26, '#1b0f08', 30, true, 'center')
}
// Behind an alert: red for danger, green for good news, amber for the rest.
const ground = (tone) => (tone === 'bad' ? '#52241c' : tone === 'good' ? '#143d33' : '#3f2e17')
const uneasy = (tone) => tone === 'warn' || tone === 'bad'
function stroke(c, points, color, size) {
  c.beginPath()
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
  c.strokeStyle = color
  c.lineWidth = size
  c.stroke()
}
function glass(c, w, h, cut) {
  c.clearRect(0, 0, w, h + 4)
  plate(c, 5, 5, w - 10, h - 10, cut)
  c.fillStyle = 'rgba(5,24,33,.965)'
  c.fill()
  c.strokeStyle = '#4fb9bf'
  c.lineWidth = 3
  c.stroke()
  // Bright corners keep the look of projected light without noise over the words.
  stroke(
    c,
    [
      [5, 5 + cut + 62],
      [5, 5 + cut],
      [5 + cut, 5],
      [5 + cut + 92, 5],
    ],
    ice,
    7,
  )
  stroke(
    c,
    [
      [w - 5 - cut - 92, h - 5],
      [w - 5 - cut, h - 5],
      [w - 5, h - 5 - cut],
      [w - 5, h - 5 - cut - 62],
    ],
    ice,
    7,
  )
}
// ------------------------------------------------------------------- menus
function depth(c, row, wide) {
  const text = (wide === 2 ? FULL : HALF) - (row.icon ? 104 : 40) - (row.tag ? 90 : 20)
  if (row.kind === 'head') return 50
  if (row.kind === 'note') {
    row.lines = wrap(c, row.label, 30, FULL - (row.icon ? 70 : 12))
    return row.lines.length * 38 + 16
  }
  if (row.kind === 'chips') {
    let x = 0,
      lines = 1
    c.font = font(29)
    row.spots = row.items.map((item) => {
      const w = width(c, item.text) + 68 + (uneasy(item.tone) ? 34 : 0)
      if (x && x + w > FULL) {
        x = 0
        lines++
      }
      const spot = { x, y: (lines - 1) * 60, w }
      x += w + 10
      return spot
    })
    return lines * 60 + 2
  }
  // Long explanations take a second line rather than being cut short.
  const room =
    row.kind === 'pick'
      ? FULL - 40
      : row.kind === 'step'
        ? text - 330
        : row.kind === 'toggle'
          ? text - 110
          : row.quick
            ? text - 175
            : text
  row.words = row.sub ? wrap(c, row.sub, 27, room, wide === 2 ? 2 : 1) : []
  const base = row.kind === 'pick' ? 94 : 82
  return (
    base +
    (row.words.length ? 6 + row.words.length * 33 - (row.kind === 'pick' ? 0 : 6) : 0) +
    (row.fill === undefined ? 0 : 8)
  )
}
// Split a long menu into pages, the same way on every device. A section title
// always stays with the first thing beneath it.
export function pages(c, rows, budget) {
  const wide = spans(rows),
    lines = []
  for (let i = 0; i < rows.length; i++) {
    const cells = [{ row: rows[i], wide: wide[i] }]
    if (wide[i] === 1 && wide[i + 1] === 1) cells.push({ row: rows[++i], wide: 1 })
    lines.push({ cells, h: Math.max(...cells.map((a) => depth(c, a.row, a.wide))) })
  }
  const out = [[]]
  let y = 0
  for (const [i, line] of lines.entries()) {
    const title = line.cells[0].row.kind === 'head',
      need = line.h + (title && lines[i + 1] ? GAP + lines[i + 1].h : 0)
    if (y && y + need > budget) {
      out.push([])
      y = 0
    }
    line.y = y
    out.at(-1).push(line)
    y += line.h + GAP
  }
  return out
}
function paintRow(c, row, x, y, w, h, hit, tell) {
  const { kind, style } = row
  if (kind === 'head') return write(c, row.label, x + 4, y + 36, 30, '#c9ede6', w, true)
  if (kind === 'note') {
    if (row.icon) drawGlyph(c, row.icon, x + 26, y + 28, 0.8, tones[row.tone] || ice)
    return row.lines.forEach((l, i) =>
      write(c, l, x + (row.icon ? 62 : 4), y + 34 + i * 38, 30, white, w + 30),
    )
  }
  if (kind === 'chips')
    return row.items.forEach((item, i) => {
      const s = row.spots[i],
        color = tones[item.tone] || white
      c.fillStyle = '#0d3340'
      c.fillRect(x + s.x, y + s.y, s.w, 52)
      drawGlyph(c, item.icon, x + s.x + 29, y + s.y + 26, 0.68, item.tone ? color : '#8fd3d3')
      write(c, item.text, x + s.x + 54, y + s.y + 36, 29, color, s.w)
      if (uneasy(item.tone)) mark(c, x + s.x + s.w - 24, y + s.y + 26, item.tone)
      tell(item, x + s.x, y + s.y, s.w, 52)
    })
  const primary = style === 'primary',
    alert = style === 'alert',
    still = kind === 'stat',
    ink = primary ? dark : row.off ? '#a3babd' : style === 'danger' ? tones.bad : white,
    soft = primary ? '#1d4c58' : muted
  plate(c, x, y, w, h, 13)
  c.fillStyle = primary
    ? chosen
    : alert
      ? ground(row.tone)
      : still
        ? '#0a2833'
        : row.off
          ? '#0a222c'
          : '#103c4c'
  c.fill()
  if (row.chosen || (!still && !primary)) {
    c.strokeStyle = row.chosen ? chosen : row.off ? '#1c3f4b' : '#2f7484'
    c.lineWidth = row.chosen ? 5 : 2
    c.stroke()
  }
  if (row.fill !== undefined) {
    const full = w - 16
    c.fillStyle = '#062029'
    c.fillRect(x + 8, y + h - 14, full, 7)
    c.fillStyle = tones[row.tone] || '#79c7c4'
    c.fillRect(x + 8, y + h - 14, Math.max(6, full * Math.min(1, Math.max(0, row.fill))), 7)
  }
  const body = h - (row.fill === undefined ? 0 : 10),
    left = x + (row.icon ? 88 : 24)
  let end = x + w - 22
  if (row.icon) {
    const tint = primary
      ? dark
      : row.off
        ? '#6d8d92'
        : alert
          ? tones[row.tone] || amber
          : row.tint || (row.tone && tones[row.tone]) || '#88dfe6'
    drawGlyph(c, row.icon, x + 46, y + (kind === 'pick' ? 46 : body / 2), 1.02, tint)
  }
  if (kind === 'pick') {
    const all = row.options.length,
      size = all > 3 ? 27 : 28
    c.font = font(size, true)
    const need = Math.max(...row.options.map((o) => width(c, o.text))) + 34,
      cell = Math.min((w - 330) / all, Math.max(84, need)),
      x0 = x + w - 8 - cell * all
    write(c, row.label, left, y + 56, 34, ink, x0 - left - 14, true)
    row.options.forEach((o, i) => {
      const u = x0 + i * cell
      c.fillStyle = o.on ? chosen : '#092730'
      c.fillRect(u + 2, y + 9, cell - 4, 74)
      write(c, o.text, u + cell / 2, y + 56, size, o.on ? dark : '#cbe9e8', cell - 12, true, 'center')
      hit(row, i, u, y + 4, cell, 84)
    })
    row.words.forEach((l, i) => write(c, l, x + 24, y + 116 + i * 33, 27, soft, w - 40))
    return
  }
  if (kind === 'step') {
    const pad = 92
    for (const [part, sign, u] of [
      ['less', 'minus', x + w - 330],
      ['more', 'plus', x + w - pad - 8],
    ]) {
      const on = !!row[part]
      c.fillStyle = on ? '#1c5a63' : '#0b2933'
      c.fillRect(u, y + 8, pad, h - 16)
      drawGlyph(c, sign, u + pad / 2, y + h / 2, 0.95, on ? white : '#3f6670', 4.4)
      if (on) hit(row, part, u, y + 2, pad, h - 4)
    }
    write(c, row.value, x + w - 169, y + h / 2 + 12, 34, white, 138, true, 'center')
    end = x + w - 345
  } else if (kind === 'toggle') {
    const u = x + w - 122,
      v = y + h / 2 - 24
    c.fillStyle = row.on ? '#2fae90' : '#0a2731'
    c.fillRect(u, v, 98, 48)
    c.strokeStyle = row.on ? '#9dffe5' : '#5b8790'
    c.lineWidth = 3
    c.strokeRect(u, v, 98, 48)
    c.fillStyle = row.on ? '#f3fffb' : '#8fb0b5'
    c.fillRect(row.on ? u + 54 : u + 6, v + 6, 38, 36)
    end = u - 14
  } else if (row.quick) {
    const u = x + w - (row.quick.label.length > 2 ? 160 : 104)
    c.fillStyle = primary ? '#2b7f92' : '#1f6b66'
    c.fillRect(u, y + 7, x + w - u - 7, h - 14)
    write(c, row.quick.label, (u + x + w - 7) / 2, y + h / 2 + 12, 32, white, x + w - u - 22, true, 'center')
    hit(row, 'quick', u - 2, y + 2, x + w - u, h - 4)
    end = u - 14
  } else if (kind === 'link') {
    stroke(
      c,
      [
        [end - 10, y + body / 2 - 11],
        [end, y + body / 2],
        [end - 10, y + body / 2 + 11],
      ],
      primary ? '#1d5c6b' : '#69b9c1',
      4,
    )
    end -= 24
  }
  if (row.tag) {
    c.font = font(30, true)
    const t = Math.min(200, width(c, row.tag))
    write(c, row.tag, end, y + body / 2 + 11, 30, tones[row.tone] || '#d9f3f1', 200, true, 'right')
    end -= t + 16
  }
  const lines = row.words.length,
    top = y + body / 2 + 12 - lines * 16.5
  write(c, row.label, left, top, w < FULL ? 33 : 35, ink, end - left, true)
  row.words.forEach((l, i) => write(c, l, left, top + 34 + i * 33, 27, soft, end - left))
  if (still || kind === 'step') tell(row, x, y, w, h)
  else hit(row, null, x, y, row.quick ? end + 10 - x : w, h)
}
// The same few pages, always in the same order, with the open one filled in.
function paintTabs(c, tabs, hit) {
  const gap = 8,
    w = (FULL - gap * (tabs.length - 1)) / tabs.length
  tabs.forEach((tab, i) => {
    const x = EDGE + i * (w + gap)
    plate(c, x, HEAD, w, TABS, 11)
    c.fillStyle = tab.on ? chosen : '#0a2a35'
    c.fill()
    c.strokeStyle = tab.on ? '#d6f8ff' : '#2f7484'
    c.lineWidth = 2
    c.stroke()
    drawGlyph(c, tab.icon, x + w / 2, HEAD + 30, 0.86, tab.on ? dark : '#88dfe6')
    if (tab.tone === 'bad' || tab.tone === 'warn') mark(c, x + w - 26, HEAD + 25, tab.tone)
    write(c, tab.label, x + w / 2, HEAD + 75, 27, tab.on ? dark : white, w - 12, true, 'center')
    hit(tab, null, x - gap / 2, HEAD - 6, w + gap, TABS + 12)
  })
}
export function paintMenu(c, view, page, clock) {
  const { title, desc, icon, tint, foot, rows, canBack, canClose, tabs } = view,
    head = HEAD + (tabs ? TABS + 22 : 0)
  const notes = desc ? wrap(c, desc, 29, FULL - 8, 4) : [],
    top = head + notes.length * 37 + (notes.length ? 12 : 0)
  // Room for the page buttons is only set aside when there is a second page.
  let all = pages(c, rows, WIDE - top - (foot ? 74 : 26))
  if (all.length > 1) all = pages(c, rows, WIDE - top - 74)
  const many = all.length > 1,
    now = Math.min(page, all.length - 1),
    lines = all[now]
  // Every page of one menu is the same size, so the controls never jump about.
  const tallest = Math.max(...all.map((p) => (p.length ? p.at(-1).y + p.at(-1).h : 0))),
    height = Math.min(WIDE, Math.ceil(top + tallest + (many || foot ? 76 : 28))),
    rects = []
  const hit = (row, part, x, y, w, h) => rects.push({ row, part, x, y, w, h })
  // Nothing to press, but it can still be asked about.
  const tell = (row, x, y, w, h) => rects.push({ row, part: null, x, y, w, h, still: true })
  c.save()
  glass(c, WIDE, height, 34)
  let left = EDGE + 6
  if (canBack) {
    drawGlyph(c, 'back', left + 22, 66, 1.15, ice, 4.6)
    hit('back', null, 12, 14, 100, 100)
    left += 72
  }
  if (icon) {
    drawGlyph(c, icon, left + 30, 66, 1.22, tint || ice)
    left += 76
  }
  let right = WIDE - EDGE
  if (canClose) {
    drawGlyph(c, 'close', right - 22, 66, 1.05, ice, 4.6)
    hit('close', null, right - 74, 14, 102, 100)
    right -= 84
  }
  if (clock && right - left > 520) write(c, clock, right - 6, 78, 28, muted, 230, true, 'right')
  write(c, title, left, 84, 50, white, right - left - (clock && right - left > 520 ? 250 : 0), true)
  notes.forEach((l, i) => write(c, l, EDGE + 4, head + 20 + i * 37, 29, muted))
  if (tabs) paintTabs(c, tabs, hit)
  for (const line of lines)
    line.cells.forEach(({ row, wide }, i) =>
      paintRow(c, row, EDGE + i * (HALF + GAP), top + line.y, wide === 2 ? FULL : HALF, line.h, hit, tell),
    )
  if (many) {
    const y = height - 68,
      mid = WIDE / 2
    for (const [part, sign, u, on] of [
      ['earlier', 'back', mid - 250, now > 0],
      ['later', 'next', mid + 110, now < all.length - 1],
    ]) {
      c.fillStyle = on ? '#1c5a63' : '#0b2933'
      c.fillRect(u, y, 140, 56)
      drawGlyph(c, sign, u + 70, y + 28, 0.85, on ? white : '#3f6670', 4.4)
      if (on) hit(part, null, u - 6, y - 8, 152, 72)
    }
    write(c, now + 1 + ' of ' + all.length, mid, y + 38, 29, white, 200, true, 'center')
  } else if (foot) write(c, foot, EDGE + 6, height - 30, 27, muted, FULL - 12)
  c.restore()
  return { height, rects, page: now, pages: all.length }
}
// ----------------------------------------------------- the sign above the map
export const SIGN = { width: WIDE, height: 250 }
export function paintSign(c, { now, message, paused, speed, sleeping, bell, rest }) {
  const rects = [],
    { width: w, height: h } = SIGN
  c.save()
  glass(c, w, h, 24)
  let x = 40
  const chip = (icon, text, tone, bold) => {
    const color = tones[tone] || white
    drawGlyph(c, icon, x + 20, 56, 0.86, tone ? color : '#8fd3d3')
    c.font = font(34, bold)
    write(c, text, x + 48, 68, 34, color, 330, bold)
    x += 48 + width(c, text) + 30
  }
  chip(now.night ? 'moon' : 'sun', now.label.replace(' · ', ', '), '', true)
  chip('zombie', now.zombies + (now.zombies === 1 ? ' zombie' : ' zombies'))
  // Buildings held, out of the most there can be, in the right-hand corner.
  const held = now.claimed + '/' + now.most
  c.font = font(34, true)
  const corner = w - 40 - width(c, held) - 48
  drawGlyph(c, 'shelter', corner + 20, 56, 0.86, '#8fd3d3')
  write(c, held, corner + 48, 68, 34, white, 200, true)
  rects.push({ row: 'held', x: corner - 14, y: 8, w: w - corner, h: 92 })
  // The bar at the near edge has the rest. These give way if it gets crowded.
  for (const g of now.goods)
    if (['stone', 'metal'].includes(g.icon)) {
      c.font = font(34)
      if (x + 48 + width(c, String(g.n)) < corner - 16) chip(g.icon, String(g.n), g.tone)
    }
  c.fillStyle = '#2f7484'
  c.fillRect(34, 98, w - 68, 2)
  // What to look at next. Pressing it goes there.
  const color = tones[message.tone] || (message.step ? chosen : white)
  if (message.go) {
    plate(c, 30, 114, 560, 112, 13)
    c.fillStyle = message.tone ? ground(message.tone) : '#103c4c'
    c.fill()
    rects.push({ row: 'message', x: 26, y: 108, w: 568, h: 124 })
  }
  drawGlyph(c, message.icon, 74, 170, 1, color)
  let size = 31,
    lines = wrap(c, message.text, size, 450, 3, true)
  if (lines.length > 2) lines = wrap(c, message.text, (size = 27), 455, 3, true)
  const step = size + 9 - (lines.length > 2 ? 2 : 0)
  lines.forEach((l, i) =>
    write(c, l, 118, 181 - ((lines.length - 1) * step) / 2 + i * step, size, color, 466, true),
  )
  const keys = [
    ['menu', 'menu', 'Menu'],
    // Seconds while it rings. After that, tens of seconds until it can again.
    ['bell', 'bell', bell ? Math.ceil(bell / 10) + 's' : rest ? Math.ceil(rest / 100) * 10 + 's' : 'Bell'],
    ['toggle', paused ? 'play' : 'pause', paused ? 'Play' : 'Pause'],
    ['faster', 'fast', sleeping ? '30×' : speed],
  ]
  keys.forEach(([key, icon, label], i) => {
    const u = 606 + i * 99
    plate(c, u, 114, 92, 112, 11)
    c.fillStyle =
      key === 'toggle' && paused
        ? chosen
        : key !== 'bell'
          ? '#17505c'
          : bell
            ? '#6b4b1d'
            : rest
              ? '#122f38'
              : '#17505c'
    c.fill()
    const ink = key === 'toggle' && paused ? dark : key === 'bell' && rest ? muted : white
    drawGlyph(c, icon, u + 46, 154, 0.94, ink)
    write(c, label, u + 46, 211, 26, ink, 86, true, 'center')
    rects.push({ row: key, x: u - 3, y: 108, w: 99, h: 124 })
  })
  c.restore()
  return rects
}
// Everything else that needs attention, one line each, stacked over the sign.
export const FEED = { width: WIDE, row: 84, most: 3 }
export function paintFeed(c, alerts) {
  c.clearRect(0, 0, FEED.width, FEED.row * FEED.most)
  return alerts
    .map((a, i) => {
      const y = i * FEED.row
      plate(c, 5, y + 4, FEED.width - 10, FEED.row - 8, 13)
      c.fillStyle = ground(a.tone)
      c.fill()
      c.strokeStyle = tones[a.tone] || amber
      c.lineWidth = 2.5
      c.stroke()
      drawGlyph(c, a.icon, 56, y + 42, 0.95, tones[a.tone] || amber)
      write(c, a.text, 104, y + 54, 33, white, a.go ? 850 : 890, true)
      if (a.go) {
        drawGlyph(c, 'next', 982, y + 42, 0.7, white)
        return { row: a, x: 0, y, w: FEED.width, h: FEED.row }
      }
      return null
    })
    .filter(Boolean)
}
// ------------------------------------------------ the name of what you point at
export const TAG = { width: 512, height: 172 }
export function paintTag(c, p) {
  // Without a tip it is shorter, and hangs from the same bottom edge.
  const h = p.tip ? TAG.height : 128
  c.save()
  c.clearRect(0, 0, TAG.width, TAG.height)
  c.translate(0, TAG.height - h)
  glass(c, TAG.width, h, 18)
  drawGlyph(c, p.icon, 58, 64, 1.05, tones[p.tone] || p.tint)
  write(c, p.title, 104, 58, 34, white, 388, true)
  write(c, p.line + (p.rank ? ', rank ' + p.rank : ''), 104, 99, 28, tones[p.tone] || muted, 388)
  if (p.tip) write(c, p.tip, 30, 145, 27, '#cfe9ea', 456)
  c.restore()
}
// ----------------------------------------------------------- always in view
const low = { bad: 'very low', warn: 'low' }
export const BAR = { width: WIDE, height: 92 }
export function paintBar(c, items) {
  c.clearRect(0, 0, BAR.width, BAR.height)
  plate(c, 4, 4, BAR.width - 8, BAR.height - 8, 16)
  c.fillStyle = 'rgba(5,24,33,.94)'
  c.fill()
  c.strokeStyle = '#4fb9bf'
  c.lineWidth = 3
  c.stroke()
  const w = (BAR.width - 24) / items.length
  return items.map((g, i) => {
    const x = 12 + i * w,
      color = tones[g.tone] || white
    if (uneasy(g.tone)) {
      c.fillStyle = g.tone === 'bad' ? '#52241c' : '#3f2e17'
      c.fillRect(x + 3, 9, w - 6, BAR.height - 18)
    }
    drawGlyph(c, g.icon, x + 34, 46, 0.98, g.tone ? color : '#8fd3d3')
    write(c, String(g.n), x + 66, low[g.tone] ? 47 : 59, 38, color, w - 74, true)
    if (low[g.tone]) write(c, low[g.tone], x + 66, 75, 26, color, w - 70)
    return { row: g, part: null, x, y: 0, w, h: BAR.height }
  })
}
// A look at the wrist: the few numbers worth knowing without opening anything.
export const GLANCE = { width: 640, height: 430 }
export function paintGlance(c, rows, alert) {
  c.save()
  glass(c, GLANCE.width, GLANCE.height, 22)
  rows.forEach((r, i) => {
    const x = 34 + (i % 2) * 296,
      y = 24 + Math.floor(i / 2) * 98,
      color = tones[r.tone] || white
    drawGlyph(c, r.icon, x + 26, y + 46, 1.02, r.tone ? color : '#8fd3d3')
    write(c, r.label + (low[r.tone] ? ', ' + low[r.tone] : ''), x + 62, y + 32, 27, muted, 224)
    write(c, r.text, x + 62, y + 74, 37, color, 224, true)
  })
  c.fillStyle = alert ? ground(alert.tone) : '#0d3340'
  c.fillRect(24, 326, GLANCE.width - 48, 80)
  drawGlyph(c, alert ? alert.icon : 'check', 60, 366, 0.95, tones[alert?.tone || 'good'])
  const lines = wrap(c, alert ? alert.text : 'Nothing needs you right now', 28, 500, 2, true)
  lines.forEach((l, i) => write(c, l, 96, 376 + (i - (lines.length - 1) / 2) * 33, 28, white, 510, true))
  c.restore()
}
// What something is, beside whatever is being pointed at.
export const TIP = { width: 640, height: 172 }
export function paintTip(c, text) {
  const lines = wrap(c, text, 29, TIP.width - 56, 4),
    h = lines.length * 36 + 30
  c.save()
  c.clearRect(0, 0, TIP.width, TIP.height)
  plate(c, 3, 3, TIP.width - 6, h - 6, 12)
  c.fillStyle = '#e4f7f8'
  c.fill()
  lines.forEach((l, i) => write(c, l, 28, 45 + i * 36, 29, '#08252d', TIP.width - 52))
  c.restore()
  return h
}
export function paintWatch(c, now, alert) {
  c.fillStyle = '#061820'
  c.fillRect(0, 0, 256, 256)
  if (!now) {
    drawGlyph(c, 'map', 128, 118, 3, ice)
    return write(c, 'Alderwick', 128, 222, 34, ice, 240, true, 'center')
  }
  const [day, time] = now.label.split(' · ')
  write(c, day, 20, 46, 32, now.night ? '#a9c1ff' : ice, 150, true)
  drawGlyph(c, now.night ? 'moon' : 'sun', 218, 36, 0.86, now.night ? '#a9c1ff' : '#ffe9a8')
  write(c, time, 128, 126, 82, white, 240, true, 'center')
  if (alert) {
    c.fillStyle = alert.tone === 'bad' ? '#7a2c20' : '#6b4b1d'
    c.fillRect(0, 154, 256, 102)
    drawGlyph(c, alert.icon, 40, 205, 1.05, white)
    wrap(c, alert.text, 25, 172, 3, true).forEach((l, i, all) =>
      write(c, l, 76, 214 - (all.length - 1) * 14 + i * 29, 25, white, 176, true),
    )
    return
  }
  ;[
    ['people', now.people, ''],
    ['food', now.goods[3].n, now.goods[3].tone],
    ['water', now.goods[4].n, now.goods[4].tone],
  ].forEach(([icon, n, tone], i) => {
    const x = 44 + i * 84,
      color = tones[tone] || white
    drawGlyph(c, icon, x, 178, 0.86, tone ? color : '#8fd3d3')
    write(c, String(n), x, 232, 34, color, 80, true, 'center')
  })
}

// The plate behind the switch beside the sign. The lever itself is solid.
export const SWITCH = { width: 176, height: SIGN.height }
export function paintSwitch(c, around) {
  const { width: w, height: h } = SWITCH
  c.save()
  c.clearRect(0, 0, w, h)
  glass(c, w, h, 24)
  for (const [kind, label, y] of [
    ['room', 'AR', 50],
    ['hell', 'VR', h - 24],
  ])
    write(c, label, w / 2, y, 36, around === kind ? chosen : muted, 120, true, 'center')
  plate(c, w / 2 - 21, 66, 42, h - 132, 21)
  c.fillStyle = '#04141c'
  c.fill()
  c.restore()
  return [{ row: 'world', x: 0, y: 0, w, h }]
}
