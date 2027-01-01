// The real page in a real browser: a phone, a computer, the keyboard, saved
// games, and the plain 2D map for browsers without 3D graphics.
const { chromium } = require('playwright'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path')
const base = path.resolve(__dirname, '../..'),
  game = process.env.GAME_FILE || path.join(base, 'index.html'),
  book = process.env.GAME_FILE
    ? path.join(path.dirname(game), 'handbook.html')
    : path.join(base, 'handbook.html')
async function open(browser, options, before) {
  const context = await browser.newContext(options),
    p = await context.newPage()
  p.errors = []
  p.on('pageerror', (e) => p.errors.push(String(e.stack || e)))
  p.on('console', (m) => m.type() === 'error' && p.errors.push(m.text()))
  await p.route('http://game.test/**', (r) =>
    r.fulfill({ path: r.request().url().includes('handbook') ? book : game, contentType: 'text/html' }),
  )
  await p.addInitScript(() => {
    // What a save holds, opened by the browser itself and not by the game.
    window.openSave = async (k) => {
      const text = localStorage.getItem(k)
      if (!text?.startsWith('z1:')) return JSON.parse(text)
      const bytes = Uint8Array.from(atob(text.slice(text.indexOf(':', 3) + 1)), (c) => c.charCodeAt(0)),
        stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
      return JSON.parse(await new Response(stream).text())
    }
    const Old = window.Worker
    window.Worker = class extends Old {
      constructor(...a) {
        super(...a)
        this.addEventListener('message', ({ data: d }) => {
          if (d.tick !== undefined) window.tick = d.tick
          if (d.s) window.state = d.s
        })
      }
    }
  })
  if (before) await p.addInitScript(before)
  await p.goto('http://game.test/')
  // Everything below uses the words a player sees.
  const rows = p.locator('#rows .row')
  Object.assign(p, {
    press: (t) => p.locator('#rows button').filter({ hasText: t }).first().click({ timeout: 15000 }),
    row: (t) => rows.filter({ hasText: t }).first(),
    tab: (t) => p.locator('#tabs button', { hasText: t }).click(),
    raise: (t) => rows.filter({ hasText: t }).first().locator('.dial button').last().click(),
    lower: (t) => rows.filter({ hasText: t }).first().locator('.dial button').first().click(),
    choose: (t, o) => rows.filter({ hasText: t }).first().locator('.choices button', { hasText: o }).click(),
    back: () => p.click('#back'),
    title: () => p.textContent('#heading'),
    text: () => p.locator('#page').innerText(),
    slot: (n = 1) => p.evaluate((n) => openSave('alderwick-v4-' + n), n),
    edit: (fn, n = 1) =>
      p.evaluate(
        async ([code, n]) => {
          const k = 'alderwick-v4-' + n,
            v = await openSave(k)
          new Function('v', code)(v)
          v.time++
          localStorage[k] = JSON.stringify(v)
        },
        [fn, n],
      ),
    started: () => p.waitForFunction(() => window.state),
    quit: async () => {
      if ((await p.locator('#page').isHidden()) || (await p.title()) !== 'Paused') {
        if (await p.locator('#page').isVisible()) await p.click('#close')
        await p.click('#settings')
      }
      await p.press('Save and quit')
      await p.waitForSelector('#page.home')
      await p.evaluate(() => (window.state = undefined))
    },
  })
  return p
}
// Nothing may be cut off, covered or too small to press.
async function tidy(p, name) {
  const found = await p.evaluate(() => {
    const out = [],
      seen = (e) => e.offsetParent && getComputedStyle(e).visibility !== 'hidden'
    if (document.body.scrollWidth > innerWidth) out.push('page wider than the screen')
    const panel = document.querySelector('#page'),
      scroll = document.querySelector('#scroll').getBoundingClientRect()
    for (const b of document.querySelectorAll('button')) {
      if (!seen(b) || b.disabled) continue
      const r = b.getBoundingClientRect(),
        name = (b.textContent || b.getAttribute('aria-label')).slice(0, 30)
      if (r.height < 38 || r.width < 38)
        out.push(name + ' is ' + Math.round(r.width) + ' by ' + Math.round(r.height))
      if (!name.trim()) out.push('a button has no name')
      if (r.left < -1 || r.right > innerWidth + 1) out.push(name + ' runs off the side')
      const x = r.left + r.width / 2,
        y = r.top + r.height / 2
      if (panel.contains(b) && b.closest('#scroll') && (y < scroll.top || y > scroll.bottom)) continue
      if (y < 0 || y > innerHeight) {
        out.push(name + ' is off the screen')
        continue
      }
      const top = document.elementFromPoint(x, y)
      if (!b.contains(top)) out.push(name + ' is covered by ' + (top?.id || top?.className || top?.tagName))
    }
    for (const e of document.querySelectorAll('#rows .words b, #heading'))
      if (seen(e) && e.scrollWidth > e.clientWidth + 2) out.push('"' + e.textContent + '" is cut off')
    return out
  })
  assert.deepEqual(found, [], name)
}
// Put up a row of walls in the open field, swap one for a gate, and take some away.
async function field(p, touch) {
  await p.evaluate(() => document.activeElement?.blur())
  if (await p.locator('#page').isVisible()) await p.click('#close')
  await p.click('#base')
  await p.tab('Buildings')
  await p.press(/^Open field/)
  await tidy(p, 'open field')
  await p.press('Wall')
  // Let the map finish sliding over to it.
  await p.waitForTimeout(900)
  const box = await p.evaluate(() => {
      const v = document.querySelector('#view').getBoundingClientRect(),
        a = document.querySelector('#page').getBoundingClientRect(),
        wide = a.width > v.width * 0.8
      return { x: v.left, y: v.top, w: wide ? v.width : a.left - v.left, h: wide ? a.top - v.top : v.height }
    }),
    at = (u, v) => [box.x + box.w * u, box.y + box.h * v],
    finger = touch && (await p.context().newCDPSession(p)),
    send = (type, list) =>
      finger.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: list.map(([x, y], id) => ({ x, y, id })),
      }),
    draw = async (...list) => {
      if (touch) {
        await send('touchStart', [list[0]])
        for (const q of list.slice(1)) await send('touchMove', [q])
        await p.waitForTimeout(120)
        await send('touchEnd', [])
      } else {
        await p.mouse.move(...list[0])
        await p.mouse.down()
        for (const q of list.slice(1)) await p.mouse.move(...q, { steps: 5 })
        if (list[1]) assert.match(await p.locator('#label').innerText(), /\d walls\s+\d+ wood/)
        await p.mouse.up()
      }
    },
    count = () => p.evaluate(() => Object.keys(state.field.pieces).length),
    more = (n) => p.waitForFunction((n) => Object.keys(state.field.pieces).length > n, n, { timeout: 8000 })
  const none = await count()
  await draw(at(0.3, 0.55), at(0.45, 0.555), at(0.62, 0.56))
  await more(none + 2)
  const some = await count()
  // One press, one piece.
  await draw(at(0.45, 0.75))
  await more(some)
  assert.equal(await count(), some + 1)
  if (touch) {
    // A second finger moves the map instead, and leaves nothing behind.
    await send('touchStart', [at(0.4, 0.5)])
    await send('touchStart', [at(0.4, 0.5), at(0.6, 0.5)])
    await send('touchMove', [at(0.35, 0.5), at(0.7, 0.5)])
    await send('touchEnd', [])
    await p.waitForTimeout(400)
    assert.equal(await count(), some + 1, 'two fingers only move the map')
  }
  await p.press('Gate')
  await tidy(p, 'a gate in hand')
  await p.press('Gate')
  assert.equal(await p.locator('#rows .primary').count(), 0, 'put away again')
  await p.press('Clear every plan')
  await p.waitForFunction(() => !Object.values(state.field.pieces).some((v) => !v.done))
  await p.click('#close')
  await p.click('#home')
}
// Walls of their own in the open field, and a house nobody has walled in yet. None of
// them is the main settlement until the player says so.
const unsettled = `
  const walls = []
  for (let i = 9; i < 16; i++) walls.push('h' + i + ',2', 'h' + i + ',7')
  for (let j = 2; j < 7; j++) walls.push('v9,' + j, 'v16,' + j)
  for (const k of walls) v.s.field.pieces[k] = { kind: k === 'h12,2' ? 'gate' : 'wall', tier: 1, hp: 80, done: true }
  v.s.field.rev++
  v.s.hub = -1
  Object.assign(v.s.sites[5], { owned: true, looted: true, threat: 0 })`
