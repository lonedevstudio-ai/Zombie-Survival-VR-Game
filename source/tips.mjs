// What everything is, in a sentence. The headset and the page both read this one
// table, so a control is explained the same way wherever it is met.
import { sectors, names } from './economy.mjs'
import { goodIcon } from './glyphs.mjs'
import { says } from './weather.mjs'

// By name, for anything whose name always means the same thing.
const named = {
  Home: 'The main menu: what to do next, and everything that is not on another tab.',
  Survivors: 'Everybody you have, with whoever needs help first.',
  Stores: 'Everything you own, and where it is kept.',
  Routes: 'Goods being carried from one building to another.',
  Buildings: 'Every building you hold, and what it is doing.',
  Alerts: 'What needs you now, and the latest news. Press one to go there.',
  Research: 'Studies that open better buildings, workstations and goods.',
  Families: 'Homes, children, and who is expecting.',
  Outbreak: 'How many zombies there are, and how strong they have become.',
  'Main settlement': 'Your home base, wherever you choose. Set here how people behave when they are free.',
  'Choose main settlement': 'Any building of yours, or your walls in the open field once they are closed.',
  'Change main settlement': 'Any building of yours, or your walls in the open field once they are closed.',
  'Make main settlement': 'People live here, and run here when zombies come. You can change it later.',
  'Settlement research': 'Studied only at home, and good for the whole village.',
  Groups: 'People in a group go about together and help each other.',
  Weapons: 'Who is armed, and what is in store.',
  Crew: 'People posted here speed up all the work done here.',
  'Building work': 'Walls, upgrades, storage and defences.',
  'Make things': 'Everything this building can make.',
  Workstations: 'Each one can be improved. Better ones work faster and make more.',
  Housing: 'Beds, and room for families.',
  'Power and water': 'What this building uses, and what it has.',
  'Supply routes': 'Goods being carried to and from this building.',
  Efficiency: 'How much faster work goes because of the people posted here.',
  Food: 'Everybody eats once every two minutes. With none, they slowly die.',
  Water: 'Everybody drinks once every two minutes. With none, they slowly die.',
  Rations: 'Food that lasts twice as long as a fresh meal.',
  Medicine: 'Treats infected bites at a clinic.',
  Wood: 'Cut from trees. Used for walls and most early building.',
  Stone: 'Broken from rocks. Used for walls.',
  Metal: 'Taken from old machines, or made at a Forge.',
  Planks: 'Sawn from wood at a Construction Workshop.',
  Ammo: 'Every shot uses one. People with guns pick it up at your bases.',
  Notes: 'Written at a Research Laboratory. Later studies need them.',
  Fuel: 'Burnt by generators, vans and trucks.',
  'Buildings held': 'Buildings you have, out of the most you can hold. Research at home raises it.',
  Everyone: 'Give one order to everybody at once.',
  'Go home': 'They go to the main settlement and stay in until you say otherwise.',
  'Take cover': 'They hide in the nearest building until you say otherwise.',
  'Stand guard': 'They watch the walls of the nearest base. It halves the damage zombies do.',
  'Eat and drink': 'They go to the nearest stores that have some.',
  'Get a weapon': 'They fetch the best weapon in your stores.',
  'Back to work': 'They stop what you told them and take any job that is waiting.',
  'Stop scavenging': 'They come back to other work.',
  'Go and scavenge':
    'They search the safe buildings close by, one after another, and carry home what they find.',
  'Scavenge with group': 'The whole group searches the buildings close by, together.',
  'Number of groups': 'Plus makes a group. Minus takes one away.',
  'Make a group': 'People in a group go about together and help each other.',
  'Traders at the gate': 'Another camp, with goods to swap. They leave after a few minutes.',
  'Food going off': 'Fresh food spoils when a building holds more than 40 of it.',
  'Outposts send spare goods home': 'Whatever they do not need themselves, a few loads at a time.',
  'Send spare goods home': 'Everything nobody here needs goes to the main settlement, once.',
  'Bring what it needs': 'Enough for two goes at everything that can be made here, and to mend the walls.',
  'Keep at home': 'Home holds on to this many. Couriers, workshops and traders leave them alone.',
  'Keep at least': 'A reserve. Couriers, workshops and builders in the field leave it alone.',
  'Leave it where it is found': 'For things you have no use for, so that they do not fill your shelves.',
  'Game menu': 'Speed, options, help, saving and leaving.',
  // The country round the village.
  'Places to go': 'Everywhere outside the village, and what each place is good for.',
  'Open field': 'Empty ground, for a base of your own. You choose where every wall goes.',
  'People gathering here': 'They fetch what you are shortest of from this place, until you say stop.',
  'Bring it closer': 'Moves the map so that this place is in front of you, and bigger.',
  'Show it on the map': 'Moves the map so that this place is in view.',
  // What can be put down in the field.
  Wall: 'Keeps zombies out once it goes all the way round. Hold and draw for a row.',
  Gate: 'Your people walk through it. Zombies cannot. Leave at least one in every ring of walls.',
  Watchtower: 'Goes on a corner. Armed people behind the walls reach further with it.',
  Tent: 'Sleeps four, once there are walls all round it.',
  Cabin: 'Counts as a building. Give it any work, or make it your main settlement.',
  'Take away': 'Press a piece to remove it. Half of what it cost comes back.',
  'Build walls in': 'What new walls, gates and towers are made of. Construction research adds more.',
  'Clear every plan': 'Forgets every piece that nobody has built yet.',
  Tents: 'Beds for people who would have nowhere else to sleep.',
  Walls: 'How strong your walls in the field are, all together.',
  // Everybody, sorted.
  'Need attention': 'Hurt, bitten, hungry or thirsty.',
  Free: 'Nothing to do, and ready for a job.',
  'Out in the country': 'Gathering, building in the field, or scavenging.',
  'On guard': 'Watching the walls of a base.',
  'At work': 'Doing a job at a base, or carrying goods.',
  'Everybody, by name': 'The whole list.',
  'Walls in the field': 'The open field, where these walls are put up.',
  'Take everybody out': 'Empties the group. The people stay in the village.',
  'Post someone here': 'They walk there and stay, and work there goes faster.',
  'Set up a supply route': 'Somebody carries goods here from another building.',
  'See the research': 'The study that opens this, and where to do it.',
}
// By icon, for everything else.
const pictured = {
  food: 'Something to eat.',
  water: 'Something to drink.',
  wood: 'A building material.',
  stone: 'A building material.',
  metal: 'Metal, or something made from it.',
  medical: 'To do with bites, wounds and medicine.',
  weapon: 'To do with weapons and fighting.',
  ammo: 'Every shot uses one. People with guns pick it up at your bases.',
  shield: 'Armour or defences.',
  wall: 'The strength of the walls. At nothing they are down, and zombies get in.',
  people: 'People: who is here, or who can do this.',
  zombie: 'Zombies nearby, inside, or roaming the village.',
  bed: 'Beds decide how many people can join you.',
  stores: 'What is on the shelves, and how much room there is.',
  power: 'Electricity. The best workstations need it.',
  route: 'Goods on the move.',
  research: 'A study. Each one opens something new.',
  clock: 'Time, or work that is under way.',
  sun: 'Daytime. Zombies are fewer, and weaker.',
  moon: 'Night. Zombies hit twice as hard and come to your walls.',
  rain: says.rain,
  storm: says.storm,
  fog: says.fog,
  heart: 'Health. At nothing they die.',
  school: 'Skill. It grows with work and training.',
  family: 'Families and children.',
  star: 'The main settlement.',
  craft: 'Something made at a workstation.',
  shelter: 'A building.',
  danger: 'Something is wrong here.',
  lock: 'Not open yet. Choose it to see what it needs.',
  next: 'The most useful thing to do now.',
  hand: 'Done by hand, out on the map.',
  scavenge: 'Search the rooms for supplies.',
  claim: 'Make this building one of yours.',
  farm: 'Growing food.',
  anvil: 'Shaping metal.',
  bell: 'To do with alarms and news.',
  radio: 'Calls for new people, and news from further off.',
  map: 'The village, and who knows their way around it.',
  site: 'What this building is, or could become.',
  options: 'Settings and improvements.',
  check: 'Done, or ready.',
  plus: 'Add something new.',
  back: 'Go back, or call somebody back.',
  exit: 'Where goods are collected from.',
  close: 'Stop this.',
  trash: 'Remove this for good.',
  play: 'Start it.',
  fast: 'How fast, or how often.',
  menu: 'More choices.',
}
// Buttons that are only a picture, or stand alone.
const buttons = {
  back: 'Back to the page before.',
  close: 'Close the menu.',
  earlier: 'The page before.',
  later: 'The next page.',
  menu: 'Open the main menu.',
  bell: 'Ring the bell. Everybody runs for shelter, and zombies come to the noise.',
  toggle: 'Stop and start time.',
  faster: 'How fast time goes.',
  held: 'Buildings you have, out of the most you can hold. Research at home raises it.',
  world: 'Flick it to swap between your own room and the wasteland.',
  message: 'What to look at next. Press it to go there.',
  list: 'Back to the whole list.',
}
// The page names its own buttons.
const onPage = {
  settings: 'Speed, options, help and saving.',
  base: 'Survivors, stores, routes and buildings.',
  enter: 'Play in a headset.',
  room: 'Play in a headset, with the map in your own room.',
  back: buttons.back,
  close: buttons.close,
  toggle: buttons.toggle,
  pace: buttons.faster,
  ring: buttons.bell,
  less: 'Zoom out.',
  more: 'Zoom in.',
  goods: 'Everything you own, and the buildings you hold. Press it for the Stores.',
  rotate: 'Turn the map.',
  home: 'Put the map back in the middle.',
}
const kinds = {
  toggle: 'Turns on and off.',
  pick: 'Choose one.',
  step: 'Less on the left, more on the right.',
}
const parts = {
  quick: 'Starts straight away, without opening it.',
  less: 'Less.',
  more: 'More.',
}
// What a place does, for the name tag over its roof.
const trade = [
  'Saws planks and builds defences.',
  'Smelts and shapes metal.',
  'Treats bites and wounds.',
  'Grows food.',
  'Makes weapons and ammo.',
  'Writes notes for research.',
  'Sleeps and trains people.',
  'Holds more, and speeds up deliveries.',
  'Makes electricity.',
  'Collects and cleans water.',
  'Keeps carts and trucks.',
  'Calls for new survivors.',
  'Gives orders that speed up work.',
]
export const placeTip = (q, home) =>
  home
    ? 'Home. Free people wait here.'
    : q.sector >= 0
      ? trade[q.sector]
      : q.owned
        ? q.wall
          ? 'Yours. Choose what it becomes.'
          : 'Yours. It needs walls.'
        : q.threat
          ? 'Clear it before you search it.'
          : q.looted
            ? 'Take it over to use it.'
            : 'Search it for supplies.'
