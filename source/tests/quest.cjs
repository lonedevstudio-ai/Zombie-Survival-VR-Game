// The whole game inside Meta's own headset emulator: a pretend Quest 3 with
// controllers, bare hands and the headset cameras. Every step aims at something
// real and presses it. Needs iwer, esbuild and playwright.
const { chromium } = require('playwright'),
  assert = require('node:assert/strict'),
  { execFileSync } = require('node:child_process'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path')
const source = path.resolve(__dirname, '..')
// Build the same game with its insides on show, so a test can ask where things are.
function build() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alderwick-'))
  for (const f of fs.readdirSync(source))
    if (/\.(mjs|css|html|txt|json)$/.test(f)) fs.copyFileSync(path.join(source, f), path.join(dir, f))
  const modules = path.dirname(path.dirname(require.resolve('esbuild/package.json')))
  fs.symlinkSync(modules, path.join(dir, 'node_modules'), 'dir')
  fs.appendFileSync(
    path.join(dir, 'main.mjs'),
    '\nglobalThis.lab = { T, scene, root, board, grab, hands, head, renderer, prefs, surroundings, paint, mgr, get s() { return s }, get mode() { return mode }, get id() { return id }, get tick() { return tick }, get running() { return running }, get paused() { return paused } }\n',
  )
  execFileSync(process.execPath, ['build.mjs', 'game.html'], { cwd: dir, stdio: 'inherit' })
  return dir
}
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms))
async function headset(browser, dir, { hands = false, prefs, stereo = false } = {}) {
  const context = await browser.newContext({ viewport: { width: stereo ? 640 : 360, height: 400 } }),
    p = await context.newPage()
  p.errors = []
  p.on('pageerror', (e) => p.errors.push(String(e.stack || e)))
  p.on('console', (m) => m.type() === 'error' && p.errors.push(m.text()))
  await p.route('https://game.test/**', (r) =>
    r.fulfill({ path: path.join(dir, 'game.html'), contentType: 'text/html' }),
  )
  await p.addInitScript(
    fs.readFileSync(
      path.join(path.dirname(require.resolve('iwer/package.json')), 'build/iwer.min.js'),
      'utf8',
    ),
  )
  await p.addInitScript(
    ({ hands, prefs, stereo }) => {
      const d = (window.quest = new IWER.XRDevice(IWER.metaQuest3, { stereoEnabled: stereo }))
      d.installRuntime({ forceInstall: true })
      d.stereoEnabled = stereo
      d.fovy = 1.6
      d.position.set(0, 1.5, 0)
      if (hands) d.primaryInputMode = 'hand'
      if (prefs && !localStorage['alderwick-prefs']) localStorage['alderwick-prefs'] = JSON.stringify(prefs)
      // The village itself, and how it was started, to go on from something else.
      const Old = window.Worker
      window.Worker = class extends Old {
        postMessage(m, ...more) {
          if (m?.start) Object.assign(window, { village: this, begun: m })
          super.postMessage(m, ...more)
        }
      }
      // What a save holds, opened by the browser itself and not by the game.
      window.openSave = async (k) => {
        const text = localStorage.getItem(k)
        if (!text?.startsWith('z1:')) return JSON.parse(text)
        const bytes = Uint8Array.from(atob(text.slice(text.indexOf(':', 3) + 1)), (c) => c.charCodeAt(0)),
          stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
        return JSON.parse(await new Response(stream).text())
      }
    },
    { hands, prefs, stereo },
  )
  await p.goto('https://game.test/')
  const kind = hands ? 'hands' : 'controllers'
  const q = {
    p,
    wait,
    look: () =>
      p.evaluate(() => ({
        mode: lab.mode,
        id: lab.id,
        tick: lab.tick,
        running: lab.running,
        paused: lab.paused,
        held: lab.grab.count,
        scale: lab.root.scale.x,
        map: lab.root.getWorldPosition(new lab.T.Vector3()).toArray(),
        vr: lab.renderer.xr.isPresenting,
      })),
    until: (fn, arg) => p.waitForFunction(fn, arg, { timeout: 15000 }),
    // Hold a hand somewhere and point it at a place in the world.
    aim: (side, to, from = [side === 'left' ? -0.2 : 0.2, 1.15, -0.25], pose) =>
      p.evaluate(
        ([kind, side, to, from, pose]) => {
          const { T } = lab,
            c = quest[kind][side],
            m = new T.Matrix4().lookAt(new T.Vector3(...from), new T.Vector3(...to), new T.Vector3(0, 1, 0)),
            r = new T.Quaternion().setFromRotationMatrix(m)
          c.position.set(...from)
          c.quaternion.set(r.x, r.y, r.z, r.w)
          if (pose) c.poseId = pose
        },
        [kind, side, to, from, pose],
      ),
    async rest() {
      for (const [side, x] of [
        ['left', -0.35],
        ['right', 0.35],
      ])
        await q.aim(side, [x, 0.1, -0.5], [x, 0.9, -0.1], hands ? 'default' : undefined)
      await wait(150)
    },
    set: (side, button, v) =>
      p.evaluate(([side, b, v]) => quest.controllers[side].updateButtonValue(b, v), [side, button, v]),
    async tap(side, button) {
      await q.set(side, button, 1)
      await wait(130)
      await q.set(side, button, 0)
      await wait(220)
    },
    stick: (side, x, y) =>
      p.evaluate(([side, x, y]) => quest.controllers[side].updateAxes('thumbstick', x, y), [side, x, y]),
    async pull(side) {
      if (!hands) return q.tap(side, 'trigger')
      await p.evaluate((side) => quest.hands[side].updatePinchValue(1), side)
      await wait(180)
      await p.evaluate((side) => quest.hands[side].updatePinchValue(0), side)
      await wait(260)
    },
    // On either page of the open menu, unless told where to look.
    spot: async (label, part = null, on) =>
      on
        ? q.find(label, part, on)
        : (await q.find(label, part, 'Alderwick hologram')) || (await q.find(label, part, 'Details')),
    find: (label, part, on) =>
      p.evaluate(
        ([label, part, on]) => {
          const mesh = lab.scene.getObjectByName(on),
            { rects, width, tall, pixels, height } = mesh.userData,
            r =
              mesh.visible &&
              rects.find(
                (r) =>
                  !r.still &&
                  (typeof r.row === 'string' ? r.row === label : r.row.label?.includes(label)) &&
                  (r.part ?? null) === part,
              )
          if (!r) return null
          mesh.updateWorldMatrix(true, false)
          return mesh
            .localToWorld(
              new lab.T.Vector3(
                width * ((r.x + r.w / 2) / pixels - 0.5),
                tall * (0.5 - (r.y + r.h / 2) / height),
                0,
              ),
            )
            .toArray()
        },
        [label, part, on],
      ),
    // Press a control by its words, turning pages to find it as a player would.
    async press(label, { part, on, side = 'right', from } = {}) {
      for (let page = 0; page < 8; page++) {
        let at = await q.spot(label, part, on)
        // On a slow machine a new sign or page can take a moment to appear.
        for (let n = 0; !at && !page && n < 8; n++) {
          await wait(250)
          at = await q.spot(label, part, on)
          if (!on && !at && (await q.spot('later'))) break
        }
        if (at) {
          await q.aim(side, at, from, hands ? 'default' : undefined)
          await wait(150)
          return q.pull(side)
        }
        const next = !on && ((await q.find('later', null, 'Details')) || (await q.spot('later')))
        if (!next) break
        await q.aim(side, next, from)
        await wait(120)
        await q.pull(side)
      }
      throw Error('Nothing called ' + label)
    },
    roof: (id) =>
      p.evaluate((id) => {
        const b = lab.board.buildings[id]
        lab.root.updateWorldMatrix(true, false)
        return lab.root
          .localToWorld(new lab.T.Vector3((b.x - 144) * 0.003, (96 - b.y) * 0.003, b.height * 0.0016))
          .toArray()
      }, id),
    onMap: (x, y) =>
      p.evaluate(
        ([x, y]) => (
          lab.root.updateWorldMatrix(true, false),
          lab.root.localToWorld(new lab.T.Vector3(x, y, 0.005)).toArray()
        ),
        [x, y],
      ),
    // Move a hand until some part of it reaches a point.
    async reach(side, to, part = 'indexTip', steps = 3) {
      for (let n = 0; n < steps; n++) {
        await p.evaluate(
          ([kind, side, to, part]) => {
            const h = lab.hands.hands[side === 'left' ? 0 : 1],
              at = new lab.T.Vector3()
            if (part === 'grip') at.copy(h.tip).applyMatrix4(h.hand.root.matrixWorld)
            else h.hand[part](at)
            const c = quest[kind][side].position
            c.set(c.x + to[0] - at.x, c.y + to[1] - at.y, c.z + to[2] - at.z)
          },
          [kind, side, to, part],
        )
        await wait(130)
      }
    },
    nudge: (side, d) =>
      p.evaluate(
        ([kind, side, d]) => {
          const c = quest[kind][side].position
          c.set(c.x + d[0], c.y + d[1], c.z + d[2])
        },
        [kind, side, d],
      ),
    async enter(button = '#enter') {
      await p.click(button)
      await q.until(() => lab.renderer.xr.isPresenting)
      await wait(700)
      await q.rest()
    },
    async done() {
      assert.deepEqual(p.errors, [])
      await context.close()
    },
  }
  return q
}
;(async () => {
  const dir = build(),
    browser = await chromium.launch({
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    })
  try {
    // ------------------------------------------------------------- controllers
    let q = await headset(browser, dir)
    await q.enter()
    await q.press('New game')
    await q.press('Easy')
    await q.until(() => lab.s)
    await q.rest()
    let now = await q.look()
    assert(now.running && now.mode === '')
    await q.press('toggle', { on: 'Map sign' })
    assert((await q.look()).paused)
    await q.press('toggle', { on: 'Map sign' })
    await q.press('menu', { on: 'Map sign' })
    assert.equal((await q.look()).mode, 'overview')
    await q.press('Buildings')
    await q.tap('right', 'b-button')
    await q.tap('right', 'b-button')
    assert.equal((await q.look()).mode, '')
    // Hold the dot on a roof to open it, close it, and it stays closed.
    await q.rest()
    const hand = [0.12, 1.35, -0.15],
      chapel = await q.p.evaluate(() => lab.s.cache)
    await q.aim('right', await q.roof(chapel), hand)
    await q.until((id) => lab.mode === 'building' && lab.id === id, chapel)
    await q.tap('right', 'b-button')
    await wait(1100)
    assert.equal((await q.look()).mode, '')
    // The little house on the sign counts buildings, and opens the list of them.
    assert(await q.spot('held', null, 'Map sign'))
    await q.press('held', { on: 'Map sign' })
    assert(await q.spot('Buildings'))
    await q.tap('right', 'b-button')
    await q.tap('right', 'b-button')
    assert.equal((await q.look()).mode, '')
    // The switch beside it swaps VR for the player's own room and back.
    {
      const world = () =>
        q.p.evaluate(() => ({
          kind: lab.surroundings.kind,
          part: lab.surroundings.part,
          seen: lab.surroundings.group.visible,
          vr: lab.renderer.xr.isPresenting,
        }))
      const settled = (part) => q.until((part) => lab.surroundings.part === part, part)
      assert.deepEqual(await world(), { kind: 'hell', part: 1, seen: true, vr: true })
      const at = await q.spot('world', null, 'World switch')
      assert(at, 'the switch is there')
      // It melts rather than jumps.
      await q.p.evaluate(() => {
        lab.seen = new Set()
        const look = () => (lab.seen.add(lab.surroundings.part), requestAnimationFrame(look))
        look()
      })
      await q.press('world', { on: 'World switch' })
      assert.equal((await world()).kind, 'room')
      await settled(0)
      assert((await q.p.evaluate(() => lab.seen.size)) > 4, 'in steps')
      await wait(100)
      assert.deepEqual(await world(), { kind: 'room', part: 0, seen: false, vr: true })
      // And by hand: put a finger on the knob and push it down.
      const knob = (y, z = 0) =>
        q.p.evaluate(
          ([y, z]) => {
            const m = lab.scene.getObjectByName('World switch')
            m.updateWorldMatrix(true, false)
            return m.localToWorld(new lab.T.Vector3(0, y, 0.024 + z)).toArray()
          },
          [y, z],
        )
      await q.reach('right', await knob(0.014, 0.05), 'indexTip', 2)
      await q.reach('right', await knob(0.014), 'indexTip', 1)
      for (const y of [0.008, 0.002, -0.004, -0.01, -0.014])
        await q.reach('right', await knob(y), 'indexTip', 1)
      assert.equal((await world()).kind, 'hell', 'flicked with a finger')
      await wait(300)
      assert.equal((await world()).kind, 'hell', 'once')
      await q.reach('right', await knob(-0.014, 0.08), 'indexTip', 2)
      await q.rest()
      await settled(1)
      assert.equal((await q.look()).mode, '')
    }
    // Plus makes groups, minus takes them away, and one press sends somebody scavenging.
    await q.tap('right', 'b-button')
    await q.press('Groups')
    const groups = () => q.p.evaluate(() => lab.s.groups.length)
    for (const n of [1, 2]) {
      await q.press('Number of groups', { part: 'more' })
      await q.until((n) => lab.s.groups.length === n, n)
    }
    assert(await q.spot('Group 2'))
    await q.press('Number of groups', { part: 'less' })
    await q.until(() => lab.s.groups.length === 1)
    assert.equal(await groups(), 1)
    await q.press('Number of groups', { part: 'less' })
    await q.until(() => !lab.s.groups.length)
    await q.tap('right', 'b-button')
    await q.press(
      await q.p.evaluate(() =>
        lab.scene
          .getObjectByName('Alderwick hologram')
          .userData.rects.map((r) => r.row.label || '')
          .find((l) => /, .* I/.test(l)),
      ),
    )
    await q.press('Go and scavenge')
    await q.until(() => lab.s.crew.some((c) => c.forage))
    assert(await q.spot('Stop scavenging'))
    await q.press('Stop scavenging')
    await q.until(() => !lab.s.crew.some((c) => c.forage))
    while ((await q.look()).mode) await q.tap('right', 'b-button')
    // The tabs go straight from one page to another.
    await q.press('Menu', { on: 'Map sign' }).catch(() => q.press('menu', { on: 'Map sign' }))
    for (const [tab, seen] of [
      ['Stores', 'Food'],
      ['Routes', 'New route'],
      ['Survivors', 'Groups'],
      ['Buildings', 'Buildings'],
    ]) {
      await q.press(tab)
      assert(await q.spot(seen), tab)
    }
    await q.tap('right', 'b-button')
    await q.tap('right', 'b-button')
    assert.equal((await q.look()).mode, '')
    // Point at a tree and pull the trigger. Somebody goes, and a stump is left.
    const spot = await q.p.evaluate(() => {
      const from = lab.board.buildings[lab.s.cache],
        far = (p) => Math.hypot(p.x - from.x, p.y - from.y)
      return lab.board.spots.filter((p) => p.kind === 'tree').sort((a, b) => far(a) - far(b))[0]
    })
    await q.rest()
    await q.aim(
      'right',
      await q.p.evaluate(
        (p) =>
          lab.root
            .localToWorld(new lab.T.Vector3((p.x - 144) * 0.003, (96 - p.y) * 0.003, p.tall * 0.0012))
            .toArray(),
        spot,
      ),
      [0.1, 1.5, -0.15],
    )
    await wait(250)
    await q.tap('right', 'trigger')
    await q.until(() => lab.s.wanted.length === 1)
    const tree = await q.p.evaluate(() => lab.s.wanted[0])
    assert.equal(await q.p.evaluate((k) => lab.board.spots[k].kind, tree), 'tree')
    await q.p.waitForFunction((k) => lab.s.cut[k] !== undefined, tree, { timeout: 60000 })
    // The list stays on the left, and what is chosen opens on the right.
    await q.tap('right', 'b-button')
    const list = await q.find('Survivors', null, 'Alderwick hologram')
    await q.p.waitForFunction(() => lab.scene.getObjectByName('Resource bar').visible)
    const who = await q.p.evaluate(
      () =>
        lab.scene
          .getObjectByName('Alderwick hologram')
          .userData.rects.find((r) => r.row.kind === 'link' && r.row.tag?.includes('HP')).row.label,
    )
    await q.press(who, { on: 'Alderwick hologram' })
    await wait(300)
    assert(await q.find('Go and scavenge', null, 'Details'), 'their page is on the right')
    const after = await q.find('Survivors', null, 'Alderwick hologram')
    assert(
      list.every((v, k) => Math.abs(v - after[k]) < 0.01),
      'and the list has not moved',
    )
    await q.press('Stores', { on: 'Alderwick hologram' })
    await wait(300)
    assert.equal(await q.find('Go and scavenge', null, 'Details'), null)
    await q.press('close')
    assert.equal((await q.look()).mode, '')
    console.log('Controllers: tabs, a list beside its details, and a tree chopped down on the map')
    await q.rest()
    await q.aim('right', await q.roof(chapel), hand)
    await wait(200)
    // Give an order, and see someone set off.
    await q.tap('right', 'trigger')
    assert.equal((await q.look()).id, chapel)
    await q.press('Scavenge')
    await q.until((id) => lab.s.jobs.some((j) => j?.id === id && j.op === 'scavenge'), chapel)
    await q.press('close')
    console.log('Controllers: start, sign, menus, roofs and a first order')

    // One hand carries the map, two resize it, and sticks do both alone.
    await q.rest()
    await q.reach('right', await q.onMap(0.22, -0.05), 'grip')
    await q.set('right', 'squeeze', 1)
    await wait(250)
    let before = await q.look()
    assert.equal(before.held, 1)
    await q.nudge('right', [0.08, 0.1, 0])
    await wait(400)
    now = await q.look()
    assert(Math.abs(now.map[1] - before.map[1] - 0.1) < 0.02)
    await q.reach('left', await q.onMap(-0.22, -0.05), 'grip')
    await q.set('left', 'squeeze', 1)
    await wait(250)
    await q.nudge('left', [-0.25, 0, 0])
    await wait(500)
    now = await q.look()
    assert(now.held === 2 && now.scale > 1.3)
    await q.set('left', 'squeeze', 0)
    await q.set('right', 'squeeze', 0)
    await q.rest()
    await q.tap('left', 'x-button')
    assert.equal((await q.look()).scale, 0.8)
    await q.stick('right', 0, -1)
    await wait(500)
    await q.stick('right', 0, 0)
    now = await q.look()
    assert(now.scale > 1 && now.mode === '')
    await q.tap('left', 'x-button')
    console.log('Controllers: carry, resize, thumbsticks and recentre')

    // With a building's menu open the map stays where it is put, by either way
    // of moving it, and the menu goes with it.
    const glass = () =>
      q.p.evaluate(() =>
        lab.scene
          .getObjectByName('Alderwick hologram')
          // Its top edge, which it hangs from as lists change length.
          .localToWorld(new lab.T.Vector3(0, 0.2, 0))
          .toArray(),
      )
    await q.aim('right', await q.roof(chapel), hand)
    await q.until((id) => lab.mode === 'building' && lab.id === id, chapel)
    await q.rest()
    await wait(700)
    for (const move of [
      [0.06, 0.12, 0.03],
      [-0.1, 0.05, 0],
      [0.03, -0.1, -0.05],
    ]) {
      await q.reach('right', await q.onMap(0.22, -0.05), 'grip')
      const from = await q.look(),
        menu = await glass()
      await q.set('right', 'squeeze', 1)
      await wait(250)
      assert.equal((await q.look()).held, 1)
      await q.nudge('right', move)
      await wait(400)
      await q.set('right', 'squeeze', 0)
      await wait(900)
      const to = await q.look(),
        beside = await glass()
      for (let k = 0; k < 3; k++) {
        assert(
          Math.abs(to.map[k] - from.map[k] - move[k]) < 0.025,
          'map ' + move + ' became ' + to.map.map((v, i) => (v - from.map[i]).toFixed(3)),
        )
        assert(
          Math.abs(beside[k] - menu[k] - move[k]) < 0.025,
          'menu ' + move + ' became ' + beside.map((v, i) => (v - menu[i]).toFixed(3)),
        )
      }
    }
    await q.press('close')
    await q.rest()
    await q.tap('left', 'x-button')
    console.log('Controllers: the map and its menu move together and stay put')

    // The signpost at the open field opens its page. A piece in hand goes where
    // the dot is, and holding on draws a row.
    {
      const place = (x, y, z = 0) =>
          q.p.evaluate(
            ([x, y, z]) => (
              lab.root.updateWorldMatrix(true, false),
              lab.root.localToWorld(new lab.T.Vector3((x - 144) * 0.003, (96 - y) * 0.003, z)).toArray()
            ),
            [x, y, z],
          ),
        pieces = () => q.p.evaluate(() => Object.keys(lab.s.field.pieces).sort().join(' ')),
        above = [0.05, 1.35, -0.1]
      await q.aim('right', await place(62, 132.4, 0.006), above)
      await wait(250)
      assert(
        await q.p.evaluate(() => lab.scene.getObjectByName('Right spot hover').visible),
        'a ring round it',
      )
      await q.tap('right', 'trigger')
      assert.equal(await q.p.evaluate(() => lab.mgr.top()), 'field')
      const far = (await q.look()).scale
      await q.press('Bring it closer')
      await wait(1500)
      now = await q.look()
      assert(now.scale > far * 1.5 && !now.held, 'the map comes closer: ' + now.scale)
      await q.press('Wall')
      assert.equal(await q.p.evaluate(() => lab.paint.kind), 'wall')
      await q.aim('right', await place(32, 158), above)
      await wait(250)
      assert(await q.p.evaluate(() => lab.scene.getObjectByName('Fits').visible), 'a green ghost')
      await q.tap('right', 'trigger')
      await q.until(() => Object.keys(lab.s.field.pieces).length === 1)
      assert.equal(await pieces(), 'h6,6')
      await q.aim('right', await place(30, 166), above)
      await wait(150)
      await q.set('right', 'trigger', 1)
      await wait(200)
      for (const x of [35, 40, 46]) {
        await q.aim('right', await place(x, 166.3), above)
        await wait(100)
      }
      await q.set('right', 'trigger', 0)
      await q.until(() => Object.keys(lab.s.field.pieces).length === 5)
      assert.equal(await pieces(), 'h6,6 h6,8 h7,8 h8,8 h9,8')
      // A fingertip on the table does the same.
      await q.reach('right', await place(30, 174, 0.03), 'indexTip', 2)
      for (const x of [30, 33, 36, 38]) await q.reach('right', await place(x, 174, 0.001), 'indexTip', 1)
      await q.reach('right', await place(38, 174, 0.03), 'indexTip', 2)
      await q.until(() => Object.keys(lab.s.field.pieces).length === 7)
      assert.equal(await pieces(), 'h6,10 h6,6 h6,8 h7,10 h7,8 h8,8 h9,8')
      await q.rest()
      await q.press('Take away')
      await q.aim('right', await place(32, 158), above)
      await wait(200)
      await q.tap('right', 'trigger')
      await q.until(() => !lab.s.field.pieces['h6,6'])
      // Leaving the page puts it away, and X puts the map back.
      await q.tap('right', 'b-button')
      assert.equal(await q.p.evaluate(() => lab.paint.kind), '')
      assert(!(await q.p.evaluate(() => lab.scene.getObjectByName('Field squares').visible)))
      while ((await q.look()).mode) await q.tap('right', 'b-button')
      await q.rest()
      await q.tap('left', 'x-button')
      assert.equal((await q.look()).scale, 0.8)
      // The quarry's page sends people there.
      await q.aim('right', await place(262.5, 133, 0.006), [0.2, 1.35, -0.1])
      await wait(250)
      await q.tap('right', 'trigger')
      await q.press('People gathering here', { part: 'more' })
      await q.until(() => lab.s.crews.quarry === 1)
      await q.press('People gathering here', { part: 'less' })
      await q.until(() => !lab.s.crews.quarry)
      while ((await q.look()).mode) await q.tap('right', 'b-button')
      await q.rest()
      console.log('Controllers: a signpost, the field up close, and walls drawn by dot and by finger')

      // With walls all the way round, the open field can be the main settlement. So
      // can any building. All of them glow, and one press on the map will do.
      await q.p.evaluate(async () => {
        const v = await openSave('alderwick-v4-1'),
          { pieces } = v.s.field,
          put = (k) => (pieces[k] = { kind: k === 'h12,2' ? 'gate' : 'wall', tier: 1, hp: 80, done: true })
        for (let i = 9; i < 16; i++) for (const j of [2, 7]) put('h' + i + ',' + j)
        for (let j = 2; j < 7; j++) for (const i of [9, 16]) put('v' + i + ',' + j)
        v.s.field.rev++
        v.s.hub = -1
        Object.assign(v.s.sites[5], { owned: true, looted: true, threat: 0 })
        village.postMessage({ ...begun, save: v })
      })
      await q.until(() => lab.s.yards.some((v) => v.field) && lab.s.sites[5].owned)
      await q.tap('right', 'b-button')
      await q.press('Buildings')
      await q.press('Choose main settlement')
      await wait(300)
      const glow = () =>
        q.p.evaluate(() => {
          const m = lab.scene.getObjectByName('Could be home')
          return m.visible ? m.count : 0
        })
      assert((await glow()) >= 35 + 5, 'the field and the house light up')
      await q.aim('right', await place(56, 152), above)
      await wait(300)
      await q.tap('right', 'trigger')
      await q.until(() => lab.s.hub >= 0 && lab.s.sites[lab.s.hub].camp)
      // And with a fingertip on the table, a house in the village.
      const [hx, hy] = await q.p.evaluate(() => [lab.board.buildings[5].x, lab.board.buildings[5].y])
      await q.reach('right', await place(hx, hy, 0.05), 'indexTip', 2)
      await q.reach('right', await place(hx, hy, 0.001), 'indexTip', 2)
      await q.reach('right', await place(hx, hy, 0.05), 'indexTip', 2)
      await q.until(() => lab.s.hub === 5)
      await q.rest()
      while ((await q.look()).mode) await q.tap('right', 'b-button')
      assert.equal(await glow(), 0, 'and go out again')
      console.log('Controllers: the main settlement chosen on the map, by dot and by finger')
    }

    // The system menu stops the clock. Saves keep coming while playing.
    await q.p.evaluate(() => quest.updateVisibilityState('visible-blurred'))
    await wait(400)
    const still = (await q.look()).tick
    await wait(500)
    assert.equal((await q.look()).tick, still)
    await q.p.evaluate(() => quest.updateVisibilityState('visible'))
    const saved = () => q.p.evaluate(() => openSave('alderwick-v4-1').then((v) => v.tick))
    // Taking the headset off saves at once, because no more frames will come.
    await wait(2200)
    const earlier = await saved()
    await q.p.evaluate(() => quest.updateVisibilityState('hidden'))
    await q.p.waitForFunction(async (t) => (await openSave('alderwick-v4-1')).tick > t, earlier, {
      timeout: 4000,
    })
    await q.p.evaluate(() => quest.updateVisibilityState('visible'))
    await wait(300)
    const old = await saved()
    await q.p.waitForFunction(async (t) => (await openSave('alderwick-v4-1')).tick > t, old, {
      timeout: 25000,
    })
    // B opens on the survivors, and once more is the rest of Settlement.
    await q.tap('right', 'b-button')
    assert(await q.spot('Weapons'), 'B opens Survivors')
    await q.tap('right', 'b-button')
    // Y brings up everybody, two presses from an order. They light up on the map.
    await q.tap('left', 'y-button')
    assert.equal((await q.look()).mode, 'quick')
    const lit = () =>
      q.p.evaluate(() => {
        let n = 0
        lab.scene.traverse((m) => m.name === 'Picked out' && (n = m.count))
        return n
      })
    await wait(300)
    assert((await lit()) > 1, 'everybody is lit up')
    const name = await q.p.evaluate(() => lab.s.hp.findIndex((n) => n > 0))
    await q.press(['Mae', 'Arthur', 'Priya', 'Jude', 'Finn'][name])
    await wait(300)
    assert.equal(await lit(), 1)
    await q.press('Take cover')
    await q.until((i) => ['hide', undefined].includes(lab.s.jobs[i]?.op) || lab.s.jobs[i], name)
    assert.equal(await q.p.evaluate((i) => lab.s.jobs[i]?.op, name), 'hide')
    await q.press('Back to work')
    await q.tap('left', 'y-button')
    assert.equal((await q.look()).mode, '')
    await q.tap('right', 'b-button')
    await q.tap('right', 'b-button')
    await q.press('Game menu')
    await q.press('Leave VR')
    await q.until(() => !lab.renderer.xr.isPresenting)
    await q.p.locator('#rows button', { hasText: 'Resume' }).click()
    await wait(300)
    assert((await q.look()).running, 'carries on in the page')
    await q.enter()
    now = await q.look()
    assert(now.running && now.map[1] > 1, 'and back in the headset')
    await q.done()
    console.log('Controllers: system menu, autosave, leaving and coming back')

    // -------------------------------------------------------------- bare hands
    q = await headset(browser, dir, { hands: true, prefs: { dwell: false } })
    await q.enter()
    await q.press('New game')
    await q.press('Easy')
    await q.until(() => lab.s)
    await q.rest()
    const roof = await q.roof(chapel)
    await q.aim('right', roof, [0.1, 1.45, -0.25], 'point')
    await wait(200)
    await q.reach('right', [roof[0], roof[1] + 0.06, roof[2] + 0.02])
    await q.reach('right', roof)
    now = await q.look()
    assert(now.mode === '' && !now.held, 'pointing neither grabs nor presses')
    await q.reach('right', [roof[0], roof[1] + 0.03, roof[2]], 'indexTip', 1)
    await q.reach('right', [roof[0], roof[1] + 0.07, roof[2]], 'indexTip', 1)
    await q.until((id) => lab.id === id, chapel)
    await q.press('close')
    await q.rest()
    const edge = await q.onMap(0.2, -0.1)
    await q.aim('right', edge, [0.2, 1.4, -0.2], 'default')
    await wait(150)
    await q.reach('right', edge, 'grasp')
    await q.p.evaluate(() => (quest.hands.right.poseId = 'fist'))
    await wait(300)
    before = await q.look()
    assert.equal(before.held, 1, 'a fist picks the map up')
    await q.nudge('right', [0, 0.12, 0])
    await wait(400)
    assert(Math.abs((await q.look()).map[1] - before.map[1] - 0.12) < 0.02)
    await q.p.evaluate(() => (quest.hands.right.poseId = 'default'))
    await wait(250)
    assert.equal((await q.look()).held, 0)
    await q.rest()
    await q.p.evaluate(() => (quest.primaryInputMode = 'controller'))
    await wait(500)
    assert(await q.p.evaluate(() => lab.hands.hands.every((h) => h.tracked && !h.bare)))
    await q.done()
    console.log('Bare hands: pinch, point, tap, fist and picking up controllers')

    // --------------------------------- your own room, menus in reach, both eyes
    q = await headset(browser, dir, { prefs: { near: true }, stereo: true })
    await q.enter('#room')
    const room = await q.p.evaluate(() => ({
      blend: lab.renderer.xr.getSession().environmentBlendMode,
      hell: lab.surroundings.group.visible,
      far: lab.scene.getObjectByName('Alderwick hologram').position.distanceTo(new lab.T.Vector3(0, 1.5, 0)),
    }))
    assert.equal(room.blend, 'alpha-blend')
    assert(!room.hell && room.far < 0.6, JSON.stringify(room))
    // The room and the hellscape swap without leaving.
    const around = () => q.p.evaluate(() => lab.surroundings.group.visible)
    await q.press('Options')
    await q.press('Headset')
    await q.press('Around you', { part: 1 })
    assert(await around(), 'the hellscape comes up in AR')
    await q.press('Around you', { part: 0 })
    await q.until(() => !lab.surroundings.group.visible)
    await q.tap('right', 'b-button')
    await q.tap('right', 'b-button')
    // Touch the button instead of pointing at it.
    const button = await q.spot('New game')
    await q.aim('right', button, [0.1, 1.35, -0.15])
    await wait(150)
    await q.reach('right', [button[0], button[1], button[2] + 0.06])
    await q.reach('right', button)
    await q.until(() => lab.mode === 'new')
    await q.done()
    console.log('Your own room, menus within reach, and both eyes')
  } finally {
    await browser.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
