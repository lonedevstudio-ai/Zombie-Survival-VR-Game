// What one survivor carries: something to swing, something to fire, and armour.
// It comes out of a base's stores, one each, and wears out with use.
export const hands = {
  Melee: { blow: 55, uses: 24 },
  Gear: { blow: 85, uses: 50 },
}
export const guns = {
  Weapons: { blow: 45, shot: 110, reach: 0, uses: 80 },
  AdvancedGear: { blow: 90, shot: 140, reach: 1, uses: 130 },
  SpecialistGear: { blow: 110, shot: 180, reach: 2, uses: 210 },
  EliteGear: { blow: 140, shot: 240, reach: 3, uses: 340 },
}
export const armour = {
  Armour: { stops: 0.3, uses: 8 },
  HeavyArmour: { stops: 0.55, uses: 18 },
}
export const POUCH = 8
const slots = { hand: hands, gun: guns, armour }
const spare = (q, k) => (q.local[k] || 0) - (q.min?.[k] || 0)
const order = (table, k) => Object.keys(table).indexOf(k)
export const armed = (kit) => !!kit && (!!kit.hand || (!!kit.gun && kit.ammo > 0))
export const fires = (kit) => !!kit?.gun && kit.ammo > 0
export const blow = (kit) => Math.max(hands[kit?.hand?.[0]]?.blow || 0, guns[kit?.gun?.[0]]?.blow || 0)
export const shot = (kit) => guns[kit.gun[0]].shot * (kit.mods ? 1.25 : 1)
export const stops = (kit) => armour[kit?.armour?.[0]]?.stops || 0
// How many zombies one survivor can face with somebody beside them.
export const nerve = (kit) => (!armed(kit) ? 0 : fires(kit) ? 2.5 : kit.hand[0] === 'Gear' ? 2 : 1.5)
// The best thing a base can spare for one slot, if it beats what they have.
function better(kit, q, slot) {
  const table = slots[slot]
  let best = order(table, kit?.[slot]?.[0]),
    pick
  for (const k of Object.keys(table)) if (order(table, k) > best && spare(q, k) > 0) pick = k
  if (pick && slot === 'gun' && !(kit?.ammo > 0) && spare(q, 'Ammo') <= 0) return
  // Enough of a weapon is a weapon: nobody swaps a gun they can fire for a club.
  if (pick && slot === 'hand' && fires(kit) && order(guns, kit.gun[0]) > 0) return
  return pick
}
// What somebody would come here for, if anything.
export const wants = (kit, q) =>
  better(kit, q, 'gun') ||
  better(kit, q, 'hand') ||
  better(kit, q, 'armour') ||
  (kit?.gun && (kit.ammo || 0) < 3 && spare(q, 'Ammo') >= 4 ? 'Ammo' : undefined)
// Take what is better, hand back what is still good, and fill the ammo pouch.
export function equip(c, q) {
  const kit = (c.kit ??= {}),
    got = []
  for (const slot of ['gun', 'hand', 'armour']) {
    const pick = better(kit, q, slot)
    if (!pick) continue
    const old = kit[slot]
    if (old && old[1] > slots[slot][old[0]].uses * 0.6) q.local[old[0]] = (q.local[old[0]] || 0) + 1
    q.local[pick]--
    kit[slot] = [pick, slots[slot][pick].uses]
    got.push(pick)
  }
  if (kit.gun) {
    const n = Math.min(POUCH - (kit.ammo || 0), Math.floor(spare(q, 'Ammo')))
    if (n > 0) {
      q.local.Ammo -= n
      kit.ammo = (kit.ammo || 0) + n
      if (!got.length) got.push('Ammo')
    }
    if (!kit.mods && spare(q, 'Mods') > 0 && order(guns, kit.gun[0]) > 0) {
      q.local.Mods--
      kit.mods = true
      got.push('Mods')
    }
  }
  return got
}
// One use. Returns the name of the thing if that was its last.
export function wear(kit, slot, n = 1) {
  const item = kit?.[slot]
  if (!item) return
  item[1] -= n
  if (item[1] > 0) return
  delete kit[slot]
  if (slot === 'gun') delete kit.mods
  return item[0]
}
const words = {
  Melee: 'melee weapon',
  Gear: 'improved weapon',
  Weapons: 'gun',
  AdvancedGear: 'advanced gun',
  SpecialistGear: 'specialist gun',
  EliteGear: 'elite gun',
  Armour: 'armour',
  HeavyArmour: 'heavy armour',
  Ammo: 'ammo',
  Mods: 'elite sights',
}
export const word = (k) => words[k] || k.toLowerCase()
// 'gun with 6 ammo, armour', or nothing at all.
export const carrying = (kit) =>
  [
    kit?.gun && word(kit.gun[0]) + (kit.ammo ? ' with ' + kit.ammo + ' ammo' : ' but no ammo'),
    kit?.hand && word(kit.hand[0]),
    kit?.armour && word(kit.armour[0]),
  ]
    .filter(Boolean)
    .join(', ')
