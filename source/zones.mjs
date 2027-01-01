// The country round the old village: where each place is, what stands in it, and
// what cannot be walked through. Only numbers live here, so that the village and
// the page both work from the same ones. The drawing is in scenery.mjs.
import { W, H, VILLAGE, river, bridge } from './layout.mjs'

// `at` is left, top, right and bottom. The first that fits is where somebody is,
// so the hospital and the police station come before the city round them. `gives`
// is what can be gathered there, with the most plentiful first.
export const zones = [
  {
    key: 'site',
    title: 'Building site',
    where: 'at the building site',
    icon: 'craft',
    at: [159, 131.5, 208, 191],
    sign: [170, 134],
    gives: ['girders', 'bricks', 'planks', 'tools', 'scrap', 'fuel'],
    says: 'A tower nobody finished. Girders, bricks, planks and tools lie where the crews dropped them.',
  },
  {
    key: 'forest',
    title: 'Forest',
    where: 'in the forest',
    icon: 'wood',
    at: [193, 1, 287, 51],
    sign: [196, 25],
    gives: ['tree', 'herb', 'planks', 'rock', 'spring'],
    says: 'More timber than you will ever need, with a sawmill and a ranger station among the trees.',
  },
  {
    key: 'quarry',
    title: 'Quarry',
    where: 'in the quarry',
    icon: 'stone',
    at: [252.5, 125, 287, 191],
    sign: [262.5, 133],
    gives: ['rock', 'coal', 'sulfur', 'metal', 'tree'],
    says: 'Stone by the cartload, and seams of coal and sulfur in the rock face.',
  },
  {
    key: 'farm',
    title: 'Farmland',
    where: 'in the farmland',
    icon: 'farm',
    at: [209, 125, 252.5, 191],
    sign: [226, 133],
    gives: ['crop', 'tree', 'fuel', 'tools'],
    says: 'The last big harvest there will be. Once it is picked, food only comes from your own farms.',
  },
  {
    key: 'hospital',
    title: 'Hospital',
    where: 'round the hospital',
    icon: 'medical',
    at: [206, 62, 230, 88],
    sign: [204, 77],
    gives: ['ambulance'],
    says: 'Medicine enough for years, and a great many patients who never left.',
  },
  {
    key: 'police',
    title: 'Police station',
    where: 'round the police station',
    icon: 'shield',
    at: [262, 62, 281.5, 88],
    sign: [260, 77],
    gives: ['patrol'],
    says: 'Weapons and ammunition behind locked doors. So are the prisoners.',
  },
  {
    key: 'marsh',
    title: 'Flooded marsh',
    where: 'in the marsh',
    icon: 'water',
    at: [104.5, 131.5, 159, 191],
    sign: [108.6, 137],
    gives: ['tree', 'herb', 'reeds', 'spring', 'scrap'],
    says: 'Clean springs, herbs and reeds. Keep to the boardwalk or go round the water.',
  },
  {
    key: 'field',
    title: 'Open field',
    where: 'in the open field',
    icon: 'site',
    at: [1, 131.5, 104.5, 191],
    sign: [62, 132.4],
    gives: [],
    says: 'Room for a base of your own. Put the walls wherever you like.',
  },
  {
    key: 'city',
    title: 'Mini city',
    where: 'in the mini city',
    icon: 'map',
    at: [193, 51, 287, 125],
    sign: [194.6, 59.4],
    gives: ['tree', 'car', 'signal', 'scrap', 'cloth'],
    says: 'Flats, shops and offices, and more zombies than anywhere else.',
  },
  {
    key: 'village',
    title: 'Alderwick village',
    where: 'in the village',
    icon: 'shelter',
    at: [0, 0, VILLAGE.w + 1, 131.5],
    sign: null,
    gives: ['tree', 'crop', 'rock', 'spring', 'scrap', 'herb', 'planks', 'metal', 'cloth', 'tools'],
    says: 'Where it all began.',
  },
]
export const zoneOf = Object.fromEntries(zones.map((z) => [z.key, z]))
export const zoneAt = (x, y) =>
  zones.find(({ at: [l, t, r, b] }) => x >= l && x < r && y >= t && y < b) || zoneOf.village