// The badge over somebody's head, by its icon.
export const badgeTip = {
  medical: 'Bitten. Get them to a base.',
  water: 'Thirsty. Needs water soon.',
  food: 'Hungry. Needs food soon.',
  clock: 'Free, and waiting for work.',
}
export const control = (id) => onPage[id] || ''
const good = Object.fromEntries(
  sectors.flatMap((f) => f.recipes.flatMap((r) => Object.keys(r.out).map((k) => [k, f.title]))),
)
// One row of a menu, or one part of it. A plain word is a button of its own.
export function explain(row, part = null) {
  if (typeof row === 'string') return buttons[row] || ''
  if (!row) return ''
  if (row.tip) return row.tip
  if (part !== null && parts[part]) return parts[part]
  if (named[row.label]) return named[row.label]
  if (/^\d+ .+ for \d+ /.test(row.label || '')) return 'Press it to swap. The first is what you get.'
  // A row of a list: somebody, or somewhere.
  if (/^Rebuild every wall in/.test(row.label || ''))
    return 'Builders take the walls one at a time, so there is never a gap.'
  if (/^[A-Z][a-z]+ to [A-Z][a-z]+$/.test(row.label || ''))
    return 'Everybody whose name comes between these two.'
  if (/^Add \d+$/.test(row.label || '')) return 'Puts free people in this group, those with weapons first.'
  if (names.includes(row.label?.split(',')[0])) return 'One of your people. The bar is their health.'
  if (/ \d\d$/.test(row.label || '')) return 'A building. Press it to see what can be done there.'
  const key = row.label?.replace(/ /g, '')
  if (good[key]) return 'Made at a ' + good[key] + '. ' + (pictured[goodIcon(key)] || '')
  // What an icon means is only worth saying where there are no words to go by.
  if (row.sub || ['link', 'act', 'tile'].includes(row.kind)) return ''
  return kinds[row.kind] || pictured[row.icon] || ''
}
