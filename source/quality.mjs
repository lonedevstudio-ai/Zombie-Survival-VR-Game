// Hold a steady frame rate. In a headset the picture starts sharp and gives up
// detail at the edges first, then grass and soft shadows, then overall sharpness,
// only while frames are late. `detail` is 2 for everything, 1 without the grass
// and soft edges, and 0 for plain colours as well.
const HEADSET = {
  sharp: { foveation: 0, scale: 1, detail: 2 },
  light: { foveation: 1, scale: 1, detail: 0 },
  steps: [
    { foveation: 0.33, scale: 1, detail: 2 },
    { foveation: 0.7, scale: 1, detail: 2 },
    { foveation: 1, scale: 0.9, detail: 1 },
    { foveation: 1, scale: 0.78, detail: 1 },
    { foveation: 1, scale: 0.66, detail: 0 },
  ],
}
// A page has no edges to give up, so it draws fewer dots instead.
export const PAGE = {
  sharp: { scale: 1, detail: 2 },
  light: { scale: 0.7, detail: 0 },
  steps: [
    { scale: 1, detail: 2 },
    { scale: 0.8, detail: 2 },
    { scale: 0.7, detail: 1 },
    { scale: 0.6, detail: 0 },
    { scale: 0.5, detail: 0 },
  ],
}
const WINDOW = 144
export function governor({ level, sharp, light, steps: STEPS } = {}) {
  const times = new Float32Array(WINDOW)
  let step = 0,
    n = 0,
    calm = 0,
    settle = 0,
    held = 0,
    worst = 0,
    clock = 0,
    good = 0,
    resolution = 1.2,
    picture = 'auto'
  sharp ??= HEADSET.sharp
  light ??= HEADSET.light
  STEPS ??= HEADSET.steps
  const apply = () => level(picture === 'sharp' ? sharp : picture === 'light' ? light : STEPS[step])
  return {
    get step() {
      return step
    },
    // Quest 3 draws 1680 by 1760 for each eye at 1.0. Its screens have about
    // 1.25 times that, so small text gains a lot from going a little higher.
    begin(kind = 'auto', learned) {
      picture = kind
      resolution =
        kind === 'sharp' ? 1.35 : kind === 'light' ? 0.9 : Math.min(1.25, Math.max(0.9, learned || 1.2))
      return resolution
    },
    start() {
      step = n = calm = held = worst = clock = good = 0
      settle = 2500
      apply()
    },
    sample(ms) {
      if (picture !== 'auto' || !(ms > 0) || ms > 400) return
      clock += ms
      // Ignore the moments after entering VR or changing level.
      if (settle > 0) {
        settle -= ms
        return
      }
      times[n++] = ms
      if (n < WINDOW) return
      n = 0
      const usual = Float32Array.from(times).sort()[WINDOW >> 1],
        due = Math.min(14.2, Math.max(8.2, usual)),
        late = times.reduce((sum, t) => sum + (t > due * 1.45 ? 1 : 0), 0) / WINDOW
      if (late > 0.1) {
        calm = 0
        if (step < STEPS.length - 1) {
          step++
          worst = Math.max(worst, step)
          // Do not climb straight back to a level that has just failed.
          held = clock + 45000 * worst
          settle = 700
          apply()
        }
      } else if (late < 0.015) {
        calm++
        if (!step) good += WINDOW
        if (step && calm >= 6 && clock > held) {
          step--
          calm = 0
          settle = 700
          apply()
        }
      } else calm = 0
    },
    // What to begin with next time on this headset.
    end() {
      if (picture !== 'auto') return resolution
      if (worst >= 2) return Math.max(0.9, resolution - 0.1)
      return good > 72 * 120 ? Math.min(1.25, resolution + 0.05) : resolution
    },
  }
}
