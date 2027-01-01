// Draw a menu on the page. Rows are patched in place while the simulation runs,
// so a button never disappears from under a finger or loses keyboard focus, and
// one that moves down the page takes its own button along.
import { svgGlyph } from './glyphs.mjs'
import { press, spans, visible } from './rows.mjs'
import { explain } from './tips.mjs'

const make = (tag, name, ...children) => {
  const node = document.createElement(tag)
  if (name) node.className = name
  node.append(...children.filter(Boolean))
  return node
}
const text = (node, value) => {
  if (node && node.textContent !== value) node.textContent = value
}
const attribute = (node, key, value) => {
  if (node.getAttribute(key) !== String(value)) node.setAttribute(key, value)
}
// Two rows with the same shape can share DOM nodes. Only words and numbers differ.
const shape = (r) =>
  [
    r.kind,
    r.icon,
    r.tint,
    !!r.sub,
    !!r.tag,
    r.fill !== undefined,
    !!r.quick,
    r.options?.length,
    r.items?.map((i) => i.icon).join(),
  ].join('|')

// What makes it the same row as before, whatever its numbers say by now.
const same = (r) => r.kind + '/' + (r.kind === 'note' ? '' : r.label)
// Whether the player is finding their way about with keys. Then the focus is theirs
// to see, and a new page has to put it somewhere useful.
let keys = false
if (typeof document !== 'undefined') {
  document.addEventListener('keydown', () => (keys = true), true)
  document.addEventListener('pointerdown', () => (keys = false), true)
}
export const byKeys = () => keys

function build(row, used) {
  const words = make('span', 'words', make('b'), row.sub && make('small'))
  const icon = row.icon && svgGlyph(row.icon, row.tint)
  const button = (name, label, part) => {
    const b = make('button', name)
    b.type = 'button'
    b.onclick = () => used(node, part)
    text(b, label)
    return b
  }
  let node
  if (row.kind === 'head') node = make('h2')
  else if (row.kind === 'note') node = make('p')
  else if (row.kind === 'chips')
    node = make('div', '', ...row.items.map((i) => make('span', 'chip', svgGlyph(i.icon), make('span'))))
  else if (row.kind === 'stat') node = make('div', '', icon, words, row.tag && make('em'))
  else if (row.kind === 'step') {
    node = make(
      'div',
      '',
      icon,
      words,
      make('span', 'dial', button('less', '−', 'less'), make('output'), button('more', '+', 'more')),
    )
    node.setAttribute('role', 'group')
  } else if (row.kind === 'pick') {
    node = make(
      'div',
      '',
      words,
      make('span', 'choices', ...row.options.map((o, i) => button('', o.text, i))),
    )
    node.setAttribute('role', 'group')
  } else {
    const main = make(
      'button',
      'main',
      icon,
      words,
      row.tag && make('em'),
      row.kind === 'toggle' && make('i', 'switch'),
    )
    main.type = 'button'
    main.onclick = () => used(node)
    node = row.quick ? make('div', '', main, button('quick', row.quick.label, 'quick')) : main
  }
  if (row.fill !== undefined) node.prepend(make('i', 'fill'))
  node.dataset.shape = shape(row)
  node.dataset.same = same(row)
  return node
}
function patch(node, row, span) {
  node.row = row
  const name = [
    'row',
    row.kind,
    row.style,
    row.tone,
    row.off && 'off',
    row.quick && 'split',
    row.kind === 'pick' && row.sub && row.options.map((o) => o.text).join('').length > 19 && 'stack',
    row.fill !== undefined && 'filled',
    span === 1 && 'half',
  ]
  node.className = name.filter(Boolean).join(' ')
  if (row.kind === 'head' || row.kind === 'note') return text(node, row.label)
  if (row.kind === 'chips') {
    row.items.forEach((item, i) => {
      const chip = node.children[i]
      chip.className = 'chip ' + (item.tone || '')
      text(chip.lastChild, item.text)
    })
    return
  }
  text(node.querySelector('.words b'), row.label)
  text(node.querySelector('.words small'), row.sub)
  if (row.tag) text(node.querySelector('em'), row.tag)
  if (row.fill !== undefined)
    node.querySelector('.fill').style.width = Math.round(Math.min(1, Math.max(0, row.fill)) * 1000) / 10 + '%'
  if (row.kind === 'toggle') {
    attribute(node, 'role', 'switch')
    attribute(node, 'aria-checked', row.on)
  } else if (row.kind === 'step') {
    attribute(node, 'aria-label', row.label + ', ' + row.value)
    const [less, more] = node.querySelectorAll('.dial button')
    less.disabled = !row.less
    more.disabled = !row.more
    attribute(less, 'aria-label', 'Lower ' + row.label)
    attribute(more, 'aria-label', 'Raise ' + row.label)
    text(node.querySelector('output'), row.value)
  } else if (row.kind === 'pick') {
    attribute(node, 'aria-label', row.label)
    node.querySelectorAll('.choices button').forEach((b, i) => {
      attribute(b, 'aria-pressed', row.options[i].on)
      text(b, row.options[i].text)
    })
  }
  if (row.quick) {
    const b = node.querySelector('.quick')
    text(b, row.quick.label)
    attribute(b, 'aria-label', (row.quick.name || row.quick.label) + ', ' + row.label)
  }
}

