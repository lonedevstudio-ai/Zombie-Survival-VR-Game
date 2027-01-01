// Specialist order is part of the save format. Append new facilities.
export const ranks = ['', 'Makeshift', 'Functional', 'Professional', 'Industrial', 'Advanced']
export const roman = ['–', 'I', 'II', 'III', 'IV', 'V']
export const professions = [
  'Builder',
  'Supply runner',
  'Doctor',
  'Engineer',
  'Farmer',
  'Researcher',
  'Blacksmith',
  'Guard',
  'Nurse',
  'Carpenter',
  'Mechanic',
]
export const thresholds = [0, 12, 32, 60, 100]
// One tree for each kind of building, studied in that building and nowhere else.
// The first name is the tree's own.
export const branches = {
  construction: ['Construction', 'Stonework', 'Sentry platforms', 'Powered defences', 'Fortress works'],
  manufacturing: ['Metalworking', 'Sheet rolling', 'Steel production', 'Reinforcement', 'Advanced alloys'],
  medicine: ['Medicine', 'Sterile practice', 'Clinical surgery', 'Infection therapy', 'Regenerative care'],
  agriculture: ['Agriculture', 'Irrigation', 'Protected crops', 'Climate control', 'Vertical farms'],
  equipment: ['Weapons', 'Field sights', 'Precision optics', 'Elite arsenal', 'Elite outfitting'],
  automation: [
    'Science',
    'Instrument design',
    'Systems theory',
    'Automated analysis',
    'Experimental science',
  ],
  training: [
    'Training',
    'Apprenticeships',
    'Professional drills',
    'Specialist instruction',
    'Master classes',
  ],
  logistics: [
    'Storage',
    'Stock rotation',
    'Freight handling',
    'Industrial shelving',
    'Regional distribution',
  ],
  electricity: ['Power', 'Grid basics', 'Wind power', 'Battery banks', 'Interconnected grids'],
  engineering: ['Water', 'Filtration', 'Deep pumps', 'Recycling', 'Closed-loop supply'],
  transport: ['Transport', 'Load carts', 'Motor transport', 'Convoys', 'Heavy haulage'],
  communications: ['Radio', 'Distress beacons', 'Rescue parties', 'Aerial scouting', 'Regional relay'],
  command: ['Command', 'Dispatch planning', 'Sentry rota', 'Research oversight', 'Regional command'],
}
// Older games kept two subjects that now belong to another tree.
export const folded = { fortification: 'construction', infection: 'medicine' }
export const studies = {}
const paper = {
  construction: ['Stone', 'Wood'],
  manufacturing: ['Metal', 'Scrap'],
  medicine: ['Herbs', 'Cloth'],
  agriculture: ['Water', 'Wood'],
  equipment: ['Metal', 'Wood'],
  automation: ['Scrap', 'Notes'],
  training: ['Food', 'Water'],
  logistics: ['Cloth', 'Wood'],
  electricity: ['Metal', 'Scrap'],
  engineering: ['Stone', 'Scrap'],
  transport: ['Scrap', 'Metal'],
  communications: ['Scrap', 'Cloth'],
  command: ['Wood', 'Food'],
}
// The first study in a tree takes only everyday goods. After that they need
// notes, and later circuits and data, which a Research Laboratory makes.
export function plan(f) {
  const branch = f.branch,
    [main, other] = paper[branch]
  for (let level = 2; level <= 5; level++) {
    const rank = level - 1
    studies[branch + level] = {
      key: branch + level,
      label: branches[branch][rank],
      branch,
      sector: f.id,
      rank,
      station: 0,
      level: Math.max(1, rank - 1),
      role: f.role,
      tech: level > 2 ? [branch + (level - 1)] : [],
      cost: {
        [main]: [0, 6, 8, 12, 18][rank],
        [other]: [0, 3, 4, 6, 9][rank],
        ...(rank > 1 ? { Notes: (other === 'Notes' ? 4 : 0) + [0, 0, 8, 14, 20][rank] } : {}),
        ...(rank > 2 ? { Circuits: 2 * (rank - 2) } : {}),
        ...(rank > 3 ? { Data: 4 } : {}),
      },
      sec: [0, 20, 40, 70, 110][rank],
      out: {},
    }
  }
}
// Each column names the equipment actually installed at that rank.
const data = [
  [
    'Construction Workshop',
    'Carpenter',
    'construction',
    'Woodworking bench|Material processor|Construction rig',
    'Timber yard|Joinery shop|Tower yard|Gate foundry|Fortress works',
  ],
  [
    'Forge and Metalworks',
    'Blacksmith',
    'manufacturing',
    'Furnace|Anvil|Metalworking bench|Ore processor',
    'Coal hearth|Rolling mill|Steel mill|Reinforcement press|Alloy crucible',
  ],
  [
    'Medical Facility',
    'Doctor',
    'medicine',
    'Treatment bed|Medical bench|Medicine storage|Diagnostics',
    'First aid bay|Clinic|Operating theatre|Isolation unit|Suppression suite',
  ],
  [
    'Agricultural Facility',
    'Farmer',
    'agriculture',
    'Farming plots|Food processor|Produce storage',
    'Open beds|Irrigated plots|Greenhouses|Chilled hydroponics|Vertical farm',
  ],
  [
    'Weapons Workshop',
    'Guard',
    'equipment',
    'Equipment bench|Repair station|Secure storage',
    'Hand tools|Field equipment|Ammunition line|Specialist shop|Elite armoury',
  ],
  [
    'Research Laboratory',
    'Researcher',
    'automation',
    'Research desk|Scientific instruments|Experimental bench',
    'Blueprint desk|Materials lab|Systems lab|Engineering lab|Experimental lab',
    { Wood: 5, Cloth: 2, Tools: 1 },
  ],
  [
    'Barracks',
    'Guard',
    'training',
    'Bunks|Training yard|Guard post',
    'Bunkroom|Apprentice hall|Patrol school|Officer school|Academy',
    { Wood: 6, Cloth: 3, Stone: 2 },
  ],
  [
    'Warehouse',
    'Supply runner',
    'logistics',
    'Loading bay|Sorting bench|Storage racks',
    'Depot|Pallet store|Freight hub|Dispatch terminal|Distribution centre',
    { Wood: 6, Planks: 2 },
  ],
  [
    'Power Station',
    'Engineer',
    'electricity',
    'Generator|Switchboard|Battery rack',
    'Portable generator|Efficient generator|Wind turbine|Storage array|Town grid',
    { Metal: 3, Scrap: 4, Tools: 1 },
  ],
  [
    'Water Treatment Plant',
    'Engineer',
    'engineering',
    'Rain collector|Purifier|Clean tank',
    'Rain barrels|Sand filters|Pump house|Recycling plant|Closed loop',
    { Stone: 5, Metal: 1, Wood: 3 },
  ],
  [
    'Garage',
    'Mechanic',
    'transport',
    'Vehicle bay|Repair lift|Cargo rack',
    'Service shed|Cart shed|Motor pool|Convoy depot|Heavy depot',
    { Scrap: 4, Metal: 2, Wood: 4 },
  ],
  [
    'Communications Centre',
    'Engineer',
    'communications',
    'Radio desk|Aerial|Recon console',
    'Local radio|Beacon station|Repeater|Recon centre|Relay network',
    { Scrap: 4, Cloth: 2, Metal: 2 },
  ],
  [
    'Command Centre',
    'Builder',
    'command',
    'Planning table|Dispatch desk|Security console',
    'Site office|District office|Control room|Operations centre|Town command',
    { Wood: 6, Stone: 2, Tools: 1 },
  ],
]
export const facilities = data.map(([title, role, branch, stations, tiers, cost], id) => ({
  id,
  title,
  role,
  branch,
  stations: stations.split('|'),
  tiers: tiers.split('|'),
  cost,
  recipes: [],
}))
facilities.forEach(plan)
export const slug = (id) => id.replace(/([a-z])([A-Z])/g, '$1 $2')
const bag = (text) =>
  Object.fromEntries(
    text
      ? text.split(' ').map((item) => {
          const [, n, k] = item.match(/^(\d*)([A-Za-z]+)$/)
          return [k, Number(n || 1)]
        })
      : [],
  )