async function settle(p, touch) {
  await p.waitForFunction(() => window.state?.yards?.some((v) => v.field))
  await p.waitForTimeout(600)
  assert.equal(await p.evaluate(() => state.hub), -1, 'nobody chooses but the player')
  assert.match(await p.locator('#hint').innerText(), /Choose your main settlement/)
  await p.click('#base')
  assert.match(await p.text(), /Main settlement\s+Not chosen yet/)
  await p.tab('Buildings')
  await tidy(p, 'buildings')
  await p.press('Choose main settlement')
  await p.waitForTimeout(900)
  assert.equal(await p.title(), 'Choose main settlement')
  await tidy(p, 'choosing the main settlement')
  assert.match(await p.text(), /Open field\s+Your walls are closed/)
  if (touch) await p.press(/^Open field/)
  else {
    // Wherever it is in the picture, its name comes up beside the mouse.
    const box = await p.evaluate(() => {
      const v = document.querySelector('#view').getBoundingClientRect(),
        a = document.querySelector('#page').getBoundingClientRect()
      return { x: v.left, y: v.top, w: a.left - v.left, h: v.height }
    })
    let found = false
    for (let j = 1; j < 16 && !found; j++)
      for (let i = 1; i < 16 && !found; i++) {
        await p.mouse.move(box.x + (box.w * i) / 16, box.y + (box.h * j) / 16)
        await p.waitForTimeout(25)
        const label = p.locator('#label')
        found = (await label.isVisible()) && /Open field\s+Make it the main/.test(await label.innerText())
      }
    assert(found, 'the walls in the open field can be pressed on the map')
    await p.mouse.down()
    await p.mouse.up()
  }
  await p.waitForFunction(() => state.hub >= 0 && state.sites[state.hub].camp)
  await p.waitForFunction(() =>
    /Camp \d+\s+This is the main settlement/.test(document.querySelector('#page').innerText),
  )
  // And back to a house in the village, from the list.
  await p.press('No walls yet')
  await p.waitForFunction(() => state.hub === 5)
  await p.tab('Buildings')
  await p.press('Change main settlement')
  await p.press(/^Camp/)
  await p.waitForFunction(() => state.sites[state.hub].camp)
  await p.tab('Home')
  await p.press(/^Main settlement/)
  await tidy(p, 'the main settlement')
  await p.press('Change main settlement')
  assert.equal(await p.title(), 'Choose main settlement')
  await p.click('#close')
}
;(async () => {
  let launch = {}
  if (process.env.TEST_CHROMIUM === 'server') {
    const chrome = require('@sparticuz/chromium')
    launch = { executablePath: await chrome.executablePath(), args: chrome.args }
  }
  const browser = await chromium.launch(launch)
  try {
    const phone = { viewport: { width: 390, height: 844 }, hasTouch: true }
    let p = await open(browser, phone)
    await p.goto('http://game.test/handbook.html')
    assert.equal(await p.locator('section[id^="facility-"]').count(), 13)
    assert.equal(await p.locator('#stores article').count(), 66)
    assert.equal(await p.locator('[id^="tech-"] article').count(), 52)
    await p.fill('input', 'suppression')
    assert((await p.locator('article:visible').count()) > 0)
    await p.selectOption('select', 'facility-2')
    assert(await p.locator('#facility-2 h2').isVisible())
    assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth))
    console.log('Handbook on a phone')

    // ------------------------------------------------------- settings on a phone
    await p.goto('http://game.test/')
    await tidy(p, 'title')
    assert.equal(await p.locator('#rows button', { hasText: 'Continue' }).count(), 0)
    await p.press('Options')
    await tidy(p, 'options')
    await p.press('Zombie strength')
    await p.raise('Speed each day')
    await p.raise('Health at most')
    await p.raise('Damage each day')
    await p.lower('Damage each day')
    await tidy(p, 'zombie strength')
    await p.back()
    await p.press('Families')
    await p.raise('Happiness needed')
    await p.raise('Growing up')
    await tidy(p, 'families')
    await p.back()
    await p.back()
    await p.press('New game')
    await tidy(p, 'new game')
    await p.press('Easy')
    await p.started()
    await tidy(p, 'playing')
    await p.click('#settings')
    await p.press('Options')
    await p.press('Zombie strength')
    assert.match(await p.text(), /\+4%/)
    assert.match(await p.text(), /\+125%/)
    const stopped = await p.evaluate(() => window.tick)
    await p.waitForTimeout(500)
    assert.equal(await p.evaluate(() => window.tick), stopped, 'time stops in the menus')
    await p.back()
    await p.press('Families')
    assert.match(await p.text(), /1\.5×/)
    await p.quit()
    let v = await p.slot()
    assert.equal(v.s.settings.family.happiness, 70)
    assert.equal(v.s.settings.evolution.speed[0], 4)
    assert.equal(v.s.settings.evolution.damage[0], 5)
    console.log('Settings go both ways, carry into a game, and are saved with it')

    // --------------------------------------------------- continue, dawn and sleep
    await p.edit('v.tick = 10190')
    await p.reload()
    await p.press('Continue')
    await p.waitForFunction(() => window.state?.evolution.days === 1)
    await p.click('#base')
    assert.equal(await p.title(), 'Settlement')
    await tidy(p, 'settlement')
    await p.press('Outbreak')
    assert.match(await p.text(), /×1\.04/)
    await tidy(p, 'outbreak')
    await p.back()
    await p.press('Families')
    await p.press('Homes')
    assert.match(await p.text(), /Take over a building first/)
    await p.back()
    await p.back()
    assert.equal(await p.title(), 'Settlement')
    await p.click('#close')
    assert(await p.locator('#page').isHidden())
    await p.quit()
    await p.edit('v.tick = 6000')
    await p.press('Load game')
    await p.press('Slot 1')
    await p.press('Load game')
    await p.waitForFunction(() => window.state && window.tick > 6000 && window.tick < 7200)
    await p.click('#settings')
    await p.press('Sleep until dawn')
    await p.waitForFunction(() => window.state.sleeping)
    await p.click('#settings')
    await p.press('Wake up')
    await p.waitForFunction(() => !window.state.sleeping)
    console.log('Continue, dawn, sleep and wake')

    // --------------------------------------------- a real building, start to finish
    await p.click('#base')
    await p.press('Search')
    assert.match(await p.title(), /./)
    const chapel = await p.evaluate(() => window.state.cache)
    await tidy(p, 'building')
    await p.press('Scavenge')
    await p.waitForFunction(
      (i) => state.jobs.some((j) => j?.id === i && j.op === 'scavenge') || state.sites[i].looted,
      chapel,
    )
    // The same button is still there while the work ticks along beneath it.
    await p.evaluate(() => (window.kept = document.querySelector('#rows button')))
    await p.waitForTimeout(1500)
    assert(await p.evaluate(() => document.contains(window.kept)), 'live menus keep their buttons')
    assert((await p.locator('#rows .fill').count()) > 0, 'progress is shown')
    await p.click('#close')
    await p.quit()
    console.log('A building can be searched and watched')

    // ------------------------------------------------------------- 2D fallback
    v = await p.slot()
    const flat = await open(browser, { ...phone, storageState: await p.context().storageState() }, () => {
      const original = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        return kind === 'webgl2' ? null : original.call(this, kind, ...args)
      }
    })
    assert.equal(await flat.locator('#enter').innerText(), '2D map')
    await flat.press('Continue')
    await flat.waitForFunction((t) => window.tick > t, v.tick)
    assert.equal(await flat.evaluate(() => state.settings.evolution.speed[0]), 4)
    await flat.waitForFunction(() => {
      const canvas = document.querySelector('#view canvas')
      return canvas.getContext('2d').getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data[3] > 0
    })
    await flat.click('#base')
    await flat.tab('Routes')
    await tidy(flat, '2D map')
    // The open field, with one finger. It draws a row, and is let go of with two.
    await field(flat, true)
    await flat.quit()
    await flat.edit(unsettled)
    await flat.reload()
    await flat.press('Continue')
    await settle(flat, true)
    assert.deepEqual(flat.errors, [])
    await flat.context().close()
    console.log('The 2D map opens the same saved game')
    assert.deepEqual(p.errors, [])

    // ---------------------------------------------------- copies, and full slots
    const c = await open(browser, {
      viewport: { width: 1280, height: 760 },
      acceptDownloads: true,
      storageState: await p.context().storageState(),
    })
    await p.context().close()
    await c.press('Load game')
    await c.press('Slot 1')
    const [download] = await Promise.all([c.waitForEvent('download'), c.press('Save a copy')])
    assert.match(download.suggestedFilename(), /^alderwick easy day \d+ \d\d \d\d\.json$/)
    const copy = await download.path(),
      bring = async (file) => c.setInputFiles('#file', file)
    await c.back()
    for (let n = 2; n <= 5; n++) {
      await bring({ name: 'copy.json', mimeType: 'application/json', buffer: fs.readFileSync(copy) })
      await c.row('Slot ' + n).waitFor()
    }
    assert.deepEqual((await c.slot(4)).s, (await c.slot(1)).s)
    await bring({ name: 'copy.json', mimeType: 'application/json', buffer: fs.readFileSync(copy) })
    const told = (words) => c.locator('#notice', { hasText: words }).waitFor({ timeout: 5000 })
    await told('full')
    await bring({ name: 'holiday.json', mimeType: 'application/json', buffer: Buffer.from('{"beach":true}') })
    await told('not an Alderwick save')
    await c.back()
    await c.press('New game')
    assert.match(await c.text(), /All five save slots are full/)
    await c.press('Manage saved games')
    await c.press('Slot 5')
    await c.press('Delete game')
    await c.press('Keep it')
    assert(await c.slot(5), 'nothing is deleted by accident')
    await c.press('Delete game')
    await c.press('Delete it')
    assert.equal(await c.slot(5), null)
    // The village packs a save by itself. One that has been damaged says so.
    await c.press('Keep it').catch(() => {})
    await c.reload()
    await c.press('Load game')
    await c.press('Slot 2')
    await c.press('Load game')
    await c.started()
    await c.waitForFunction(() => localStorage['alderwick-v4-2'].startsWith('z1:'))
    const size = await c.evaluate(async () => [
      localStorage['alderwick-v4-2'].length,
      JSON.stringify(await openSave('alderwick-v4-2')).length,
    ])
    assert(size[0] < size[1] * 0.45, size + ' letters')
    // The same game open twice would be saved by both.
    const twin = await c.context().newPage()
    await twin.route('http://game.test/**', (r) => r.fulfill({ path: game, contentType: 'text/html' }))
    await twin.goto('http://game.test/')
    await twin.evaluate(() => (localStorage['alderwick-v4-2'] = localStorage['alderwick-v4-1']))
    await told('open in another window')
    assert.match(await c.textContent('#toggle'), /Resume/)
    await twin.close()
    await c.reload()
    await c.evaluate(
      () => (localStorage['alderwick-v4-2'] = 'z1:5:' + localStorage['alderwick-v4-2'].slice(40)),
    )
    await c.reload()
    await c.press('Load game')
    await c.press('Damaged game')
    assert.match(await c.text(), /cannot be opened/)
    await c.press('Delete game')
    await c.press('Delete it')
    assert.equal(await c.slot(2), null)
    console.log('Copies out and in, five slots, packing, two windows, a damaged save, and deleting')

    // -------------------------------------------------- a computer and a keyboard
    await c.reload()
    await tidy(c, 'title on a computer')
    await c.press('Continue')
    await c.started()
    const key = (k) => c.keyboard.press(k)
    await key('m')
    assert.equal(await c.title(), 'Settlement')
    await tidy(c, 'settlement on a computer')
    // The menu sits beside the map. The map moves over to stay in view.
    const beside = await c.evaluate(() => {
      const a = document.querySelector('#page').getBoundingClientRect(),
        b = document.querySelector('nav').getBoundingClientRect(),
        r = document.querySelector('#readings').getBoundingClientRect()
      return b.right < a.left && r.right < a.left
    })
    assert(beside, 'nothing is under the menu')
    await key('Escape')
    assert(await c.locator('#page').isHidden())
    await key('Escape')
    assert.equal(await c.title(), 'Paused')
    await key('Escape')
    await c.evaluate(() => document.activeElement.blur())
    await key(' ')
    assert.equal(await c.locator('#toggle').innerText(), 'Resume')
    await key(' ')
    assert.equal(await c.locator('#toggle').innerText(), 'Pause')
    for (const [k, label] of [
      ['3', '2×'],
      ['4', '3×'],
      ['1', '½×'],
      ['2', '1×'],
    ]) {
      await key(k)
      assert.equal(await c.locator('#pace').innerText(), label)
    }
    await key('+')
    assert.equal(await c.textContent('#scale'), '120%')
    await key('0')
    assert.equal(await c.textContent('#scale'), '100%')
    await key('b')
    await c.waitForFunction(() => /Bell \d+s/.test(document.querySelector('#ring').textContent))
    // Tab reaches the menu, and Enter presses it, without the mouse.
    await c.click('#settings')
    await c.locator('#rows button', { hasText: 'Options' }).focus()
    await key('Enter')
    assert.equal(await c.title(), 'Options')
    await key('Escape')
    assert.equal(await c.title(), 'Paused')
    await key('Escape')
    // Point at a roof with the mouse for its name, and click to open it.
    const spot = await c.evaluate(() => {
      const r = document.querySelector('#view').getBoundingClientRect()
      return { x: r.left, y: r.top, w: r.width, h: r.height }
    })
    let name = ''
    for (let y = 0.3; y < 0.72 && !name; y += 0.02)
      for (let x = 0.35; x < 0.66 && !name; x += 0.012) {
        await c.mouse.move(spot.x + spot.w * x, spot.y + spot.h * y)
        if (!(await c.locator('#label').isVisible())) continue
        const over = await c.locator('#label b').innerText()
        // Buildings have a number. Trees and rocks say what they give instead.
        if (/\d/.test(over)) name = over
        else assert.match(await c.locator('#label span').innerText(), /for \d+ \w+|Back in/)
      }
    assert(name, 'roofs say what they are')
    assert(await c.locator('#label i').innerText(), 'and what can be done there')
    await c.mouse.down()
    await c.mouse.up()
    assert.equal(await c.title(), name)
    await key('Escape')
    // Holding the mouse on a control, or reaching it by keyboard, says what it is.
    await c.locator('#ring').hover()
    await c.locator('#tip').waitFor()
    assert.match(await c.locator('#tip').innerText(), /bell/i)
    const clear = await c.evaluate(() => {
      const a = document.querySelector('#tip').getBoundingClientRect(),
        b = document.querySelector('#ring').getBoundingClientRect()
      return (a.bottom <= b.top || a.top >= b.bottom) && a.right <= innerWidth && a.left >= 0
    })
    assert(clear, 'beside it, not over it')
    await c.mouse.move(700, 400)
    assert(await c.locator('#tip').isHidden())
    await c.locator('#goods [data-good=Ammo]').hover()
    await c.locator('#tip').waitFor()
    assert.match(await c.locator('#tip').innerText(), /shot/)
    await c.click('#base')
    await key('Tab')
    await key('Tab')
    await c.locator('#tip').waitFor()
    // The tabs are on a building's pages too, and go straight there.
    await key('Escape')
    await c.click('#base')
    await c.tab('Buildings')
    await c.locator('#rows button').filter({ hasText: /\d\d/ }).first().click()
    assert.equal(await c.locator('#tabs [aria-current="page"]').innerText(), 'Buildings')
    await c.tab('Stores')
    assert.equal(await c.title(), 'Stores')
    await key('Escape')
    await key('Escape')
    assert(await c.locator('#page').isHidden())
    console.log('Keyboard, mouse, name tags, tips, and a menu that never covers the map')
    await field(c, false)
    // Every place outside the village, from the list, and people sent to one.
    await c.click('#base')
    await c.tab('Buildings')
    await c.press('Places to go')
    await tidy(c, 'places')
    await c.press('Quarry')
    await tidy(c, 'quarry')
    assert.match(await c.text(), /Coal seam/)
    await c.raise('People gathering here')
    await c.waitForFunction(() => state.crews.quarry === 1)
    await c.lower('People gathering here')
    await c.waitForFunction(() => !state.crews.quarry)
    const was = await c.textContent('#scale')
    await c.press('Show it on the map')
    await c.waitForFunction((was) => document.querySelector('#scale').textContent !== was, was)
    await c.click('#home')
    await c.click('#close')
    assert(await c.locator('#page').isHidden())
    console.log('Walls drawn in the open field with a finger and a mouse, and crews sent out')

    // --------------------------------------------------------- where home is
    await c.quit()
    await c.edit(unsettled)
    await c.reload()
    await c.press('Load game')
    await c.press('Slot 1')
    await c.press('Load game')
    await settle(c, false)
    console.log('The main settlement is chosen on the map or from the list, and changed again')

    // ------------------------------------------------------------ trouble, and loss
    await c.quit()
    await c.edit(
      'v.s.hp = v.s.hp.map((h, i) => i ? 0 : 1); v.agents.forEach((a, i) => { if (i && i < v.s.hp.length) a.dead = true }); v.s.stock.Water = 0',
    )
    await c.reload()
    await c.press('Load game')
    await c.press('Slot 1')
    await c.press('Load game')
    await c.locator('#alerts button', { hasText: 'badly hurt' }).click()
    assert.match(await c.text(), /1 HP/)
    await c.quit()
    await c.edit('v.s.hp = v.s.hp.map(() => 0)')
    await c.press('Load game')
    assert.match(await c.text(), /Everyone was lost/)
    await c.press('Slot 1')
    await c.press('Load game')
    await c.waitForFunction(() => document.querySelector('#heading').textContent === 'Alderwick has fallen')
    await c.press('Return to title')
    await c.waitForSelector('#page.home')
    assert.deepEqual(c.errors, [])
    console.log('Warnings lead to the person in trouble, and a lost village ends properly')
    await c.context().close()

    // -------------------------------------------------------- a crowd on a phone
    const many = await open(browser, phone)
    await many.press('New game')
    for (let i = 0; i < 11; i++) await many.raise('Survivors to begin with')
    assert.match(await many.text(), /200 survivors/)
    await tidy(many, 'new game for 200')
    await many.press('Easy')
    await many.started()
    assert.equal(await many.evaluate(() => state.hp.length), 200)
    await many.click('#base')
    await many.tab('Survivors')
    await tidy(many, 'a crowd')
    assert((await many.locator('#rows .row').count()) < 30, 'sorted, not two hundred rows')
    await many.press('Free')
    await tidy(many, 'free people')
    await many.back()
    await many.press('Groups')
    await many.raise('Number of groups')
    await many.press('Group 1')
    await many.press('Add 10')
    await many.waitForFunction(() => state.groups[0]?.members.length === 10)
    await tidy(many, 'a big group')
    await many.press('Take everybody out')
    await many.waitForFunction(() => !state.groups[0]?.members.length)
    assert.deepEqual(many.errors, [])
    await many.context().close()
    console.log('Two hundred people on a phone, in lists short enough to use')

    // ------------------------------------------------- every shape of screen
    for (const [w, h] of [
      [320, 568],
      [844, 390],
      [768, 1024],
      [1920, 1080],
    ]) {
      const s = await open(browser, { viewport: { width: w, height: h }, hasTouch: w < 900 })
      await tidy(s, 'title ' + w)
      await s.press('New game')
      await s.press('Normal')
      await s.started()
      await tidy(s, 'playing ' + w)
      await s.click('#base')
      await tidy(s, 'settlement ' + w)
      await s.tab('Survivors')
      await tidy(s, 'survivors ' + w)
      await s.click('#settings')
      await s.press('Options')
      await s.press('Sound')
      await tidy(s, 'sound ' + w)
      assert.deepEqual(s.errors, [])
      await s.context().close()
    }
    console.log('Small phones, sideways phones, tablets and large screens')
  } finally {
    await browser.close()
  }
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
