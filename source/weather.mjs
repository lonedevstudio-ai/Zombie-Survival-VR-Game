// The weather. It is worked out from the hour and a number each village keeps, so
// there is nothing to save, and a reloaded game has the same sky it left.
//
// Rain hides people: zombies see and hear less of them, and barrels at every base
// fill up. Fog hides everybody from everybody. Thunder calls zombies to wherever
// it strikes, which can save a base or ruin a trip.
import { cycle } from './economy.mjs'

// The sky changes every three hours, and takes about half of one to do it.
export const SPELL = cycle / 8
const TURN = 0.16
// How far off thunder draws zombies, in metres.
export const THUNDER = 48
export const skies = {
  clear: { title: 'Clear', icon: 'sun', cloud: 0.3, rain: 0, fog: 0, wind: 0.8 },
  cloudy: { title: 'Cloudy', icon: 'cloud', cloud: 0.75, rain: 0, fog: 0, wind: 1.1 },
  rain: { title: 'Rain', icon: 'rain', cloud: 1, rain: 1, fog: 0.12, wind: 1.3 },
  storm: { title: 'Storm', icon: 'storm', cloud: 1, rain: 1, fog: 0.16, wind: 2 },
  fog: { title: 'Fog', icon: 'fog', cloud: 0.5, rain: 0, fog: 1, wind: 0.25 },
}
export const says = {
  clear: 'A clear sky. Everybody sees and hears as far as they can.',
  cloudy: 'Cloudy. It makes no difference to anybody.',
  rain: 'Zombies see and hear less in the rain, and barrels at your bases fill with water.',
  storm: 'Rain, and thunder that calls zombies to wherever it strikes.',
  fog: 'Nobody sees far in fog. That goes for zombies too.',
}
// What to say when it changes, if it matters.
export const news = {
  rain: 'It has started to rain. Zombies see and hear less, and water barrels fill',
  storm: 'A storm is breaking. Thunder draws zombies to wherever it strikes',
  fog: 'Fog is rolling in. Nobody can see far, zombies included',
}
const roll = (salt, n) => {
  let h = (Math.imul(salt + 1, 0x9e3779b1) ^ Math.imul(n + 7, 0x85ebca6b)) >>> 0
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296
}
// The sky for one stretch of three hours, counting from the first morning.
export function spell(salt, n) {
  // The first day is fine until the evening.
  if (n < 4) return 'clear'
  const r = roll(salt, n),
    hour = (6 + 3 * n) % 24
  // Fog comes in the small hours and is gone by nine.
  if (hour < 9 && r < 0.2) return 'fog'
  if (r > 0.95) return 'storm'
  // Wet weather hangs about.
  const before = n > 4 ? roll(salt, n - 1) : 0
  if (r > (before > 0.78 ? 0.55 : 0.8)) return 'rain'
  return r > 0.52 ? 'cloudy' : 'clear'
}
const smooth = (x) => x * x * (3 - 2 * x)
// The sky at one moment, part way from one to the next while it changes.
export function weather(s, tick) {
  if (s?.settings?.weather === false) return { key: 'clear', ...skies.clear }
  const at = Math.max(0, tick + (s?.clockOffset || 0)) / SPELL,
    n = Math.floor(at),
    now = spell(s?.salt || 0, n),
    then = spell(s?.salt || 0, n + 1),
    k = smooth(Math.max(0, (at - n - 1 + TURN) / TURN)),
    key = k < 0.5 ? now : then,
    out = { key, title: skies[key].title, icon: skies[key].icon }
  for (const part of ['cloud', 'rain', 'fog', 'wind'])
    out[part] = skies[now][part] + (skies[then][part] - skies[now][part]) * k
  return out
}
// How far zombies see and hear in it, and how far people do, against a clear day.
export const sight = (w) => (1 - 0.3 * w.rain) * (1 - 0.45 * w.fog)
export const hearing = (w) => 1 - 0.4 * w.rain
export const lookout = (w) => 1 - 0.35 * w.fog