const techFor = (branch, rank) => (rank > 1 ? [branch + rank] : [])
function make(id, rank, station, label, cost, out, _, secs, role, action) {
  const f = facilities[id]
  const tech = techFor(f.branch, rank)
  f.recipes.push({
    label,
    cost: bag(cost),
    out: bag(out),
    rank,
    station,
    role: role || f.role,
    level: Math.max(1, rank - 1),
    tech,
    sec: secs || [0, 8, 13, 21, 34, 50][rank],
    action,
  })
}
// Plain strings are abstract inventory tokens, never real-world manufacturing instructions.
function line(id, rows) {
  for (const row of rows) make(id, ...row)
}
export function populate(original, base) {
  for (let i = 0; i < 5; i++) {
    const f = facilities[i],
      src = original[i]
    f.cost = src.cost
    const station = [
      [0, 1, 0, 1],
      [0, 0, 1, 3],
      [2, 1, 2],
      [0, 2, 0],
      [2, 0, 1],
    ][i]
    src.recipes.forEach(([label, cost, out, sec], k) => {
      const rank = i === 4 && k > 0 ? 2 : 1
      f.recipes.push({
        label,
        cost,
        out,
        sec,
        rank,
        station: station[k],
        tech: techFor(f.branch, rank),
        role: f.role,
        level: Math.max(1, rank - 1),
      })
    })
  }
  line(0, [
    [1, 0, 'Carve bed frames', '2Wood Cloth', 'Beds'],
    [1, 1, 'Pack storage crates', '2Wood', '2Crates'],
    [1, 2, 'Timber barricade panels', '2Wood', '2Panels'],
    [2, 0, 'Reinforced doors', '2Planks Fittings', 'Doors'],
    [2, 2, 'Wooden gates', '2Planks Nails', 'Gates'],
    [2, 1, 'Fit window shutters', 'Planks Nails', '2Shutters'],
    [3, 2, 'Metal barricades', 'Plates Fittings', '2Barriers'],
    [3, 0, 'Observation towers', '3Planks Plates Tools', 'Towers'],
    [3, 1, 'Guard positions', 'Planks Plates', 'Posts'],
    [4, 1, 'Reinforced wall modules', '2Steel 2Stone', '2WallKits'],
    [4, 2, 'Powered gates', 'Reinforcement Circuits', 'PoweredGates'],
    [4, 0, 'Floodlight masts', 'Circuits Plates', 'Lights'],
    [5, 2, 'Fortress defences', 'Alloy 2Reinforcement Circuits', 'FortressKits'],
    [1, 0, 'Rough weapons', '2Wood', 'Melee'],
  ])
  line(1, [
    [1, 1, 'Forge nails', 'Metal', '4Nails'],
    [1, 2, 'Make fittings', 'Metal Scrap', '3Fittings'],
    [2, 2, 'Roll metal plates', '2Metal', '4Plates'],
    [2, 1, 'Improved tools', 'Tools Plates', '2FineTools'],
    [2, 3, 'Repair kits', 'Fittings Cloth', '4RepairKits'],
    [3, 0, 'Cast steel components', '3Metal Charcoal', '5Steel'],
    [3, 1, 'Protective armour', 'Steel 2Cloth', 'Armour'],
    [4, 2, 'Reinforced structural components', '2Steel Plates', '4Reinforcement'],
    [5, 0, 'Advanced alloys', '2Steel Circuits', '4Alloy'],
    [5, 1, 'High-grade armour', 'Alloy Armour', 'HeavyArmour'],
  ])
  line(2, [
    [1, 1, 'Bandages', 'Cloth', '3Bandages', null, 6, 'Nurse'],
    [1, 0, 'Splints', 'Wood Cloth', '3Splints', null, 7, 'Nurse'],
    [2, 1, 'Medical kits', 'Medicine Bandages', '3Medkits'],
    [2, 2, 'Disinfectant', 'Herbs Water', '5Disinfectant', null, 12, 'Nurse'],
    [3, 3, 'Antibiotics', '2Medicine Water', '5Antibiotics'],
    [3, 1, 'Surgical kits', 'Medkits Tools', '3SurgicalKits'],
    [4, 3, 'Advanced infection treatments', 'Antibiotics Disinfectant Data', '6Treatments'],
    [5, 1, 'Experimental suppressants', 'Treatments 2Data', '6Suppressants'],
  ])
  line(3, [
    [1, 0, 'Prepare planting beds', 'Wood', '2PlantBeds'],
    [1, 1, 'Pack field rations', '3Food', '4Rations'],
    [2, 1, 'Water filters', 'Charcoal Cloth', '3Filters'],
    [2, 0, 'Irrigated crops', 'Water PlantBeds', '20Food'],
    [3, 0, 'Greenhouse crops', '2Water Fittings', '42Food'],
    [3, 2, 'Preserved food', '10Food Water', '14Rations'],
    [4, 0, 'Automated irrigation', '2Water Filters', '80Food'],
    [4, 2, 'Cold storage', '20Food Water', '32Rations'],
    [5, 1, 'Vertical farm harvest', '3Water Filters', '140Food'],
  ])
  line(4, [
    [1, 0, 'Basic melee equipment', 'Wood Scrap', '2Melee'],
    [2, 1, 'Field repair kits', 'Metal Cloth', '4RepairKits'],
    [2, 0, 'Improved equipment', 'Melee Fittings', 'Gear'],
    [3, 0, 'Advanced weapon equipment', 'Weapons Steel Gear', 'AdvancedGear'],
    [3, 2, 'Secure ammunition batch', '2Gunpowder 2Metal Crates', '36Ammo'],
    [4, 1, 'Specialist equipment upgrade', 'AdvancedGear Circuits', 'SpecialistGear'],
    [5, 0, 'Elite equipment', 'SpecialistGear Alloy', 'EliteGear'],
    [5, 2, 'Elite modifications', 'Circuits Alloy Data', 'Mods'],
  ])
  line(5, [
    [1, 0, 'Record blueprints', 'Wood', '4Notes'],
    [1, 1, 'Survey materials', '', '3Notes'],
    [1, 2, 'Recover electronics', '2Scrap', '2Circuits'],
    [2, 0, 'Manufacturing diagrams', 'Scrap', '10Notes'],
    [2, 1, 'Prototype circuits', 'Metal Scrap', '5Circuits'],
    [3, 1, 'Systems analysis', '2Notes Circuits', '5Data'],
    [3, 2, 'Specialist study', 'Notes Herbs', '5Data'],
    [4, 2, 'Automated analysis', '3Notes', '12Data'],
    [4, 0, 'Engineering archive', 'Data', '40Notes'],
    [5, 2, 'Experimental technology', '2Data Alloy', '4Cores'],
  ])
  line(6, [
    [1, 0, 'Sew bedding', '2Cloth', 'Beds'],
    [1, 2, 'Post a sentry', 'Food', '', null, 7, 'Guard', 'guard'],
    [2, 1, 'Field drills', 'Rations', '', null, 18, 'Guard', 'drill'],
    [3, 2, 'Patrol formation', 'Rations Water', '', null, 22, 'Guard', 'patrol'],
    [4, 1, 'Officer instruction', '2Rations Data', '', null, 30, 'Guard', 'officer'],
    [5, 1, 'Master training', '2Rations Cores', '', null, 42, 'Guard', 'master'],
  ])
  line(7, [
    [1, 1, 'Reclaim packing', '2Crates', '3Planks 3Nails'],
    [1, 2, 'Expand storage', '2Crates', '', null, 9, null, 'expand'],
    [2, 1, 'Sort reclaimed goods', '4Scrap', '3Metal 2Cloth 2Fittings'],
    [3, 0, 'Assemble freight pallets', '2Crates Plates', '3Pallets'],
    [4, 2, 'Industrial shelving', 'Pallets Steel', '', null, 25, null, 'shelves'],
    [5, 0, 'Regional dispatch', 'Cores Pallets', '', null, 32, null, 'dispatch'],
  ])
  line(8, [
    [1, 0, 'Recover fuel', '2Scrap', '5Fuel'],
    [1, 1, 'Salvage circuits', '2Scrap', '2Circuits'],
    [2, 0, 'Process biofuel', '2Food Water', '14Fuel'],
    [2, 1, 'Assemble relays', 'Circuits Fittings', '2Relays'],
    [3, 0, 'Install wind turbine', '2Plates Relays Parts', '', null, 25, null, 'turbine'],
    [4, 2, 'Fit battery bank', '2Circuits Steel', '', null, 35, null, 'battery'],
    [5, 1, 'Connect regional grid', 'Cores 2Relays', '', null, 50, null, 'grid'],
  ])
  line(9, [
    [1, 0, 'Collect rain', '', '12Rainwater'],
    [1, 1, 'Purify water', '8Rainwater', '8Water', null, 6],
    [1, 2, 'Collect drinking water', '', '5Water'],
    [2, 1, 'Filtered water', '12Rainwater Filters', '26Water'],
    [3, 0, 'Bore pump', 'Parts', '60Rainwater'],
    [4, 1, 'Recycling system', '12Rainwater Filters', '85Water'],
    [5, 2, 'Closed-loop supply', '12Rainwater', '150Water'],
  ])
  line(10, [
    [1, 1, 'Reclaim mechanical parts', '2Scrap', '3Parts'],
    [1, 0, 'Service transport', 'Parts', '', null, 10, null, 'service'],
    [2, 0, 'Build handcart', '2Planks Parts', '', null, 16, null, 'cart'],
    [2, 2, 'Fit cargo rack', 'Crates Fittings', '', null, 14, null, 'rack'],
    [3, 0, 'Restore van', '3Parts 2Plates Fuel', '', null, 28, null, 'van'],
    [3, 1, 'Vehicle overhaul', 'RepairKits', '', null, 14, null, 'service'],
    [4, 2, 'Convoy trailers', 'Steel Pallets', '', null, 36, null, 'trailer'],
    [5, 0, 'Heavy transport', 'Alloy Cores 2Parts', '', null, 45, null, 'truck'],
  ])
  line(11, [
    [1, 0, 'Recruit by radio', '6Food 4Water Cloth', '', null, 40, null, 'recruit'],
    [1, 1, 'Scout the district', 'Food', '', null, 12, null, 'scout'],
    [2, 1, 'Detect distress signal', 'Food 2Circuits', '', null, 24, null, 'signal'],
    [2, 2, 'Build alarms', 'Fittings Circuits', 'Alarms'],
    [3, 0, 'Rescue party', '4Rations Medkits', '', null, 36, null, 'rescue'],
    [4, 2, 'Aerial reconnaissance', 'Data Fuel', '', null, 25, null, 'recon'],
    [5, 1, 'Connect settlements', 'Cores Relays', '', null, 45, null, 'relay'],
  ])
  line(12, [
    [1, 0, 'Organise local crews', 'Food', '', null, 12, null, 'organise'],
    [2, 1, 'Coordinate distribution', 'Notes', '', null, 15, null, 'expedite'],
    [3, 2, 'Coordinate sentries', 'Relays', '', null, 24, null, 'watch'],
    [4, 0, 'Research oversight', 'Data', '', null, 35, null, 'oversight'],
    [5, 2, 'Regional command', 'Cores Data', '', null, 45, null, 'command'],
  ])
  const all = new Set([...base, 'Water', 'Fuel', 'Rainwater'])
  for (const f of facilities)
    for (const r of f.recipes) for (const k of [...Object.keys(r.cost), ...Object.keys(r.out)]) all.add(k)
  return [...all]
}
export const installations = {
  Panels: ['Outer timber screen', 1, 45],
  Shutters: ['Reinforced windows', 2, 65],
  Doors: ['Reinforced entry', 2, 90],
  Gates: ['Wooden gate', 2, 85],
  Alarms: ['Perimeter alarm', 2, 10],
  Posts: ['Guard position', 3, 45],
  Barriers: ['Metal barriers', 3, 160],
  Towers: ['Observation tower', 3, 80],
  WallKits: ['Reinforced walls', 4, 280],
  PoweredGates: ['Powered gate', 4, 140],
  Lights: ['Floodlights', 4, 25],
  FortressKits: ['Fortress perimeter', 5, 460],
}
export const effects = {
  guard: 'Deploy a guard until recalled',
  drill: '12 XP for stationed crew',
  patrol: 'Longer patrol range for 3 minutes',
  officer: '26 XP for stationed crew',
  master: '45 XP for stationed crew',
  expand: 'Add 100 local storage',
  shelves: 'Add 300 local storage',
  dispatch: 'Add 10 cargo per trip from here',
  turbine: 'Generate without fuel',
  battery: 'Store spare electricity for outages',
  grid: 'Connect every claimed site',
  service: 'Restore vehicle condition',
  cart: '6 extra cargo per trip',
  rack: '3 extra cargo',
  van: '12 extra cargo and double speed',
  trailer: '10 extra cargo',
  truck: '22 extra cargo and double speed',
  recruit: 'One new survivor for each rank of the building',
  scout: 'Locate nearby threats for 90 s',
  signal: 'Locate a rescue party',
  rescue: 'Brings in two survivors, and more from a better building',
  recon: 'Map threats for 5 minutes',
  relay: 'Share reconnaissance and remote coordination across forts',
  organise: 'Faster local jobs for 2 minutes',
  expedite: 'Faster deliveries for 3 minutes',
  watch: 'Boost perimeter range for 3 minutes',
  oversight: 'Accelerate research for 4 minutes',
  command: 'Coordinate work and security for 5 minutes',
}
