// One set of line icons for the page, the phone and the headset. Every path sits
// in a box from -24 to 24, so the same data draws as SVG or onto a canvas.
const ring = (x, y, r) =>
  'M' + (x + r) + ' ' + y + 'A' + [r, r, 0, 1, 1, x - r, y] + 'A' + [r, r, 0, 1, 1, x + r, y]
export const glyphs = {
  // Actions
  scavenge: 'M-21-13H8V-5M-21-13V6H-6M-21-3H-4M-12-13V-20H-2V-13M14 13L22 21' + ring(7, 6, 10),
  claim: 'M-13 21V-21M-12-18Q-4-24 4-18T20-18V3Q12 9 4 3T-12 3M-22 21H-4',
  wall: 'M-20-15H20V17H-20ZM-20-5H20M-20 6H20M0-15V-5M0 6V17M-11-5V6M11-5V6',
  craft: 'M-19 19L3-3M-8-13L4-20L20-4L13 8Z',
  back: 'M7-15L-8 0L7 15',
  next: 'M-7-15L8 0L-7 15',
  close: 'M-13-13L13 13M13-13L-13 13',
  check: 'M-15 1L-5 11L15-11',
  plus: 'M-14 0H14M0-14V14',
  minus: 'M-14 0H14',
  exit: 'M3-17H-15V17H3M-5 0H20M12-8L20 0L12 8',
  save: 'M-17-17H11L17-11V17H-17ZM-9-17V-7H8V-17M-10 17V4H10V17',
  trash: 'M-17-12H17M-6-12V-18H6V-12M-13-12L-11 18H11L13-12M-4-4V10M4-4V10',
  locate: ring(0, 0, 13) + 'M0-21V-9M0 9V21M-21 0H-9M9 0H21',
  lock: 'M-13-3H13V17H-13ZM-8-3V-9A8 8 0 0 1 8-9V-3M0 5V9',
  // Status
  sun:
    ring(0, 0, 8) + 'M0-20V-14M0 14V20M-20 0H-14M14 0H20M-14-14L-10-10M10 10L14 14M-14 14L-10 10M10-10L14-14',
  moon: 'M5-18A18 18 0 1 0 18 7A14 14 0 0 1 5-18Z',
  cloud: 'M-12 13H12A9 9 0 0 0 13-5A12 12 0 0 0-10-7A10 10 0 0 0-12 13Z',
  rain: 'M-12 4H12A8 8 0 0 0 13-11A11 11 0 0 0-9-13A9 9 0 0 0-12 4ZM-9 10L-13 19M2 10L-2 19M13 10L9 19',
  storm: 'M-12 4H12A8 8 0 0 0 13-11A11 11 0 0 0-9-13A9 9 0 0 0-12 4ZM3 7L-5 15H4L-3 22',
  fog: 'M-14-13H9M-20-4H14M-11 5H20M-18 14H8',
  people: 'M-18 18V13Q-18 2 0 2T18 13V18' + ring(0, -11, 7.5),
  zombie:
    'M-14-3A14 14 0 1 1 14-3C14 4 9 5 9 9V17H-9V9C-9 5-14 4-14-3ZM-3 17V11M3 17V11' +
    ring(-6, -4, 2.4) +
    ring(6, -4, 2.4),
  heart: 'M0 17C-21 3-20-15-9-15Q-3-15 0-8Q3-15 9-15C20-15 21 3 0 17Z',
  danger: 'M0-20L21 16H-21ZM0-7V4M0 10V11',
  clock: ring(0, 0, 17) + 'M0-10V0L7 6',
  // Stores
  stores: 'M-21-10L0-21L21-10V11L0 22L-21 11ZM-21-10L0 1L21-10M0 1V22M-11-15L10-4V4',
  wood: ring(-11, 6, 8) + 'M-14-1L9-13A8 8 0 0 1 16 2L-6 13M-11 6V6.1',
  stone: 'M-20 11L-15-7L-2-15L13-10L20 8L12 15H-14ZM-15-7L-4 1L20 8M-4 1L-8 15',
  metal: 'M-21 12L-13-9H13L21 12ZM-9 1H9',
  food: 'M0-8C-8-14-18-8-18 3C-18 13-9 20 0 16C9 20 18 13 18 3C18-8 8-14 0-8ZM0-8Q0-16 7-20',
  water: 'M0-20C10-7 15 0 15 7A15 14 0 0 1-15 7C-15 0-10-7 0-20Z',
  // Places and trades
  shelter: 'M-22-1L0-21L22-1M-16-6V18H-5V4H5V18H16V-6',
  site: 'M-18-11L0-21L18-11V11L0 21L-18 11ZM-6-4L0-8L6-4V4L0 8L-6 4Z',
  anvil: 'M-20-13H20C20-5 12-2 6 0V8H14V15H-14V8H-6V0C-13-2-19-6-20-13Z',
  medical: 'M-6-18H6V-6H18V6H6V18H-6V6H-18V-6H-6Z',
  farm: 'M0 19V-2M0 5C-2-9-12-13-20-12C-19-2-12 5 0 5M0-2C1-13 10-19 20-18C19-8 11-1 0-2',
  weapon: 'M-17-17L12 12M17-17L-12 12M6 17L17 6M-6 17L-17 6',
  ammo: 'M-14 18V-4Q-14-14-9-19Q-4-14-4-4V18ZM-14 6H-4M4 18V-4Q4-14 9-19Q14-14 14-4V18ZM4 6H14',
  research: 'M-7-19H7M-4-19V-6L-16 14Q-18 19-12 19H12Q18 19 16 14L4-6V-19M-10 7H10',
  bed: 'M-21 14V-13M-21 6H21V14M21 6V1Q21-5 14-5H-3V6' + ring(-12, -1, 4),
  power: 'M4-21L-13 4H-1L-4 21L13-4H1Z',
  route: 'M-22-13H5V9H-20M-22-13V9M5-5H14L22 3V9H17M-3 9H7' + ring(-12, 11, 5) + ring(12, 11, 5),
  radio: 'M0-4V20M-9 20H9M-8 4Q-14-4-8-12M8 4Q14-4 8-12M-15 9Q-25-4-15-17M15 9Q25-4 15-17',
  star: 'M0-20L6-7L20-5L10 5L12 19L0 12L-12 19L-10 5L-20-5L-6-7Z',
  shield: 'M0-20L17-13V0C17 11 9 17 0 21C-9 17-17 11-17 0V-13Z',
  family: ring(-9, -10, 6) + ring(10, -3, 4.5) + 'M-20 18V13Q-20 2-9 2T1 13V18M5 18V14Q5 7 11 7T19 14V18',
  school: 'M-22-5L0-15L22-5L0 5ZM-13 0V11Q0 18 13 11V0',
  // The sun coming up: a milestone, and what it does for everybody.
  hope: 'M-22 13H22M-12 13A12 12 0 0 1 12 13M0-17V-8M-19-6L-13-1M19-6L13-1',
  // Controls
  bell: 'M-18 11H18C10 5 14-17 0-17C-14-17-10 5-18 11ZM-5 17Q0 21 5 17M0-17V-21',
  pause: 'M-7-14V14M7-14V14',
  play: 'M-9-15L15 0L-9 15Z',
  fast: 'M-18-12L-3 0L-18 12ZM3-12L18 0L3 12Z',
  menu: 'M-17-12H17M-17 0H17M-17 12H17',
  options: 'M-20-10H-7M7-10H20M-20 10H1M15 10H20' + ring(0, -10, 6) + ring(8, 10, 6),
  sound: 'M-20-6H-11L0-15V15L-11 6H-20ZM7-7Q12 0 7 7M13-13Q22 0 13 13',
  headset: 'M-22-11H22V11H9L4 4H-4L-9 11H-22Z',
  book: 'M0-12C-6-17-14-17-21-15V14C-14 12-6 12 0 17C6 12 14 12 21 14V-15C14-17 6-17 0-12ZM0-12V17',
  map: 'M-21-12L-7-18L7-12L21-18V12L7 18L-7 12L-21 18ZM-7-18V12M7-12V18',
  turn: 'M18 0A18 18 0 1 1 13-13L18-8M18-19V-8H7',
  hand: 'M-5 20L-13 7Q-18-1-13-2T-4 5V-17Q-1-22 3-17V-3L14 0Q17 2 16 7L13 20Z',
}
// A facility keeps one icon everywhere it appears, in the order of the save format.
export const trades = [
  'craft',
  'anvil',
  'medical',
  'farm',
  'weapon',
  'research',
  'bed',
  'stores',
  'power',
  'water',
  'route',
  'radio',
  'star',
]
// The flags and roof strips on the map use these paints too.
export const paints = [
  0xe6ae5e, 0xe0654a, 0xc3ffec, 0x8fcf57, 0x8a9cc4, 0xb1a9f0, 0x7fa39b, 0xc4935f, 0xffd659, 0x4cc4e4,
  0x7eb3c9, 0xf49275, 0x2bd0ae,
]
export const css = (n) => '#' + n.toString(16).padStart(6, '0')
const goods = {
  wood: 'Wood Planks PlantBeds Panels Crates Pallets Shutters Doors Gates',
  stone: 'Stone WallKits Charcoal Sulfur',
  metal: 'Metal Scrap Steel Plates Nails Fittings Reinforcement Alloy Barriers',
  food: 'Food Rations Herbs',
  water: 'Water Rainwater Filters',
  medical: 'Medicine Bandages Splints Medkits SurgicalKits Disinfectant Antibiotics Treatments Suppressants',
  ammo: 'Ammo',
  weapon: 'Weapons Gunpowder Melee Gear AdvancedGear SpecialistGear EliteGear Mods',
  shield: 'Armour HeavyArmour Posts Towers FortressKits PoweredGates',
  power: 'Fuel Circuits Relays Cores Lights',
  craft: 'Tools FineTools RepairKits Parts',
  research: 'Notes Data',
  bed: 'Beds Cloth',
  bell: 'Alarms',
}
const lookup = Object.fromEntries(
  Object.entries(goods).flatMap(([icon, names]) => names.split(' ').map((k) => [k, icon])),
)
export const goodIcon = (k) => lookup[k] || 'stores'

const paths = new Map()
export function drawGlyph(c, key, x, y, scale, color, width = 3.4) {
  if (typeof Path2D === 'undefined' || !glyphs[key]) return
  if (!paths.has(key)) paths.set(key, new Path2D(glyphs[key]))
  c.save()
  c.translate(x, y)
  c.scale(scale, scale)
  c.strokeStyle = color
  c.lineWidth = width
  c.lineCap = c.lineJoin = 'round'
  c.stroke(paths.get(key))
  c.restore()
}
const NS = 'http://www.w3.org/2000/svg'
export function svgGlyph(key, tint) {
  const svg = document.createElementNS(NS, 'svg'),
    path = document.createElementNS(NS, 'path')
  svg.setAttribute('viewBox', '-24 -24 48 48')
  svg.setAttribute('aria-hidden', 'true')
  path.setAttribute('d', glyphs[key] || glyphs.site)
  if (tint) svg.style.color = tint
  svg.append(path)
  return svg
}
