// The real mixer, worker and menus in real browsers pages: one on a small screen,
// and one inside a pretend Quest 3. Listens to the mix itself rather than depending
// on a physical output device or a headless browser's speakers.
const assert = require('node:assert/strict'),
  { chromium } = require('playwright'),
  { execFileSync } = require('node:child_process'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path')
const source = path.resolve(__dirname, '..')
// The same game with its insides on show, so that a test can ask where things are.
function build() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alderwick-'))
  for (const f of fs.readdirSync(source))
    if (/\.(mjs|css|html|txt|json)$/.test(f)) fs.copyFileSync(path.join(source, f), path.join(dir, f))
  const modules = path.dirname(path.dirname(require.resolve('esbuild/package.json')))
  fs.symlinkSync(modules, path.join(dir, 'node_modules'), 'dir')
  fs.appendFileSync(
    path.join(dir, 'main.mjs'),
    '\nglobalThis.lab = { T, root, head, grab, renderer, audio, go, get s() { return s }, get tick() { return tick }, get worker() { return worker } }\n',
  )
  execFileSync(process.execPath, ['build.mjs', 'game.html'], { cwd: dir, stdio: 'inherit' })
  return dir
}
// Every source that is started, by name, and whatever places it. The mix is caught
// on its way out.
function probe() {
  window.played = []
  window.peaks = []
  window.sums = []
  window.strikes = 0
  window.lures = 0
  const keys = new WeakMap(),
    names = new WeakMap(),
    Base = Worker
  window.Worker = class extends Base {
    constructor(...args) {
      super(...args)
      this.addEventListener('message', ({ data: d }) => {
        if (d.key && d.buf) keys.set(d.buf, d.key)
        if (d.done) window.finished = true
        if (d.s) window.report = d
      })
    }
    postMessage(d, ...t) {
      if (d.bell) window.lures++
      super.postMessage(d, ...t)
    }
  }
  const copy = AudioBuffer.prototype.copyToChannel
  AudioBuffer.prototype.copyToChannel = function (buf, ...rest) {
    names.set(this, keys.get(buf) || 'tap')
    return copy.call(this, buf, ...rest)
  }
  // What a source leads to, one step at a time.
  const join = AudioNode.prototype.connect
  AudioNode.prototype.connect = function (to, ...rest) {
    this.leads ??= to
    return join.call(this, to, ...rest)
  }
  const AC = AudioContext
  window.AudioContext = class extends AC {
    constructor(...args) {
      super(...args)
      window.engine = this
      window.contexts = (window.contexts || 0) + 1
    }
    createDynamicsCompressor() {
      const n = super.createDynamicsCompressor(),
        a = this.createAnalyser(),
        buf = new Float32Array((a.fftSize = 4096))
      n.connect(a)
      n.leads = null
      setInterval(() => {
        a.getFloatTimeDomainData(buf)
        peaks.push(buf.reduce((m, v) => Math.max(m, Math.abs(v)), 0))
        sums.push(buf.reduce((m, v) => m + v * v, 0) / buf.length)
      }, 40)
      return n
    }
    createOscillator() {
      window.strikes++
      return super.createOscillator()
    }
    createBufferSource() {
      const n = super.createBufferSource(),
        start = n.start.bind(n)
      n.start = (...args) => {
        let to = n
        while (to && !(to instanceof PannerNode) && !(to instanceof StereoPannerNode)) to = to.leads
        played.push({ name: names.get(n.buffer), loop: n.loop, at: to, n })
        start(...args)
      }
      return n
    }
  }
  window.heard = (what) => played.filter((v) => new RegExp('^(' + what + ')\\d*$').test(v.name))
}
;(async () => {
  const chrome = process.env.TEST_CHROMIUM === 'server' ? require('@sparticuz/chromium') : null,
    args = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    dir = build(),
    browser = await chromium.launch(
      chrome ? { args: [...chrome.args, ...args], executablePath: await chrome.executablePath() } : { args },
    )
  async function visit(size, before) {
    const p = await browser.newPage(size)
    p.errors = []
    p.on('pageerror', (e) => p.errors.push(String(e.stack || e).slice(0, 400)))
    p.on('console', (m) => m.type() === 'error' && p.errors.push(m.text().slice(0, 300)))
    await p.route('https://game.test/**', (r) =>
      r.fulfill({ path: path.join(dir, 'game.html'), contentType: 'text/html' }),
    )
    await p.addInitScript(probe)
    if (before) await before(p)
    return p
  }
  try {
    const p = await visit({ viewport: { width: 390, height: 844 }, hasTouch: true }, (p) =>
      // Somebody who played before there was any music, with their own volumes.
      p.addInitScript(() => {
        localStorage['alderwick-prefs'] ??= JSON.stringify({
          audio: { master: 80, effects: 90, ambience: 60 },
        })
      }),
    )
    await p.goto('https://game.test/?map=2d')
    const click = (s) => p.locator('#rows button').filter({ hasText: s }).first().tap({ timeout: 8000 }),
      row = (s) => p.locator('#rows .row').filter({ hasText: s }).first(),
      level = (s) => row(s).locator('output').innerText(),
      back = () => p.tap('#back'),
      peak = () => p.evaluate(() => Math.max(0, ...peaks)),
      clear = () => p.evaluate(() => (peaks.length = sums.length = 0)),
      count = (s) => p.evaluate((s) => heard(s).length, s)
    assert.equal(await p.evaluate(() => !!window.engine), false, 'nothing before the first press')
    await click('Options')
    await click('Sound')
    await p.waitForFunction(() => window.finished && engine.state === 'running')
    for (const [name, text] of [
      ['Everything', '80%'],
      ['Bell, work', '90%'],
      ['Survivor voices', '75%'],
      ['Weather and wildlife', '60%'],
      ['Music', '35%'],
    ])
      assert.equal(await level(name), text, name)
    // A press makes a small sound of its own, so listen from here.
    const struck = await p.evaluate(() => strikes)
    await click('Test the bell')
    await p.waitForFunction(() => peaks.some((x) => x > 0.03))
    assert.equal(await p.evaluate(() => lures), 0)
    assert.equal((await p.evaluate(() => strikes)) - struck, 15)
    console.log('Bell signal, no preview lure. Peak', (await peak()).toFixed(3))
    await row('Music').locator('.dial button').last().tap()
    assert.equal(await level('Music'), '40%')
    await p.waitForFunction(() => heard('pluck').length >= 4)
    await click('Sound on')
    assert.equal(await level('Everything'), 'Off')
    await p.waitForTimeout(450)
    await clear()
    await click('Test the bell')
    await p.waitForTimeout(350)
    assert((await peak()) < 0.0002)
    await p.reload()
    await click('Options')
    await click('Sound')
    assert.equal(await level('Everything'), 'Off')
    assert.equal(await level('Music'), '40%', 'and it is remembered')
    await click('Sound on')
    assert.equal(await level('Everything'), '80%', 'as loud as it was before')
    await p.waitForFunction(() => window.finished)
    await back()
    await back()
    await click('New game')
    await click('Easy')
    await p.waitForFunction(() => window.report?.s?.alive === 8)
    await p.waitForFunction(() => heard('wind').length === 2 && heard('bird|crow|creak').length)
    assert.equal(await count('talk|groan|snarl'), 0)
    for (let i = 0; i < 6; i++) await p.tap('#more')
    assert.equal(await p.textContent('#scale'), '390%')
    await p.waitForFunction(() => heard('talk').length >= 2 && heard('groan|snarl').length, null, {
      timeout: 40000,
    })
    assert(await p.evaluate(() => heard('talk|groan|snarl').every((v) => v.at instanceof StereoPannerNode)))
    await p.tap('#less')
    const voices = await count('talk|groan|snarl')
    await p.waitForTimeout(7300)
    assert.equal(await count('talk|groan|snarl'), voices)
    console.log('Voices only at full zoom, left and right on a page, wind and wildlife all along')
    await p.tap('#toggle')
    await p.waitForTimeout(1100)
    await clear()
    await p.waitForTimeout(250)
    assert((await peak()) < 0.0002, 'silent when paused')
    await p.tap('#toggle')
    await p.evaluate(() => engine.suspend())
    await clear()
    await p.tap('#ring')
    await p.waitForFunction(
      () => report.bell > 150 && engine.state === 'running' && peaks.some((x) => x > 0.04),
    )
    assert.equal(await p.evaluate(() => lures), 1)
    // Everything at once, from the village's own kind of news.
    await clear()
    await p.evaluate(() => {
      const kinds = [
          'wall',
          'shot',
          'blow',
          'bite',
          'fell',
          'lost',
          'breach',
          'scream',
          'thunder',
          'tree',
          'built',
        ],
        frame = { people: new Float32Array(800), zombies: new Float32Array(1600) }
      let n = 0
      window.riot = setInterval(() => {
        const events = kinds.flatMap((k, i) => [k, 40 + 20 * i, 40 + (n % 9) * 12, 0, i, 4])
        lab.audio.update(
          { tick: lab.tick + 0.01 * (n++ % 90) + 0.001, frame, s: lab.s, count: 0, hunting: 9, events },
          true,
        )
      }, 100)
    })
    await p.waitForTimeout(6000)
    await p.evaluate(() => clearInterval(riot))
    const loud = await peak(),
      mean = await p.evaluate(() => 10 * Math.log10(sums.reduce((a, b) => a + b, 0) / sums.length))
    console.log(
      'A riot of everything peaks at ' + loud.toFixed(3) + ', and averages ' + mean.toFixed(1) + ' dB',
    )
    assert(loud > 0.1 && loud < 0.99, 'never clips')
    await p.tap('#settings')
    await click('Save and quit')
    await p.waitForSelector('#page.home')
    await p.waitForTimeout(1100)
    await clear()
    await p.waitForTimeout(340)
    assert((await peak()) < 0.0002, 'silent once it is closed')
    assert.equal(await p.evaluate(() => contexts), 1)
    assert.deepEqual(p.errors, [])
    console.log(
      'Old settings, saved mute, music, pause and exit silence, real mixer and gameplay controls OK',
    )
    await p.close()

    // ------------------------------------------------------------- in a headset
    const q = await visit({ viewport: { width: 360, height: 400 } }, async (q) => {
      const iwer = path.join(path.dirname(require.resolve('iwer/package.json')), 'build/iwer.min.js')
      await q.addInitScript(fs.readFileSync(iwer, 'utf8'))
      await q.addInitScript(() => {
        const d = (window.quest = new IWER.XRDevice(IWER.metaQuest3, { stereoEnabled: false }))
        d.installRuntime({ forceInstall: true })
        d.stereoEnabled = false
        d.position.set(0, 1.5, 0)
      })
    })
    await q.goto('https://game.test/')
    await q.waitForTimeout(600)
    await q.locator('#rows button').filter({ hasText: 'New game' }).first().click()
    await q.locator('#rows button').filter({ hasText: 'Easy' }).first().click()
    await q.waitForFunction(() => lab.s && window.finished)
    await q.click('#enter')
    await q.waitForFunction(() => lab.renderer.xr.isPresenting, null, { timeout: 15000 })
    await q.evaluate(() => lab.go(''))
    await q.waitForTimeout(1500)
    // Somebody fires a gun at each end of the map, and the head turns.
    const fire = (x) =>
      q.evaluate((x) => {
        const was = played.length,
          frame = { people: new Float32Array(800), zombies: new Float32Array(1600) }
        lab.audio.update(
          { tick: lab.tick + 0.5, frame, s: lab.s, count: 0, events: ['shot', x, 96, 0, 0, 4] },
          false,
        )
        const v = played.slice(was).find((v) => v.name === 'shot')
        if (!v) return null
        window.last = v.at
        window.from = x
        return { model: v.at.panningModel, x: v.at.positionX.value, z: v.at.positionZ.value }
      }, x)
    const aim = () =>
      q.evaluate(() => {
        const to = lab.root.localToWorld(new lab.T.Vector3((from - 144) * 0.003, 0, 0.01)),
          eye = lab.head.matrixWorldInverse
        to.applyMatrix4(eye)
        return {
          off: to.distanceTo(
            new lab.T.Vector3(last.positionX.value, last.positionY.value, last.positionZ.value),
          ),
          x: to.x,
        }
      })
    const west = await fire(20)
    await q.waitForTimeout(400)
    const east = await fire(268)
    assert(west && east, 'both are heard')
    assert.deepEqual([west.model, east.model], ['HRTF', 'HRTF'])
    assert(west.x < -0.1 && east.x > 0.1 && west.z < 0, JSON.stringify([west, east]))
    await q.evaluate(() => quest.quaternion.set(0, 0.383, 0, 0.924))
    await q.waitForTimeout(450)
    const turned = await aim()
    assert(
      turned.off < 0.08,
      'it stays where it is when the head turns, within ' + turned.off.toFixed(3) + ' m',
    )
    assert(turned.x > east.x, 'further to the right once the head has turned left')
    assert(
      await q.evaluate(() => heard('wind').slice(-1)[0].at instanceof StereoPannerNode),
      'the wind is all round',
    )
    assert.deepEqual(q.errors, [])
    console.log('In a pretend Quest 3 a shot is placed round the head, and stays put when the head turns')
  } finally {
    await browser.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})()
