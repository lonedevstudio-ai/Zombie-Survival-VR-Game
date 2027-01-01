import { SURVIVORS } from './layout.mjs'
import { levels, gameMinutes, names, title, BITE_DAMAGE } from './economy.mjs'
import { beds, population, protectedSite, skill, sleeping } from './rules.mjs'
import { professions } from './catalog.mjs'

export const defaults = () => ({
  evolution: { enabled: true, speed: [3, 60], health: [5, 100], damage: [5, 100] },
  family: {
    growth: true,
    chance: 40,
    maturation: 1,
    capacity: SURVIVORS,
    comfort: 1,
    medical: 1,
    happiness: 65,
  },
  // How many set out, or 0 for as many as the level says.
  start: { people: 0 },
  // Rain, fog and storms.
  weather: true,
})
// There used to be room for 36. Whoever left that as it was wants the most there
// can be, not 36.
export function widen(o) {
  if (o?.family?.capacity === 36) o.family.capacity = SURVIVORS
  return o
}
export const stages = ['Newborn', 'Child', 'Teenager', 'Adult']
export const lifeStage = (hours) => (hours < 24 ? 0 : hours < 72 ? 1 : hours < 120 ? 2 : 3)
export const atTime = (s, t) => gameMinutes(t, s.clockOffset)
export function modifiers(cfg, days) {
  const rate = (key) => 1 + (cfg.enabled ? Math.min(cfg[key][1], days * cfg[key][0]) : 0) / 100
  return { days, speed: rate('speed'), health: rate('health'), damage: rate('damage') }
}
export function evolve(s, sim, force = false, tick = sim.tick) {
  const days = Math.floor(atTime(s, tick) / 1440)
  const changed = force || days !== s.evolution?.days
  if (changed) {
    s.evolution = modifiers(s.settings.evolution, days)
    sim.zombieSpeed = levels[s.level].speed * s.evolution.speed
  }
  const m = s.evolution
  for (let k = sim.people; k < sim.count; k++) {
    const a = sim.agents[k]
    if (!changed && a.evolved === days) continue
    a.type ??= 'Shambler'
    a.baseSpeed ??= 1
    a.baseHealth ??= 100
    a.baseDamage ??= BITE_DAMAGE
    const prior = a.maxHP ?? a.baseHealth
    a.maxHP = a.baseHealth * m.health
    a.hp = a.dead
      ? 0
      : a.hp == null
        ? a.wounded
          ? prior * 0.5
          : a.maxHP
        : a.hp >= prior
          ? a.maxHP
          : Math.min(a.hp, a.maxHP)
    a.attack = a.baseDamage * levels[s.level].damage * m.damage
    a.evolved = days
  }
}
export const capacity = (s) => Math.min(beds(s), s.settings.family.capacity)
export const residents = (s) => population(s) + s.young.length
export const reservedPeople = (s) => residents(s) + s.pregnancies.length
export function initialise(s, sim, settings) {
  const d = defaults(),
    o = s.settings ?? settings ?? d
  s.settings = widen({
    evolution: { ...d.evolution, ...o.evolution },
    family: { ...d.family, ...o.family },
    start: { ...d.start, ...o.start },
    weather: o.weather ?? d.weather,
  })
  s.young ??= []
  s.pregnancies ??= []
  s.uid ??= 100
  s.nextCheck ??= Math.floor(atTime(s, sim.tick) / 360 + 1) * 360
  for (const [i, c] of s.crew.entries()) {
    c.uid ??= i + 1
    c.born ??= -(18 + (i % 20)) * 365 * 1440
    c.happiness ??= 65
    c.adult ??= true
  }
  evolve(s, sim, true)
}
export const residential = (q) => !!q.residence || q.sector === 6
function clinicFor(s) {
  return s.sites.findIndex(
    (q, id) =>
      q.sector === 2 &&
      !q.off &&
      protectedSite(q) &&
      q.bench[0] >= s.settings.family.medical &&
      q.local.Medicine > 0 &&
      s.crew.some(
        (c, i) =>
          s.hp[i] &&
          !s.care[i] &&
          s.jobs[i]?.id === id &&
          s.jobs[i].arrived &&
          (['Doctor', 'Nurse'].includes(c.role) || skill(c, 'Doctor') >= 2 || skill(c, 'Nurse') >= 2),
      ),
  )
}
export function suitability(s, id) {
  const q = s.sites[id],
    cfg = s.settings.family
  if (!cfg.growth || !cfg.chance) return 'Having children is disabled in Family settings'
  if (!residential(q)) return 'Needs a residential wing, or a Barracks'
  if (!protectedSite(q) || q.integrity < 40) return 'Repair the walls to at least 40 strength'
  if (!q.nursery) return 'Needs a nursery'
  if (reservedPeople(s) >= capacity(s)) return 'Not enough beds or population capacity'
  const occupied = [...s.young, ...s.pregnancies].filter((p) => p.id === id).length
  if (sleeping(q) < 2 + cfg.comfort + occupied) return 'Needs ' + (2 + cfg.comfort + occupied) + ' beds here'
  if (!(q.local.Food >= 4 && q.local.Water >= 4)) return 'Needs 4 food and 4 water here'
  if (clinicFor(s) < 0)
    return 'Needs a clinic with a nurse or doctor, medicine and a rank ' + cfg.medical + ' bed'
  return ''
}
export const adultAge = (c, time) => Math.max(18, Math.floor((time - c.born) / (365 * 1440)))
export const remaining = (p, time) => Math.max(0, Math.ceil((p.due - time) / 60))
export function populationTick(s, sim, town, note) {
  const now = atTime(s, sim.tick),
    cfg = s.settings.family
  for (let i = s.pregnancies.length - 1; i >= 0; i--) {
    const p = s.pregnancies[i]
    if (!s.hp[p.parent] || s.crew[p.parent]?.uid !== p.parents[0]) {
      s.pregnancies.splice(i, 1)
      continue
    }
    if (now + 1e-8 < p.due) continue
    s.pregnancies.splice(i, 1)
    s.young.push({ uid: s.uid++, id: p.id, parents: p.parents, born: p.due, age: 0, last: p.due, lessons: 0 })
    s.tale.born++
    note('A baby has been born at ' + title(p.id, s.sites[p.id]))
  }
  for (let k = s.young.length - 1; k >= 0; k--) {
    const child = s.young[k]
    // Whoever went without yesterday hardly grows today.
    child.age += Math.max(0, now - child.last) * cfg.maturation * (child.cared === false ? 0.25 : 1)
    child.last = now
    if (child.age + 1e-6 >= 7200) {
      const role = professions[child.uid % professions.length]
      if (town.recruit(child.id, child)) {
        s.young.splice(k, 1)
        note('A child has grown up and joined the crew as a ' + role)
      }
    }
  }
  if (now < s.nextCheck) return
  s.nextCheck = (Math.floor(now / 360) + 1) * 360
  const first = s.sites.findIndex((q) => residential(q) && protectedSite(q)),
    neglected = new Set(s.young.flatMap((y) => (y.cared === false ? y.parents : [])))
  for (const [i, c] of s.crew.entries()) {
    if (!s.hp[i]) continue
    const q = s.sites[c.home] || s.sites[first]
    c.happiness = Math.min(
      100,
      Math.max(
        0,
        35 +
          (q && protectedSite(q) ? 18 : 0) +
          (c.hungry ? -18 : 11) +
          (c.dry ? -15 : 10) +
          (s.hp[i] === 100 ? 10 : -10) +
          (first >= 0 ? 10 : 0) +
          (q?.school ? 5 : 0) -
          (neglected.has(c.uid) ? 25 : 0) -
          (s.care[i] ? 12 : 0),
      ),
    )
  }
  if (sim.tick >= 1 && Math.floor(now / 360) % 4 === 0) {
    for (const child of s.young) {
      const q = s.sites[child.id],
        was = child.cared
      child.cared = !!(q.nursery && q.local.Food > 0 && q.local.Water > 0)
      if (!child.cared && was !== false)
        note('A child at ' + title(child.id, q) + ' has had nothing to eat or drink today')
      if (child.cared) {
        q.local.Food--
        q.local.Water--
        if (q.school && child.age >= 1440)
          child.lessons += s.jobs.some(
            (j, i) => j?.id === child.id && j.arrived && s.crew[i].role === 'Researcher',
          )
            ? 3
            : 1
      }
    }
  }
  if (!cfg.growth || !cfg.chance) return
  for (const [id, q] of s.sites.entries()) {
    if (suitability(s, id)) continue
    const candidates = []
    for (const [i, c] of s.crew.entries()) {
      if (
        c.adult !== true ||
        s.hp[i] < 85 ||
        s.care[i] ||
        c.happiness < cfg.happiness ||
        c.hungry ||
        c.dry ||
        c.restUntil > now
      )
        continue
      if (c.home !== -1 && c.home !== id) continue
      if (s.pregnancies.some((p) => p.parents.includes(c.uid))) continue
      // Each adult decides independently. No player command can pair residents.
      if (sim.rand() < c.happiness / 100) candidates.push(i)
    }
    const i = candidates[0],
      a = s.crew[i]
    if (!a) continue
    const k = candidates.find(
      (j) =>
        j !== i &&
        !a.parents?.includes(s.crew[j].uid) &&
        !s.crew[j].parents?.includes(a.uid) &&
        !a.parents?.some((uid) => s.crew[j].parents?.includes(uid)),
    )
    if (k == null || sim.rand() * 100 >= cfg.chance) continue
    const b = s.crew[k],
      clinic = clinicFor(s)
    const hours = 24 + Math.floor(sim.rand() * 25)
    const due = now + hours * 60
    s.pregnancies.push({ id, parent: i, parents: [a.uid, b.uid], due, start: now, hours })
    a.restUntil = b.restUntil = due + 1440
    q.local.Food -= 2
    q.local.Water -= 2
    s.sites[clinic].local.Medicine--
    note(
      names[i] +
        ' and ' +
        names[k] +
        ' are expecting a baby in ' +
        Math.ceil((due - now) / 60) +
        ' game hours',
    )
  }
}
