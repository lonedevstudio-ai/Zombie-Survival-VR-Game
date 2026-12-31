// Tips on the page: hold a mouse over anything, or reach it with the keyboard,
// and a line says what it is. One box is used for all of them.
import { control, explain } from './tips.mjs'

const WAIT = 550
// The thing under the pointer and what there is to say about it.
function find(from) {
  const node = from?.closest?.('button, [data-tip], .chip, .row')
  if (!node) return null
  const chip = node.classList.contains('chip'),
    holder = node.closest('.row')
  let text = node.dataset.tip || control(node.id)
  if (!text && chip) text = explain(holder?.row?.items[[...holder.children].indexOf(node)])
  else if (!text && holder?.row) {
    const part = ['quick', 'less', 'more'].find((k) => node.classList.contains(k)) ?? null
    text = explain(holder.row, part)
  }
  return text ? { node, text } : null
}
export function hoverTips() {
  const box = document.createElement('div')
  box.id = 'tip'
  box.setAttribute('role', 'tooltip')
  box.hidden = true
  document.body.append(box)
  let on = null,
    timer = 0
  function hide() {
    clearTimeout(timer)
    on?.removeAttribute('aria-describedby')
    on = null
    box.hidden = true
  }
  function show({ node, text }) {
    if (!node.isConnected) return hide()
    box.textContent = text
    box.hidden = false
    node.setAttribute('aria-describedby', 'tip')
    const r = node.getBoundingClientRect(),
      w = box.offsetWidth,
      h = box.offsetHeight,
      // Under it, or over it at the bottom of the screen. Never on top of it.
      y = r.bottom + 7 + h < innerHeight - 4 ? r.bottom + 7 : r.top - 7 - h
    box.style.left = Math.max(6, Math.min(innerWidth - w - 6, r.left + r.width / 2 - w / 2)) + 'px'
    box.style.top = Math.max(4, y) + 'px'
  }
  function over(target, wait) {
    const found = find(target)
    if (found && found.node === on) return
    hide()
    if (!found) return
    on = found.node
    timer = setTimeout(show, wait, found)
  }
  document.addEventListener('pointerover', (e) => e.pointerType === 'mouse' && over(e.target, WAIT))
  document.addEventListener('focusin', (e) => {
    if (e.target.matches?.(':focus-visible')) over(e.target, WAIT)
  })
  for (const name of ['focusout', 'pointerdown', 'keydown']) document.addEventListener(name, hide)
  document.addEventListener('scroll', hide, true)
}
