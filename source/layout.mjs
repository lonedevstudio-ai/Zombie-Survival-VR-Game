// Coordinates are in village metres from the north-west corner.
// Cartography, bridge placement, pathfinding and the minimap use this same graph.
export const W = 288,
  H = 192,
  U = 0.003,
  CHURCH = 10,
  // How big the map is on a table at first, and how small it has to be for all
  // of it to fit the page.
  FIT = 0.8,
  WHOLE = 0.576 / (W * U),
  // The old village fills this much of the north-west corner. Every house, tree
  // and rock in it stays where it always was, so older saves still fit.
  VILLAGE = { w: 192, h: 128 }
export const nodes = [
  [8, 49],
  [27, 41],
  [48, 37],
  [58, 18],
  [84, 22],
  [108, 14],
  [115, 34],
  [147, 34],
  [164, 20],
  [182, 31],
  [86, 60],
  [54, 62],
  [24, 72],
  [17, 102],
  [42, 105],
  [59, 89],
  [81, 91],
  [97, 111],
  [112, 91],
  [147, 91],
  [165, 74],
  [174, 104],
  [183, 59],
  [108, 62],
  [87, 39],
  [150, 55],
  [69, 60],
  [71, 39],
  [30, 18],
  [102, 38],
  [110, 75],
  [40, 66],
  [80, 114],
  [66, 90],
  [159, 110],
  [158, 44],
  [164, 57],
  [45, 86],
]
export const roads = [
  [0, 1, 2, 27, 24, 29, 6, 7, 35, 36, 22],
  [3, 2, 11, 15, 33, 16, 18, 19, 20, 36],
  [4, 24, 10, 16, 32],
  [12, 31, 11, 26, 10, 23, 30, 18, 17],
  [1, 12, 13, 14, 15],
  [14, 32, 17],
  [3, 4, 5, 6],
  [6, 29, 23],
  [7, 8, 9, 22],
  [7, 25, 36],
  [25, 19, 34, 21, 20],
  [20, 22],
  [27, 26, 33],
  [28, 1],
  [28, 3],
  [31, 37, 15],
  [37, 12],
]
// The country round the village, joined on to the roads above. Corners have
// names here, because nobody can remember eighty numbers.
const corners = {
  // The lower road, along the top of the open field and the building site.
  low1: [20, 129.5],
  low2: [52, 130],
  low3: [77, 121],
  low4: [77, 129.5],
  low5: [104, 130],
  low6: [163, 130],
  low7: [186, 130],
  low8: [205, 129],
  east: [182, 108],
  // The open field.
  fold1: [29, 147],
  fold2: [29, 162],
  fold3: [53, 162],
  fold4: [77, 162],
  fold5: [77, 146],
  fold6: [53, 180],
  // The marsh, with a boardwalk over the river.
  reed1: [105, 146],
  reed2: [106, 158],
  reed3: [124, 158],
  reed4: [150, 158],
  // The building site.
  site1: [165, 158],
  site2: [168, 184],
  site3: [203, 184],
  site4: [205, 158],
  site5: [186, 146],
  // Farmland.
  farm1: [230, 136],
  farm2: [230, 158],
  farm3: [230, 183],
  // The quarry.
  pit1: [254, 158],
  pit2: [267, 153],
  pit3: [272, 139],
  pit4: [270, 170],
  pit5: [259, 180],
  pit6: [258, 131],
  // The forest.
  wood1: [200, 30],
  wood2: [214, 19],
  wood3: [238, 13],
  wood4: [264, 19],
  wood5: [278, 33],
  wood6: [256, 40],
  wood7: [231, 36],
  // City streets, west to east and north to south.
  a1: [204, 60],
  b1: [232, 60],
  c1: [260, 60],
  d1: [283, 60],
  a2: [204, 90],
  b2: [232, 90],
  c2: [260, 90],
  d2: [283, 90],
  a3: [204, 118],
  b3: [232, 118],
  c3: [260, 118],
  d3: [283, 118],
}
const country = [
  [13, 'low1', 'low2', 'low4', 'low5'],
  [32, 'low3', 'low4'],
  [34, 'low6', 'low7', 'low8', 'a3'],
  [21, 'east', 'low7'],
  ['low1', 'fold1', 'fold2', 'fold3', 'fold4', 'reed2', 'reed3', 'reed4', 'site1', 'low6'],
  ['low4', 'fold5', 'fold4'],
  ['fold3', 'fold6'],
  ['low5', 'reed1', 'reed2'],
  ['site1', 'site2', 'site3', 'site4', 'low8'],
  ['low7', 'site5'],
  ['site4', 'farm2', 'pit1', 'pit2', 'pit3'],
  ['b3', 'farm1', 'farm2', 'farm3'],
  ['pit2', 'pit4', 'pit5'],
  ['c3', 'pit6', 'pit1'],
  [9, 'wood1', 'wood2', 'wood3', 'wood4', 'wood5', 'wood6', 'wood7', 'wood1'],
  ['wood7', 'b1'],
  ['wood6', 'c1'],
  [22, 'a1', 'b1', 'c1', 'd1', 'd2', 'd3'],
  ['a1', 'a2', 'a3', 'b3', 'c3', 'd3'],
  ['a2', 'b2', 'c2', 'd2'],
  ['b1', 'b2', 'b3'],
  ['c1', 'c2', 'c3'],
]
export const old = { nodes: nodes.length }
export const corner = {}
for (const [name, at] of Object.entries(corners)) corner[name] = nodes.push(at) - 1
const paths = roads.length
for (const path of country) roads.push(path.map((p) => corner[p] ?? p))
// Duplicate spans are drawn and traversed only once.
export const edges = []
export const exits = nodes.map(() => [])
roads.forEach((path, k) => {
  if (k === paths) old.edges = edges.length
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i]
    if (exits[a].includes(b)) continue
    edges.push([a, b])
    exits[a].push(b)
    exits[b].push(a)
  }
})
export function river(y) {
  return 131 + 3.9 * Math.sin(y * 0.088) + 2.6 * Math.sin(y * 0.169 + 0.4)
}
// How far south each bridge is.
export const bridges = [34, 91, 158]
export const bridge = (y, half = 1.55) => bridges.some((b) => Math.abs(y - b) <= half)
// Streets that are only a bridge. Nothing climbs out of the ground on those.
export const spans = new Set(
  edges.flatMap(([a, b], k) => {
    const [p, q] = [nodes[a], nodes[b]].sort((u, v) => u[0] - v[0])
    return p[0] < 128 + 6 && q[0] > 134 && bridge((p[1] + q[1]) / 2, 4) ? [k] : []
  }),
)
export function distance(a, b) {
  return Math.hypot(nodes[a][0] - nodes[b][0], nodes[a][1] - nodes[b][1])
}
export const SURVIVORS = 200,
  ZOMBIES = 400,
  N = SURVIVORS + ZOMBIES,
  TICK = 100
export function randomSeed(s) {
  const next = () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0
    return s / 4294967296
  }
  next.state = () => s >>> 0
  return next
}