export function pagePanel(page, { back, close, used }) {
  const $ = (id) => page.querySelector('#' + id)
  const list = $('rows'),
    scroll = $('scroll'),
    spoken = make('div', 'unseen'),
    places = new Map(),
    chosen = new Map()
  let shown = [],
    last = '',
    current = '',
    // Where the focus was before the menu came up.
    from = null
  spoken.setAttribute('role', 'status')
  page.append(spoken)
  $('back').onclick = back
  $('close').onclick = close
  const click = (node, part) => {
    chosen.set(current, same(node.row))
    if (press(node.row, part)) used?.(node.row, part)
  }
  const ready = (node) =>
    node?.matches('button:not(:disabled)') ? node : node?.querySelector('button:not(:disabled)')
  // A new page. With keys, the focus goes to whatever was chosen here last time, or
  // to the first thing to press. Otherwise it waits on the title, out of sight.
  function settle(opening, returning, title) {
    if (!keys) return $('heading').focus({ preventScroll: true })
    const rows = [...list.children],
      again = returning && rows.find((n) => n.dataset.same === chosen.get(current) && ready(n))
    ;(ready(again || rows.find(ready)) || [$('back'), $('close')].find((b) => !b.hidden))?.focus()
    if (!opening) text(spoken, title)
  }
  // The arrow keys go to whatever is nearest that way.
  function move(key) {
    if (page.hidden) return false
    const now = document.activeElement,
      here = page.contains(now) && now.matches('button, a') ? now.getBoundingClientRect() : null,
      all = [...page.querySelectorAll('button:not(:disabled), a[href]')].filter((b) => b.offsetParent)
    if (!here) {
      ;(ready([...list.children].find(ready)) || all[0])?.focus()
      return true
    }
    const down = key === 'ArrowDown' || key === 'ArrowUp',
      on = key === 'ArrowDown' || key === 'ArrowRight'
    let best = Infinity,
      next = null
    for (const b of all) {
      const r = b.getBoundingClientRect(),
        gap = down
          ? on
            ? r.top - here.bottom
            : here.top - r.bottom
          : on
            ? r.left - here.right
            : here.left - r.right,
        // Across the way it is going. Left and right stay on the same line.
        off = down
          ? Math.max(0, r.left - here.right, here.left - r.right) + Math.abs(r.left - here.left) * 0.2
          : Math.max(0, r.top - here.bottom + 4, here.top + 4 - r.bottom) * 1e3
      if (b === now || gap < -6 || off > 9e2) continue
      if (gap + off < best) {
        best = gap + off
        next = b
      }
    }
    next?.focus()
    return true
  }
  function draw(screen) {
    const opening = page.hidden && !!screen,
      inside = page.contains(document.activeElement)
    page.hidden = !screen
    if (!screen) {
      last = current = ''
      if (inside && keys && from?.isConnected && from.offsetParent) from.focus()
      return
    }
    if (opening) from = document.activeElement
    const {
      id,
      name = '',
      title,
      desc = '',
      rows,
      foot = '',
      icon,
      tint,
      canBack,
      canClose,
      link,
      tabs,
    } = screen
    if (id !== current) {
      // Coming back to a long list returns to the same place in it.
      if (current) places.set(current, scroll.scrollTop)
      current = id
      last = ''
      page.className = name
    }
    const turned = !last
    const key = JSON.stringify([
      title,
      desc,
      foot,
      icon,
      tint,
      canBack,
      canClose,
      link,
      tabs?.map((t) => [t.on, t.tone]),
      visible(rows),
    ])
    const fresh = !last
    if (key === last) {
      shown = tabs || []
      // Handlers close over the latest state even when the words are unchanged.
      rows.forEach((r, i) => (list.children[i].row = r))
      return
    }
    last = key
    text($('heading'), title)
    text($('details'), desc)
    text($('foot'), foot)
    $('back').hidden = !canBack
    $('close').hidden = !canClose
    $('manual').hidden = !link
    const bar = $('tabs')
    bar.hidden = !tabs
    if (tabs && bar.children.length !== tabs.length)
      bar.replaceChildren(
        ...tabs.map((tab, i) => {
          const b = make('button', '', svgGlyph(tab.icon), make('span', '', tab.label))
          b.type = 'button'
          b.onclick = () => {
            used?.(shown[i])
            shown[i].fn()
          }
          return b
        }),
      )
    shown = tabs || []
    shown.forEach((tab, i) => {
      const b = bar.children[i]
      attribute(b, 'aria-current', tab.on ? 'page' : 'false')
      attribute(b, 'data-tip', explain(tab))
      const tone = tab.tone === 'bad' || tab.tone === 'warn' ? tab.tone : ''
      if (b.className !== tone) b.className = tone
      attribute(b, 'aria-label', tab.label + (tone ? ', needs attention' : ''))
    })
    const mark = $('mark')
    if (mark.dataset.icon !== (icon || '') + (tint || '')) {
      mark.dataset.icon = (icon || '') + (tint || '')
      mark.replaceChildren(...(icon ? [svgGlyph(icon, tint)] : []))
    }
    const wide = spans(rows),
      focus = list.contains(document.activeElement) ? document.activeElement : null,
      line = focus ? [...list.children].findIndex((n) => n.contains(focus)) : -1,
      old = turned ? [] : [...list.children],
      next = rows.map((row, i) => {
        // The button that was this row before, wherever it was. Failing that, the one
        // in its place, if nothing else wants it.
        const fits = (n) => n && n.dataset.shape === shape(row),
          k = old.findIndex((n) => fits(n) && n.dataset.same === same(row)),
          at = k >= 0 ? k : fits(old[i]) && !rows.some((r) => same(r) === old[i].dataset.same) ? i : -1,
          node = at >= 0 ? old[at] : build(row, click)
        if (at >= 0) old[at] = null
        node.dataset.same = same(row)
        patch(node, row, wide[i])
        return node
      })
    for (const n of [...list.children]) if (!next.includes(n)) n.remove()
    next.forEach((n, i) => list.children[i] !== n && list.insertBefore(n, list.children[i] || null))
    if (fresh) scroll.scrollTop = screen.returning ? places.get(id) || 0 : 0
    if (turned) settle(opening, screen.returning, title)
    else if (focus && document.activeElement !== focus)
      (focus.isConnected && !focus.disabled
        ? focus
        : ready(next.slice(0, line + 1).findLast(ready) || next.find(ready)) || $('heading')
      ).focus({ preventScroll: true })
  }
  return { draw, move }
}