// What stands out there. `nest` is how many zombies are inside, `people` how
// many survivors are hiding in there, and `beds` how many it sleeps once it is
// yours. Building numbers follow on from the 46 in the village.
const place = (zone, type, x, y, w, h, angle, height, nest, people, beds) => ({
  zone,
  type,
  x,
  y,
  w,
  h,
  angle,
  height,
  nest,
  people,
  beds,
})
export const FIRST = 46
export const places = [
  place('forest', 'Ranger station', 226, 27, 10, 6.5, 0.25, 7, 0, 2, 3),
  place('forest', 'Sawmill', 247, 27, 13, 8, -0.1, 7.5, 2, 0, 0),
  place('forest', 'Hunting cabin', 273, 8.6, 6.5, 5, 0.2, 5, 0, 1, 2),
  place('forest', 'Fire lookout', 205.5, 9, 5, 5, 0, 19, 0, 1, 1),
  place('hospital', 'Hospital', 218, 73.5, 20, 13, 0, 13, 7, 5, 14),
  place('police', 'Police station', 271.5, 71.5, 14, 11, 0, 8, 5, 3, 6),
  place('city', 'Office tower', 241.2, 70.5, 10, 10, 0, 28, 4, 3, 8),
  place('city', 'City flats', 252, 71, 8.5, 11, 0, 17, 3, 6, 16),
  place('city', 'Supermarket', 246, 82, 19, 7.5, 0, 5, 4, 2, 0),
  place('city', 'City flats', 212.4, 100.4, 8.5, 11, 0, 15, 2, 5, 14),
  place('city', 'City flats', 223.6, 100.4, 8.5, 11, 0, 20, 4, 6, 18),
  place('city', 'Shops', 218, 111.4, 19, 6, 0, 5, 1, 2, 2),
  place('city', 'City hall', 246, 99, 16, 8.5, 0, 16, 3, 4, 6),
  place('city', 'Petrol station', 271.5, 98.6, 11, 6.5, 0, 5, 1, 1, 0),
  place('city', 'Fire station', 271.5, 110, 13, 7, 0, 8, 2, 3, 6),
  place('site', 'Half-built tower', 186, 163, 20, 15, 0, 24, 6, 3, 4),
  place('site', 'Site office', 175.5, 140, 9, 4.6, 0, 5.8, 0, 2, 2),
  place('site', 'Tool store', 197, 140, 8, 4, 0, 3.2, 1, 0, 0),
  place('farm', 'Farmstead', 219, 149, 10, 6.5, 0, 7.5, 1, 3, 5),
  place('farm', 'Great barn', 241, 149, 12, 8, 0, 9.5, 2, 0, 0),
  place('farm', 'Greenhouse', 218.5, 167, 14, 7, 0, 4.6, 0, 0, 0),
  place('quarry', 'Quarry works', 262.6, 144.6, 7.5, 6.5, 0, 10, 2, 0, 0),
  place('quarry', 'Quarry office', 261.5, 167, 6.5, 4.6, 0, 4, 0, 1, 1),
  place('marsh', 'Boathouse', 118, 169.5, 8.5, 6, 0, 5.6, 1, 1, 1),
  place('marsh', 'Fishing hut', 149, 147.6, 5.6, 4.8, 0.3, 4.8, 0, 1, 1),
  place('marsh', 'Flooded cottage', 148, 172.6, 7, 5.2, -0.15, 5.6, 2, 0, 0),
]
// Cabins that can be put up in the open field. Each is a building like any
// other, but nobody knows where it will stand until the player says.
export const PLOTS = 12,
  PLOT = FIRST + places.length,
  SITES = PLOT + PLOTS
export const isPlot = (id) => id >= PLOT && id < SITES

// Standing water in the marsh: middle, half width and half depth.
export const pools = [
  [113, 150.6, 5.4, 3.4],
  [120.5, 141, 6.4, 4.8],
  [110.5, 181, 4.6, 6],
  [121, 183.4, 5, 4.4],
  [139.5, 142, 4, 5.4],
  [145, 137.4, 6, 3],
  [142.6, 182.6, 5.6, 4.4],
  [153.6, 164.6, 3.4, 3],
]
export const pooled = (x, y, more = 0) =>
  pools.some(([u, v, a, b]) => ((x - u) / (a + more)) ** 2 + ((y - v) / (b + more)) ** 2 < 1)
// Under water, in the river or a pool, and not on a bridge.
export const wet = (x, y, half = 5.1) => (Math.abs(x - river(y)) < half && !bridge(y)) || pooled(x, y)

// Solid things that are not buildings: middle, width, depth, turn, and whether
// they are tall enough to hide somebody.
export const solids = [
  // The crane's foot, the foundation pit, and what the crews left standing.
  [173, 171.4, 2.8, 2.8, 0, false],
  [186.4, 178.6, 21, 6, 0, false],
  [199.4, 150.2, 6.4, 3, 0.35, true],
  [174.4, 151, 5, 3, -0.5, true],
  // Silos beside the great barn.
  [249.6, 145.6, 3.4, 3.4, 0, true],
  [249.6, 150.4, 3.4, 3.4, 0, true],
  // The rock face round the quarry.
  [284.5, 141, 5, 14, 0.06, true],
  [285, 154, 5, 13, -0.08, true],
  [284.6, 167, 5.6, 14, 0.05, true],
  [285, 180, 6, 14, -0.04, true],
  [276, 187.6, 14, 5, 0.05, true],
  [262, 188.6, 15, 4.4, -0.06, true],
  [279.6, 128.6, 13, 4, 0.04, true],
  [277, 177, 5, 3.4, 0.4, true],
  // The fountain in front of City hall.
  [246, 109.6, 4.2, 4.2, 0, false],
]
export const signs = zones.filter((z) => z.sign)
// How far into the edge of the country anything is put.
export const inland = (x, y) => x > 3 && y > 3 && x < W - 3 && y < H - 3

// The open field is laid out in squares, but only the player can see them, and
// only while building. Walls go along the lines and cabins fill whole squares.
export const field = { x: 6, y: 134, cell: 4, cols: 24, rows: 14 }
