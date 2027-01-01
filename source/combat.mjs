// Bites, blows, shots, and the walls in between. Called once a tick.
import { names, title, daytime, refill, levels } from './economy.mjs'
import { nodes, SURVIVORS } from './layout.mjs'
import { protectedSite, groupOf, arms } from './rules.mjs'
import { armed, fires, blow, shot, stops, wear, word, guns, hands } from './kit.mjs'
import { win } from './mindset.mjs'
import { yardAt, beside, closeTo, along } from './yards.mjs'
import { closest, inField, middle } from './field.mjs'
import { breed } from './horde.mjs'
import { bearing } from './sim.mjs'
export const REACH = 2.4,
  BITE = 1.9
// Ticks between one person's blows, one person's shots and one zombie's bites.
export const SWING = 14,
  RELOAD = 18,
  CHEW = 24,
  GRIP = 12,
  AT_FENCE = 1.3,
  range = [7, 9, 12, 16],
  // How far off a gunshot brings them.
  SHOT_HEARD = 35,
  // What a cornered person can do with bare hands.
  FISTS = 18,
  // How close the rest of a group must be to see one of them bitten.
  WITNESS = 15,
  // How long before a screamer can scream again.
  HOARSE = 240
export function combat(s, B, sim, { note, lost, town, leave }) {
  const d = sim.data
  const away = (a, z) => {
    a.goal = (z * 7 + sim.tick) % nodes.length
    a.until = 0
  }
  // Whoever is standing still turns to face the one they are dealing with.
  function towards(i, z) {
    const way = bearing(d[z * 9] - d[i * 9], d[z * 9 + 1] - d[i * 9 + 1])
    sim.agents[i].facing = way
    return way
  }
  function fell(z) {
    const a = sim.agents[z]
    sim.event('fell', d[z * 9], d[z * 9 + 1], a.seen?.[2] ?? 0, z - sim.people)
    Object.assign(a, { dead: true, busy: true, safe: true, hp: 0, stun: 0, hold: 0 })
    s.kills = (s.kills || 0) + 1
    if (!(s.nextSpawn > sim.tick))
      s.nextSpawn = sim.tick + refill(s.level, daytime(sim.tick, s.clockOffset).night, s.limit)
  }
  // It lets go of whoever it had hold of. They are free, unless another one has
  // hold of them as well.
  function loosen(z) {
    const a = sim.agents[z],
      i = a.grip
    a.grip = -1
    if (!(i >= 0)) return
    let until = 0
    for (let k = sim.people; k < sim.count; k++)
      if (sim.agents[k].grip === i) until = Math.max(until, letsGo(sim.agents[k]))
    sim.agents[i].held = until
  }
  const letsGo = (a) => a.bite - CHEW + GRIP
  // Knock it back and leave it reeling. It comes straight on again after that.
  function strike(z, i, damage) {
    const a = sim.agents[z],
      t = sim.tick,
      steady = arms(s)
    sim.agents[i].swing = t + 4
    a.hp = Math.max(0, a.hp - damage)
    a.wounded = true
    loosen(z)
    if (!a.hp) {
      const h = sim.agents[i],
        news = h.stand && !h.safe && win(s.mind, h.last ? 2 : 1)
      if (news) note(news)
      return fell(z)
    }
    // Some shake it off sooner than others, and a big one hardly feels it.
    const solid = 1 - breed(a).steady
    a.stun = t + Math.round((6 + Math.floor(sim.rand() * 7) + 4 * steady) * solid)
    const k = z * 9,
      x = d[k] - d[i * 9],
      y = d[k + 1] - d[i * 9 + 1],
      n = Math.hypot(x, y) || 1,
      to = [d[k] + (x / n) * 0.6 * solid, d[k + 1] + (y / n) * 0.6 * solid]
    if (n < 4 && sim.ground?.clear(d[k], d[k + 1], ...to)) {
      d[k] = to[0]
      d[k + 1] = to[1]
    }
  }
  function worn(i, slot) {
    const gone = wear(s.crew[i].kit, slot)
    if (gone) note(names[i] + "'s " + word(gone) + ' has worn out')
  }
  // A shot carries. With a blade or club to hand, people keep quiet when that
  // gives them the better chance: one blow will finish it, or there are others
  // about who would come to the noise. Hurt, cornered or crowded, they shoot.
  function quietly(i, z) {
    const h = sim.agents[i],
      kit = s.crew[i].kit
    if (!kit?.hand || h.last || s.hp[i] <= 40) return false
    let close = 0,
      others = 0
    for (let k = sim.people; k < sim.count; k++) {
      const a = sim.agents[k]
      if (a.dead || a.riseUntil) continue
      const r = Math.hypot(d[k * 9] - d[i * 9], d[k * 9 + 1] - d[i * 9 + 1])
      if (r < 5) close++
      else if (r < SHOT_HEARD && k !== z) others++
    }
    return close <= 2 && (others >= 2 || hands[kit.hand[0]].blow >= sim.agents[z].hp)
  }
  // One survivor against one zombie. True if they did something about it. An empty
  // gun still makes a club, and in a last stand so do bare hands.
  function fight(i, z, r, reach, slow = 1) {
    const h = sim.agents[i],
      kit = s.crew[i].kit,
      t = sim.tick,
      force = blow(kit) || (h.last ? FISTS : 0)
    if (h.ready > t || !force) return false
    // Fear lends them speed.
    if (h.last) slow = 0.8
    if (fires(kit) && r < reach && !quietly(i, z)) {
      sim.noise(d[i * 9], d[i * 9 + 1], SHOT_HEARD, 90)
      kit.ammo--
      h.ready = t + Math.round(RELOAD * slow)
      const way = towards(i, z)
      // From a window `r` says nothing about how far off it is.
      sim.event(
        'shot',
        d[i * 9],
        d[i * 9 + 1],
        way,
        i,
        Math.hypot(d[z * 9] - d[i * 9], d[z * 9 + 1] - d[i * 9 + 1]),
      )
      strike(z, i, shot(kit))
      worn(i, 'gun')
      if (arms(s) === 3)
        for (let k = sim.people; k < sim.count; k++)
          if (
            k !== z &&
            !sim.agents[k].busy &&
            Math.hypot(d[z * 9] - d[k * 9], d[z * 9 + 1] - d[k * 9 + 1]) < 5
          )
            sim.agents[k].stun = t + 16
      return true
    }
    if (r > REACH) return false
    h.ready = t + Math.round(SWING * slow)
    sim.event('blow', d[z * 9], d[z * 9 + 1], towards(i, z), i)
    strike(z, i, force)
    if (blow(kit)) worn(i, kit.hand ? 'hand' : 'gun')
    return true
  }
  // Indoors with them, or near enough outside to see it.
  const witnessed = (i) => {
    const { inside } = sim.agents[i]
    return groupOf(s, i)?.members.some((k) => {
      if (k === i || !s.hp[k] || (sim.agents[k].inside ?? -1) !== (inside ?? -1)) return false
      const [x, y, u, v] = [d[i * 9], d[i * 9 + 1], d[k * 9], d[k * 9 + 1]]
      return inside >= 0 || (Math.hypot(u - x, v - y) < WITNESS && (!sim.sight || sim.sight(x, y, u, v)))
    })
  }
  function hurt(i, amount) {
    const care = (s.care[i] ??= { infected: false }),
      kit = s.crew[i].kit,
      damage = amount * (1 - stops(kit))
    // Nobody can hide a second bite while the first is still bleeding.
    if (care.hidden) {
      delete care.hidden
      delete care.shown
    }
    sim.event('bite', d[i * 9], d[i * 9 + 1], sim.agents[i].facing, i)
    if (kit?.armour) worn(i, 'armour')
    s.hp[i] = Math.max(0, Math.round((s.hp[i] - damage) * 100) / 100)
    note(names[i] + ' was hit and lost ' + Math.ceil(damage) + ' health')
    if (sim.rand() < (s.learned.medicine2 ? 0.54 : 0.65) && !care.infected) {
      care.infected = true
      care.since = sim.tick
    }
    // A bite cannot be hidden from a group that saw it happen.
    if (care.infected && !care.shown && s.hp[i] && witnessed(i)) {
      care.shown = true
      note('The group saw ' + names[i] + ' get bitten, and is telling everyone')
    }
    if (!s.hp[i]) lost(i)
  }
  // One zombie dealt with indoors, at close quarters. A weapon decides how often
  // that goes wrong.
  function scuffle(i) {
    const kit = s.crew[i].kit,
      odds = !armed(kit) ? 0.4 : fires(kit) ? 0.08 : kit.hand?.[0] === 'Gear' ? 0.12 : 0.2
    s.kills = (s.kills || 0) + 1
    if (fires(kit)) {
      kit.ammo--
      worn(i, 'gun')
    } else if (kit?.hand) {
      worn(i, 'hand')
      if (kit.hand) worn(i, 'hand')
    }
    if (sim.rand() < odds) hurt(i, 10 * levels[s.level].damage * s.evolution.damage)
  }
  // Every walled base, with whoever is inside and able to defend it.
  function forts(night) {
    const list = []
    s.sites.forEach((q, id) => {
      if (!protectedSite(q)) return
      const m = q.mods,
        crew = []
      let guard = false
      for (let i = 0; i < sim.people; i++) {
        const j = s.jobs[i],
          a = sim.agents[i]
        if (!s.hp[i] || !a.safe || s.care[i]?.arrived) continue
        if (!(j?.arrived && j.id === id) && a.escape?.id !== id) continue
        const duty = j?.op === 'guard' && j.id === id && j.arrived
        guard ||= duty
        if (armed(s.crew[i].kit)) crew.push({ i, duty })
      }
      const extra =
        (m.Towers ? 2 : 0) +
        (m.Alarms ? 1 : 0) +
        (m.Lights && night && q.powered ? 3 : 0) +
        (m.PoweredGates && q.powered ? 1 : 0) +
        (guard ? 2 + Number(!!m.Posts) : 0) +
        (town.buff('watch', id) || town.buff('command', id) ? 2 : 0)
      // Guards fight first, and faster.
      crew.sort((a, b) => b.duty - a.duty)
      list.push({
        id,
        reach: [0, 1.5, 3, 4.5, 7][q.wall] + extra,
        guard,
        crew,
      })
    })
    return list
  }
  // Somebody who died indoors is up again, shut in with whoever else is there.
  function shutIn() {
    const t = sim.tick
    for (const z of [...(s.loose || [])]) {
      if (t < z.from) continue
      const inside = s.hp.flatMap((hp, i) => (hp && sim.agents[i].inside === z.id ? [i] : []))
      const gone = () => (s.loose = s.loose.filter((v) => v !== z))
      if (!inside.length) {
        gone()
        leave(z.id)
        continue
      }
      for (const i of inside) {
        const h = sim.agents[i],
          kit = s.crew[i].kit
        if (z.hp <= 0 || h.ready > t || !armed(kit)) continue
        h.ready = t + SWING
        h.swing = t + 4
        z.hp -= blow(kit)
        worn(i, kit.hand ? 'hand' : 'gun')
      }
      if (z.hp <= 0) {
        gone()
        s.kills = (s.kills || 0) + 1
        note('The one loose in ' + title(z.id, s.sites[z.id]) + ' is dead')
      } else if (!(z.bite > t)) {
        z.bite = t + CHEW
        hurt(inside[Math.floor(sim.rand() * inside.length)], 12 * levels[s.level].damage * s.evolution.damage)
      }
    }
  }
  // Where everybody who can be reached is, so that a street full of zombies does
  // not have to ask each person in turn.
  const px = new Float64Array(SURVIVORS),
    py = new Float64Array(SURVIVORS),
    who = new Int32Array(SURVIVORS)
  // Is it after somebody it can walk straight up to? Then the fence can wait.
  function within(z, a) {
    const h = a.mode === 3 && sim.agents[a.threat]
    if (!h || h.safe || h.yard !== a.yard) return false
    const [x, y, u, v] = [d[z * 9], d[z * 9 + 1], d[a.threat * 9], d[a.threat * 9 + 1]]
    return !sim.ground || sim.ground.clear(x, y, u, v, true)
  }
  function tick() {
    shutIn()
    const t = sim.tick,
      night = daytime(t, s.clockOffset).night,
      walls = forts(night)
    const byId = new Map(walls.map((w) => [w.id, w])),
      fences = s.yards || []
    let open = 0
    for (let i = 0; i < sim.people; i++) {
      const h = sim.agents[i]
      h.yard = yardAt(fences, d[i * 9], d[i * 9 + 1])
      if (h.safe || !s.hp[i]) continue
      px[open] = d[i * 9]
      py[open] = d[i * 9 + 1]
      who[open++] = i
    }
    for (let z = sim.people; z < sim.count; z++) {
      const a = sim.agents[z]
      if (a.riseUntil || a.dead) continue
      if (a.grip >= 0 && t >= letsGo(a)) a.grip = -1
      const now = yardAt(fences, d[z * 9], d[z * 9 + 1])
      // However it was pushed, a zombie never ends up on the other side.
      if (
        a.last_ &&
        ((now !== a.yard && a.yard !== undefined) ||
          (inField(d[z * 9], d[z * 9 + 1], 2) &&
            sim.ground &&
            !sim.ground.clear(a.last_[0], a.last_[1], d[z * 9], d[z * 9 + 1], true)))
      ) {
        d[z * 9] = a.last_[0]
        d[z * 9 + 1] = a.last_[1]
        a.barred = t + 30
        // A street that a fence runs across. If it has lost interest it turns back,
        // and does not walk on the spot until it wants to break something again.
        if (!a.free && a.disperse > t) {
          Object.assign(a, { a: a.b, b: a.a, progress: 1 - a.progress })
          a.goal = a.b
        }
      } else {
        a.yard = now
        a.last_ ??= [0, 0]
        a.last_[0] = d[z * 9]
        a.last_[1] = d[z * 9 + 1]
      }
      const x = d[z * 9],
        y = d[z * 9 + 1]
      // The nearest stretch of fence, and whoever is behind it.
      let fort = null,
        gap = Infinity,
        near = null
      for (const v of fences) {
        if (!closeTo(v, x, y, 20)) continue
        const at = beside(v.line, x, y)
        if (at.r >= gap || at.r > 20) continue
        gap = at.r
        near = at.at
        a.at = fences.indexOf(v)
        const held = v.ids.length
          ? byId.get(
              v.ids.reduce((k, n) =>
                Math.hypot(B[n].x - at.at[0], B[n].y - at.at[1]) <
                Math.hypot(B[k].x - at.at[0], B[k].y - at.at[1])
                  ? n
                  : k,
              ),
            )
          : null
        // Walls with nothing inside them are still walls, and towers help.
        fort = v.field
          ? {
              id: -1,
              crew: [],
              guard: false,
              ...held,
              field: true,
              reach: (held?.reach || 1.5) + 1.5 * (v.towers || 0),
            }
          : held
      }
      // Somebody in sight sets a screamer off, and everything near it comes.
      const { calls } = breed(a)
      if (calls && a.mode === 3 && !(a.hoarse > t)) {
        a.hoarse = t + HOARSE
        sim.noise(x, y, calls, 110)
        sim.event('scream', x, y, 0, z - sim.people)
      }
      // The very piece it is up against, whether or not the walls join up.
      const plank = inField(x, y, 2) ? closest(s.field, x, y, AT_FENCE) : null
      if (fort && (gap < fort.reach || a.yard >= 0))
        for (const { i, duty } of fort.crew)
          if (fight(i, z, duty && fires(s.crew[i].kit) ? 0 : REACH, 99, duty ? 1 : 1.7)) break
      if (a.dead) continue
      // In the field a stretch may have come down since the fence was last looked at.
      const facing = fort && gap < AT_FENCE && (plank || !fort.field)
      if ((facing || (plank && a.barred > t)) && !(a.disperse > t) && !within(z, a)) {
        const q = s.sites[fort?.id] || { mods: {} }
        if (a.hold > t || a.stun > t) continue
        // It beats on the wall for a while, then loses interest and wanders off.
        // A brute stays at it. A runner has no patience, and tries further along.
        a.pound ??=
          a.type === 'Brute'
            ? 14
            : a.type === 'Runner'
              ? 1 + Math.floor(sim.rand() * 2)
              : 3 + Math.floor(sim.rand() * (night ? 7 : 4))
        a.hold = t + 20
        const hit =
          (((night ? 2 : 1) * a.attack) / 10 / breed(a).damage) *
          breed(a).wall *
          (1 - 0.12 * s.charter.fences) *
          (q.mods.Shutters ? 0.8 : 1) *
          (q.mods.Doors ? 0.85 : 1) *
          (q.mods.Gates ? 0.9 : 1) *
          (q.mods.Barriers ? 0.7 : 1) *
          (q.mods.FortressKits ? 0.5 : 1) *
          (fort?.guard ? 0.5 : 1)
        // It turns to face what it is beating on.
        const [wx, wy] = plank ? middle(plank.key) : near
        a.facing = bearing(wx - x, wy - y)
        sim.event('wall', x, y, a.facing, z - sim.people)
        if (plank) {
          const p = plank.piece
          p.hp = Math.max(0, p.hp - hit)
          if (!p.hp) {
            // What is left of it is a gap, and a job for a builder.
            p.done = false
            delete p.want
            s.field.rev++
            sim.event('breach', wx, wy, a.facing, z - sim.people)
            note('A ' + (p.kind === 'gate' ? 'gate' : 'wall') + ' is down in the open field')
          }
        } else {
          q.integrity = Math.max(0, q.integrity - hit)
          if (!q.integrity) {
            sim.event('breach', wx, wy, a.facing, z - sim.people)
            note('Walls down at ' + title(fort.id, q) + '. Repair them')
          }
        }
        if (--a.pound <= 0) {
          a.pound = null
          a.siege = a.seek = null
          a.hold = 0
          if (a.type === 'Runner' && fort && (a.laps = (a.laps || 0) + 1) < 4) {
            const { line } = fences[a.at]
            a.siege = along(line, x, y, (z % 2 ? 1 : -1) * (6 + 6 * sim.rand()), 0.9)
            continue
          }
          a.laps = 0
          a.disperse = t + 130
          away(a, z)
          // Back the way it came.
          if (!a.free) Object.assign(a, { a: a.b, b: a.a, progress: 1 - a.progress })
        }
        continue
      }
      for (let n = 0; n < open; n++) {
        const dx = x - px[n],
          dy = y - py[n]
        if (dx * dx + dy * dy > 23 * 23) continue
        const i = who[n],
          h = sim.agents[i]
        if (h.safe || !s.hp[i]) continue
        const apart = h.yard !== a.yard
        const r = Math.hypot(dx, dy)
        // Even the longest upgraded shot is limited to 23 metres.
        if (r >= (h.stand ? 23 : REACH) || !sim.sight(x, y, d[9 * i], d[9 * i + 1])) continue
        const kit = s.crew[i].kit
        const reach =
          h.stand && kit?.gun
            ? range[arms(s)] +
              guns[kit.gun[0]].reach +
              (kit.mods ? 2 : 0) +
              (town.buff('patrol', s.jobs[i]?.id ?? s.cache) ? 2 : 0)
            : REACH
        fight(i, z, r, reach)
        if (a.dead) break
        // Not through a stretch of wall that stands by itself, either.
        if (
          r < BITE &&
          !apart &&
          !(a.stun > t) &&
          !(a.bite > t) &&
          !(h.cool > t) &&
          (!inField(x, y, 2) || !sim.ground || sim.ground.clear(x, y, d[9 * i], d[9 * i + 1], true))
        ) {
          a.bite = t + CHEW
          h.cool = t + 8
          // It grabs hold. One is easy to shake off. Several are not, unless
          // somebody knocks them back.
          h.held = t + GRIP
          a.grip = i
          a.facing = bearing(-dx, -dy)
          hurt(i, (night ? 2 : 1) * a.attack)
        }
      }
    }
  }
  return { tick, fell, scuffle }
}
