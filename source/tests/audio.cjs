// Real Web Audio graph and worker in an isolated page. Probe the mixer rather
// than depending on a physical output device or a headless browser's speakers.
const assert = require('node:assert/strict'),
  { chromium } = require('playwright'),
  path = require('node:path')
;(async () => {
  const chrome = process.env.TEST_CHROMIUM === 'server' ? require('@sparticuz/chromium') : null
  const browser = await chromium.launch(
    chrome ? { args: chrome.args, executablePath: await chrome.executablePath() } : {},
  )
  try {
    const p = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
    const errors = []
    p.on('pageerror', (err) => {
      errors.push(err.message)
      console.error(err.message.slice(0, 200))
    })
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 200))
    })
    await p.route('http://game.test/**', (r) =>
      r.fulfill({
        path: process.env.GAME_FILE || path.resolve(__dirname, '../../index.html'),
        contentType: 'text/html',
      }),
    )
    await p.addInitScript(() => {
      window.sounds = []
      window.peaks = []
      window.pans = []
      window.strikes = 0
      window.lures = 0
      const keys = new Map(),
        samples = new WeakMap()
      const Base = Worker
      window.Worker = class extends Base {
        constructor(...args) {
          super(...args)
          this.addEventListener('message', ({ data: d }) => {
            if (d.key && d.buf) keys.set(d.buf.length, d.key)
            if (d.done) window.finished = true
            if (d.s) window.report = d
          })
        }
        postMessage(d, ...t) {
          if (d.bell) window.lures++
          super.postMessage(d, ...t)
        }
      }
      const AC = window.AudioContext
      window.AudioContext = class extends AC {
        constructor(...args) {
          super(...args)
          window.engine = this
        }
        createDynamicsCompressor() {
          const n = super.createDynamicsCompressor(),
            a = this.createAnalyser()
          a.fftSize = 4096
          n.connect(a)
          const buf = new Float32Array(a.fftSize)
          setInterval(() => {
            a.getFloatTimeDomainData(buf)
            peaks.push(Math.max(...buf))
          }, 40)
          return n
        }
        createOscillator() {
          window.strikes++
          return super.createOscillator()
        }
        createStereoPanner() {
          const v = super.createStereoPanner()
          window.pans.push(v)
          return v
        }
        createBuffer(...args) {
          const b = super.createBuffer(...args)
          samples.set(b, keys.get(b.length))
          return b
        }
        createBufferSource() {
          const n = super.createBufferSource(),
            start = n.start.bind(n)
          n.start = (...args) => {
            sounds.push(samples.get(n.buffer))
            start(...args)
          }
          return n
        }
      }
    })
    await p.goto('http://game.test/?map=2d')
    const click = (s) => p.locator('#rows button').filter({ hasText: s }).first().tap({ timeout: 8000 })
    const row = (s) => p.locator('#rows .row').filter({ hasText: s }).first()
    const back = () => p.tap('#back')
    const level = () => row('Everything').locator('output').innerText()
    const peak = () => p.evaluate(() => Math.max(...peaks))
    const clear = () => p.evaluate(() => (peaks.length = 0))
    assert.equal(await p.evaluate(() => !!window.engine), false)
    await click('Options')
    await click('Sound')
    await p.waitForFunction(() => window.finished && engine.state === 'running')
    // A press makes a small sound of its own, so listen from here.
    const struck = await p.evaluate(() => strikes)
    await click('Test the bell')
    await p.waitForFunction(() => peaks.some((x) => x > 0.03))
    assert.equal(await p.evaluate(() => lures), 0)
    assert.equal((await p.evaluate(() => strikes)) - struck, 15)
    console.log('Bell signal, no preview lure. Peak', await peak())
    await row('Everything').locator('.dial button').first().tap()
    assert.equal(await level(), '70%')
    await click('Sound on')
    assert.equal(await level(), 'Off')
    await p.waitForTimeout(450)
    await clear()
    await click('Test the bell')
    await p.waitForTimeout(350)
    assert((await peak()) < 0.0002)
    assert.equal(await p.evaluate(() => JSON.parse(localStorage['alderwick-prefs']).audio.master), 0)
    await p.reload()
    await click('Options')
    await click('Sound')
    assert.equal(await level(), 'Off')
    await click('Sound on')
    assert.equal(await level(), '70%', 'as loud as it was before')
    await p.waitForFunction(() => window.finished)
    await back()
    await back()
    await click('New game')
    await click('Easy')
    await p.waitForFunction(() => window.report?.s?.alive === 8)
    const voices = () => p.evaluate(() => sounds.filter((s) => /^(talk|groan)/.test(s)).length)
    await p.waitForFunction(() => sounds.includes('wind1') && sounds.some((s) => s?.startsWith('bird')))
    assert.equal(await voices(), 0)
    for (let i = 0; i < 5; i++) await p.tap('#more')
    assert.equal(await p.textContent('#scale'), '373%')
    await p.waitForTimeout(3100)
    assert.equal(await voices(), 0)
    await p.tap('#more')
    assert.equal(await p.textContent('#scale'), '390%')
    await p.waitForFunction(
      () =>
        sounds.filter((s) => s?.startsWith('talk')).length >= 2 &&
        sounds.some((s) => s?.startsWith('groan')) &&
        sounds.includes('wind1') &&
        sounds.some((s) => s?.startsWith('bird')),
    )
    console.log('Live population and ambience', await p.evaluate(() => sounds.join(', ')))
    assert(
      await p.evaluate(() =>
        pans
          .slice(2)
          .some((p) => Math.abs(p.pan.value) > 0.01 && Math.abs(Math.abs(p.pan.value) - 0.73) > 0.001),
      ),
    )
    await p.tap('#less')
    const heard = await voices()
    await p.waitForTimeout(7300)
    assert.equal(await voices(), heard)
    await p.tap('#more')
    await p.waitForFunction((n) => sounds.filter((s) => /^(talk|groan)/.test(s)).length > n, heard)
    // On a phone home is closer than the whole map. Pressed again, it is all of it.
    await p.tap('#home')
    assert.equal(await p.textContent('#scale'), '150%')
    await p.tap('#home')
    assert.equal(await p.textContent('#scale'), '100%')
    console.log(
      'Voices silent at normal and partial zoom, active at 390%, stopped on zoom out, restarted at maximum',
    )
    await p.tap('#toggle')
    await p.waitForTimeout(430)
    await clear()
    await p.waitForTimeout(250)
    assert((await peak()) < 0.0002)
    await p.tap('#toggle')
    await p.evaluate(() => engine.suspend())
    await clear()
    await p.tap('#ring')
    await p.waitForFunction(
      () => report.bell > 150 && engine.state === 'running' && peaks.some((x) => x > 0.04),
    )
    assert.equal(await p.evaluate(() => lures), 1)
    console.log('Pause, gesture resume and gameplay bell with lure OK')
    await p.tap('#settings')
    await click('Options')
    await click('Sound')
    await click('Test the bell')
    assert.equal(await p.evaluate(() => lures), 1)
    await back()
    await back()
    await click('Save and quit')
    await p.waitForSelector('#page.home')
    await p.waitForTimeout(420)
    await clear()
    await p.waitForTimeout(340)
    assert((await peak()) < 0.0002)
    assert.deepEqual(errors, [])
    console.log('Saved mute, exit silence, real mixer and gameplay controls OK')
  } finally {
    await browser.close()
  }
})()
