// Generate the player handbook from the same lists the game runs on, so its
// costs, ranks and names can never drift away from the game itself.
import { writeFileSync } from 'node:fs'
import {
  resources,
  sectors,
  wallNames,
  defences,
  describe,
  levels,
  finds,
  types,
  typeOf,
  nest,
  MEAL,
  JOIN,
} from './economy.mjs'
import { branches, studies, installations, professions, thresholds, ranks, roman, slug } from './catalog.mjs'
import { nextCosts, benchCosts, result, MOST_BOOST, charter, limits, LEARNED } from './rules.mjs'
import { kinds } from './harvest.mjs'
import { hands, guns, armour, word, POUCH } from './kit.mjs'
import { range, SWING, FISTS, SHOT_HEARD, WITNESS } from './combat.mjs'
import { STEPS_HEARD } from './behaviour.mjs'
import { WIN, FLOOR, LAST_STAND } from './mindset.mjs'
import { breeds } from './horde.mjs'
import { goals, gift, HOPE } from './goals.mjs'
import { says, THUNDER } from './weather.mjs'
import { TABLE, WANTED, load } from './town.mjs'
import { LIGHT, SHORT, KEEPS, ROT, STAY } from './trade.mjs'
import { PLOT, PLOTS, zones, places } from './zones.mjs'
import { SURVIVORS, ZOMBIES } from './layout.mjs'
import { kinds as pieces, tiers, price, toughness, effort, SLEEPS, WORN } from './field.mjs'

const percent = (n) => +(n * 100).toFixed(2) + '%'
const sections = []
const section = (id, title, lead, items = []) => sections.push({ id, title, lead, items })
// facts is a list of [name, value]. Empty ones are left out.
const card = (title, body, facts = [], tag = '') => ({
  title,
  body,
  tag,
  facts: facts.filter(([, value]) => value),
})
const bag = (b) => describe(b) || 'Nothing'
const seconds = (n) => n + ' seconds'
const list = (words) =>
  words.length < 2 ? words.join('') : words.slice(0, -1).join(', ') + ' and ' + words.at(-1)
const studyNames = (keys) => list(keys.map((k) => studies[k].label))
const recipes = sectors.flatMap((f) => f.recipes.map((r) => ({ ...r, f })))
const rank = (n) => roman[n] + ' ' + ranks[n]
const lower = (s) => s[0].toLowerCase() + s.slice(1)

section(
  'start',
  'Your first days',
  'Daylight runs from 06:00 to 20:00 and lasts ten minutes at normal speed. Night lasts seven. After dark the streets fill up with zombies, and a few more may roam after every dawn, up to ' +
    ZOMBIES +
    '. The more people you have, the more zombies come.',
  [
    card(
      'Make a first base',
      'Your starter supplies are in Chapel 01. Choose its roof, clear out any zombies, scavenge, take it over and build the barricade. Whenever you are not sure what to do, open Settlement. It always shows the next step.',
    ),
    card(
      'Start a workshop',
      'Turn the chapel into a Construction Workshop. It cuts timber, stone and planks for everything else. Add farming and clean water before you grow. For more of anything, press a tree, rock, crop or spring on the map.',
    ),
    card(
      'Keep people armed',
      'A few people set out with a weapon, but those wear out within minutes. A Construction Workshop makes rough ones from two wood. Free people pick them up by themselves. People with a weapon stand and fight. People without one run.',
    ),
    card(
      'Get ready for night',
      'By day, zombies that fall are slow to come back, so clear the streets and get outdoor work done. After dark they come to your walls and hit twice as hard. Mend walls, make a few spare weapons and post a guard before 20:00.',
    ),
    card(
      'Learn new things',
      'Every kind of building has its own research, studied there. The first study takes everyday goods. Later ones need notes, so add a Research Laboratory, then a Power Station for the best workstations. Each study lets that building go up a rank and work faster. If a job needs more skill than anyone has, repeat an easier one or train at a Barracks.',
    ),
    card(
      'Reading the signs',
      'Red is danger, amber is something running low, and green is fine. A word, an icon or a ! always goes with the colour. Pale blue is what is chosen, or best to press next. Rest the dot or the mouse on anything for a moment and a line says what it is.',
    ),
    card(
      'In a headset',
      'People, food, water, wood and ammo are always shown along the far edge of the map. Turn your wrist to look at the watch and a card opens over it with how long food and water will last, and how long until dark. In the menus, lists stay on the left and whatever you choose opens on the right.',
    ),
    card(
      'When something is missing',
      'Settlement, then Stores, counts the goods on your shelves. It leaves out loads on the road and materials set aside for jobs. If a job is short of something, a courier is sent for it. The courier waits when there is no stock, nobody free, no space or no safe way through.',
    ),
    card(
      'Saving',
      'The game saves itself every few seconds, when you pause and when you leave. There are five slots, kept by this browser on this device. From Load game you can save a copy as a file, or bring one in from another device. Time stops while the page is hidden or closed. Sleeping runs everything 30 times faster until dawn, or until a wall falls or somebody is killed.',
    ),
    card(
      'Zombies and survivors',
      'Zombies run at anyone they can see. When they lose sight they shamble on to where they last saw someone. A survivor who sees one goes the other way, to a base they know, into the nearest house, or out of sight behind cover. Armed survivors stand their ground while the odds are fair and their mindset allows it. Couriers go round zombies and keep hold of their loads. Anyone working outdoors stops when a zombie comes close, and carries on where they left off once it is safe. If they were chased far away, someone free at the gate takes over.',
    ),
  ],
)
section(
  'controls',
  'Controls',
  'The game plays the same on a Meta Quest, a phone and a computer, and a saved copy opens on any of them.',
  [
    card('Comfort and access', 'In Options. It works the same on a page and in a headset.', [
      ['Text size', 'Normal, large or largest, in every menu, sign and message'],
      ['Stronger contrast', 'Black behind brighter words, and a line round every button'],
      ['Colours', 'A set that people with red and green blindness can tell apart'],
      ['Less movement', 'No lightning flashes, sliding, swaying or pulsing'],
      ['Captions', 'What there is to hear in the village, and where, in a few words'],
      ['Pause in menus', 'Time stops while a menu is open. You can still give orders'],
      ['Messages', 'Stay for longer, or much longer'],
    ]),
    card('Quest controllers', 'Point with either hand. A dot shows where you are aiming.', [
      ['Trigger', 'Choose what the dot is on. You can also touch it with a fingertip'],
      ['Hold the trigger', 'With a wall in hand, draws a row of them in the open field'],
      ['Hold still', 'Keep the dot on a roof for 0.6 seconds to open it. Options can turn this off'],
      ['Grip', 'Squeeze near the map to pick it up. Use both hands to resize it'],
      ['Grip on a menu', 'Point at a menu and squeeze to move it'],
      ['Right stick', 'Turn and zoom the map, or turn the pages of a menu'],
      ['Left stick', 'Slide the map'],
      ['A', 'Ring the bell'],
      ['B', 'Open the menu, or go back'],
      ['Y', 'Orders for people and groups'],
      ['X', 'Bring the map and menu back in front of you'],
      ['Left-handed', 'A switch in Options that swaps the sticks and buttons of the two controllers'],
    ]),
    card('Bare hands', 'Put the controllers down and the headset follows your hands instead.', [
      ['Pinch', 'Choose what the dot is on'],
      ['Fingertip', 'Tap a roof or a button, or draw walls on the open field'],
      ['Fist', 'Close your hand beside the map to pick it up. Use both to resize it'],
      ['Watch', 'Tap your wrist to open the menu'],
    ]),
    card(
      'The sign above the map',
      'It shows the time, your people, the zombies and your stores. Below that is the most important thing to deal with. Press it to go there. The buttons beside it open the menu, ring the bell, pause, and change the speed.',
    ),
    card('Headset options', 'Find these under Options, then Headset.', [
      ['Menus', 'Further away is easier on the eyes. Within reach lets you touch the buttons'],
      ['Around you', 'In AR, swaps your own room for the hellscape and back'],
      ['Picture', 'Automatic lowers the detail for a moment whenever frames would be late'],
      ['Vibration', 'A small tap in the controller for each thing you point at or press'],
    ]),
    card('Phone', 'Choose any roof to see what you can do there.', [
      ['Drag', 'Move the map'],
      ['Pinch', 'Zoom, and twist to turn it'],
      ['With a piece in hand', 'One finger puts it down in the open field, and two move the map'],
    ]),
    card('Mouse and keyboard', 'Point at a roof for its name, and click to open it.', [
      ['Drag', 'Move the map. Hold Shift to turn it'],
      ['Wheel', 'Zoom. The + and - keys do the same, and 0 puts it back'],
      ['Space', 'Pause'],
      ['1 to 4', 'Game speed'],
      ['M', 'Settlement'],
      ['B', 'Ring the bell'],
      ['Escape', 'Go back, or open the game menu'],
    ]),
  ],
)
const minutes = (ticks) => ticks / 600
section(
  'fighting',
  'Fighting and wounds',
  'Everyone carries their own weapons and armour, one of each kind. They take the best your bases can spare, hand back what is still good, and use it until it wears out.',
  [
    ...Object.entries(hands).map(([k, v]) =>
      card(
        word(k)[0].toUpperCase() + word(k).slice(1),
        '',
        [
          ['Stored as', slug(k)],
          ['Each blow', v.blow + ' damage, every ' + SWING / 10 + ' seconds'],
          ['Lasts', v.uses + ' blows'],
        ],
        'In the hand',
      ),
    ),
    ...Object.entries(guns).map(([k, v]) =>
      card(
        word(k)[0].toUpperCase() + word(k).slice(1),
        '',
        [
          ['Stored as', slug(k)],
          ['Each shot', v.shot + ' damage and one ammo'],
          [
            'Reaches',
            range.map((n) => n + v.reach).join(', ') +
              ' m, before and after each of the first three weapon studies',
          ],
          ['Out of ammo', v.blow + ' damage, up close'],
          ['Lasts', v.uses + ' shots'],
        ],
        'Gun',
      ),
    ),
    ...Object.entries(armour).map(([k, v]) =>
      card(
        word(k)[0].toUpperCase() + word(k).slice(1),
        '',
        [
          ['Stored as', slug(k)],
          ['Stops', Math.round(v.stops * 100) + '% of each bite'],
          ['Lasts', v.uses + ' bites'],
        ],
        'Armour',
      ),
    ),
    card(
      'Kinds of zombie',
      'The first days bring only Shamblers. The others join them one at a time, and there are a few more of each every day. All of them stay away if you switch off Stronger every dawn.',
      Object.values(breeds).map((b) => [b.many, (b.from ? 'From day ' + (b.from + 1) + '. ' : '') + b.says]),
    ),
    card(
      'Weather',
      'The sky changes every three hours or so, and an icon beside the clock shows when it matters. Every village has weather of its own. You can switch it off in Options.',
      [
        ['Rain', says.rain],
        ['Storm', says.storm + ' They come from up to ' + THUNDER + ' metres.'],
        ['Fog', 'In the small hours and the early morning. ' + says.fog],
      ],
    ),
    card(
      'Holding ground',
      'A new zombie has 100 health. A hit knocks it back and leaves it reeling for a moment. One person with a rough weapon will face one zombie, two will face three between them, and better weapons let them face more. Past that they run. So does anyone badly hurt. Someone with a gun carries ' +
        POUCH +
        ' ammo and refills it at any base that has some. Armed people with nothing to do guard whoever is out working on walls.',
    ),
    card(
      'Noise',
      'A gunshot brings zombies from ' +
        SHOT_HEARD +
        ' metres, and running feet from ' +
        STEPS_HEARD +
        '. Whoever can already see someone takes no notice. Survivors know how sound carries. They slip away at a walk when nothing is close, and go softly past a zombie that has not seen them. Someone with both a gun and a melee weapon uses the quiet one if a single blow will do, or if there are others near enough to hear. Hurt, cornered or crowded, they shoot.',
    ),
    card(
      'Mindset',
      'Armed people share one memory of how their fights have gone. It is saved with the game, and it decides who stands when trouble comes. Weapons and armour, under Survivors, shows how they feel now.',
      [
        ['At first', 'One armed person will stand and fight'],
        [
          'One dies alone',
          'The rest stop fighting alone. They run to somebody else who is armed, and stand together',
        ],
        [
          'Two die together',
          'Half the time they stand, and half the time they run. If it happens again the chance halves again, but never below ' +
            percent(FLOOR),
        ],
        [
          'Each win',
          'A zombie beaten in the open brings back ' +
            percent(WIN) +
            ', first for standing together, then for standing alone. A last stand brings back double',
        ],
      ],
    ),
    card(
      'Cornered',
      'When every way out is blocked, there is a ' +
        percent(LAST_STAND) +
        ' chance that everyone there turns and fights, whatever the odds and whether or not they are armed. They strike faster than usual. Bare hands do ' +
        FISTS +
        ' damage. As soon as there is a gap, anyone who would not normally stand runs for it.',
    ),
    card(
      'At the walls',
      'Zombies beat on a wall for a while, then lose interest. Anyone armed inside hits back. A guard does it faster, uses the full range of a gun, and halves the damage to the wall.',
    ),
    card(
      'Bites and infection',
      'A bite does 15 damage on the first day, and twice that at night. The zombie also grabs hold for a second. One is easy to shake off, but several can keep someone there until a friend knocks one back. About two bites in three pass on an infection, which takes a point of health every four seconds until it is treated. Anyone who dies gets up again as a zombie.',
    ),
    card(
      'Hidden bites',
      'Somebody infected who comes in among others may own up to it or hide it. It is an even chance, unless their group was within ' +
        WITNESS +
        ' metres and saw it happen, in which case everyone knows. Whoever owns up is treated. Whoever hides it carries on as usual while their health runs down. The others may notice as it gets worse. To be sure, open whoever it is and choose Tell the others. Anyone who dies indoors gets up in there, with whoever else is inside. If the bite was known they are ready for it. If not, it strikes first.',
    ),
    card('Treatment', 'The bitten go to the nearest base they know, and to a clinic if there is one.', [
      ['Nothing in store', 'About a minute and a half'],
      ['With medicine', 'About half a minute, and less with antibiotics, treatments or suppressants'],
      ['At a clinic', 'Quicker again, and quicker still with better beds and trained staff'],
    ]),
    card(
      'The bell',
      'Ringing it draws zombies to the chapel for 18 seconds. Then it needs a minute before it can ring again. It helps most when the work is somewhere else, or when the chapel is well defended.',
    ),
  ],
)
section(
  'scavenging',
  'Scavenging',
  'Every building can be searched. A first look takes 6 seconds. Going through every room takes 18 more, finds half as much again, and may turn up something rare. Bigger buildings hold more, and those with zombies in them hold half as much again. Finds stay put for a minute and a half in case you want the building, then free people carry them to your nearest base.',
  [...types, ...new Set(places.map((p) => p.type))].map((name) => {
    const [plain, rare] = finds[name],
      hiding = places.filter((p) => p.type === name).reduce((n, p) => n + p.people, 0),
      ids = Array.from({ length: PLOT }, (_, id) => id).filter((id) => typeOf(id) === name)
    return card(name, '', [
      ['Usually', list(Object.keys(plain).map((k) => (k in hands ? word(k) + 's' : slug(k).toLowerCase())))],
      ['Perhaps', list(rare.map((b) => describe(b)))],
      ['Zombies inside', ids.some(nest) && 'At the start, in all of them'],
      ['People hiding', hiding && String(hiding)],
    ])
  }),
)
section(
  'country',
  'Round the village',
  'The map is more than twice the size of the village. Every place outside it has a signpost. Press one, or choose Buildings, then Places to go, to see what is there and to say how many people should gather there. They fetch whatever you are shortest of, until you tell them to stop.',
  zones
    .filter((z) => z.key !== 'field')
    .map((z) => {
      const inside = places.filter((p) => p.zone === z.key),
        people = inside.reduce((n, p) => n + p.people, 0),
        nests = inside.reduce((n, p) => n + p.nest, 0),
        sleeps = inside.reduce((n, p) => n + p.beds, 0)
      return card(z.title, z.says, [
        ['To gather', list(z.gives.map((k) => kinds[k].many))],
        ['Buildings', inside.length && list([...new Set(inside.map((p) => p.type))])],
        ['Zombies indoors', nests && nests + ' to begin with'],
        [
          'People hiding',
          people && people + '. They join you once their building is searched, if there are beds',
        ],
        ['Beds', sleeps && sleeps + ', once you hold all of it'],
      ])
    }),
)
section(
  'field',
  'The open field',
  'South of the village is an empty field, laid out in squares four metres wide. Choose a piece on its page, then press where it should go. Hold and draw for a whole row of walls. A ghost shows where it will stand, green where it fits and red where it does not. Anybody free then fetches the materials from your nearest base and builds it.',
  [
    ...Object.entries(pieces).map(([k, v]) =>
      card(
        v.title,
        {
          wall: 'Stops zombies, once the ring goes all the way round. Until then it is only something to walk round.',
          gate: 'Your people go through it. Zombies cannot. If you close a ring without one, a piece of it is made into a gate.',
          tower: 'Goes on a corner. Everybody defending the walls it stands on reaches further.',
          tent: 'Sleeps ' + SLEEPS + ', as long as there are walls all round it.',
          cabin:
            'A building like any other, which counts towards the most you can hold. Give it work, or make it your main settlement. Its walls are the ones you put round it. There is room for ' +
            PLOTS +
            '.',
        }[k],
        [
          ['Uses', bag(price(k))],
          ['Takes', seconds(+effort(k, 1).toFixed(1)) + ', for one builder'],
        ],
        'Pieces',
      ),
    ),
    ...tiers.slice(1).map((t, i) =>
      card(
        t.title,
        i ? '' : 'What everything is built in to begin with.',
        [
          ['A wall', bag(price('wall', i + 1)) + ', ' + Math.round(toughness('wall', i + 1)) + ' strength'],
          ['A gate', bag(price('gate', i + 1)) + ', ' + Math.round(toughness('gate', i + 1)) + ' strength'],
          ['A tower', bag(price('tower', i + 1))],
          ['Study first', t.study && studies[t.study].label],
        ],
        'Strength',
      ),
    ),
    card(
      'Stronger walls',
      'Rebuild every wall, on the page for the field, has builders change one piece after another. The old one stands until the new one is ready, so there is never a gap.',
    ),
    card(
      'Mending and moving',
      'A wall below ' +
        percent(WORN) +
        ' of its strength is mended without being asked, and one that has been knocked down is built again. Take away forgets a plan, or takes a finished piece down and gives back half of what it cost. Cabins stay where they are.',
    ),
  ],
)
section(
  'milestones',
  'Milestones',
  'Things worth reaching, from a first roof to a village that is safe again. Each one gives people hope, and all work goes ' +
    percent(HOPE) +
    ' faster for good. Some bring something useful as well, or newcomers who have heard of you. They come by day, once there are beds for them. Choose Settlement, then Milestones, to see how far along each one is.',
  goals.map((g) => card(g.title, g.how, [['Brings', gift(g)]])),
)
section(
  'stores',
  'Everything you can store',
  resources.length +
    ' kinds of goods, where they come from and what uses them. Meals, medicine, building work and equipment draw on them too.',
  resources.map((k) => {
    const fit = installations[k]
    return card(slug(k), '', [
      [
        'From',
        list([
          ...Object.values(kinds)
            .filter((v) => v.good === k)
            .map((v) => v.title + ' (on the map)'),
          ...recipes.filter((r) => r.out[k]).map((r) => r.label + ' (' + r.f.title + ')'),
        ]),
      ],
      ['Used for', list(recipes.filter((r) => r.cost[k]).map((r) => r.label))],
      [
        'Studies',
        list(
          Object.values(studies)
            .filter((r) => r.cost[k])
            .map((r) => r.label),
        ),
      ],
      ['Fits', fit && fit[0]],
    ])
  }),
)
section(
  'jobs',
  'Survivors and supplies',
  'The eleven trades are ' +
    lower(list(professions)) +
    '. Any adult can learn a trade by doing rank I work. The game picks someone free with enough skill, and prefers people who live there. Children do not work.',
  [
    card(
      'Skills and training',
      'Skill grows with work. To teach someone faster, post them to a Barracks and choose a course. Training takes 20 seconds for each rank already held. Past rank II it needs a study first.',
      [
        ['Experience', 'Ranks I to V need ' + list(thresholds.map(String))],
        ['Uses', '2 food, 1 water and 1 note for each rank already held'],
      ],
    ),
    card(
      'The main settlement',
      'You choose it: press Settlement, then Buildings, then Choose main settlement. Every place that could be it glows gold on the map. It can be any building of yours, or your walls in the open field once they go all the way round, where a camp goes up inside. A gold banner flies over it, and you can change it whenever you like. Free people wait inside, and anyone within 45 metres runs there when zombies come. Nobody needs a bed to go indoors. Beds only limit how many can join you. Every other base is an outpost.',
      [
        ['Wait at home when free', 'Off, they scout and keep watch outside'],
        ['Hide when zombies come', 'Off, armed people near home stand and fight'],
        ['Bring gathered goods here', 'Off, they go to the nearest base'],
        [
          'Get what jobs are short of',
          'On, people make or gather whatever a job is missing. Off, you order it all yourself',
        ],
        ['Keep everyone in', 'Nobody starts work anywhere else until it is off'],
      ],
    ),
    card(
      'Settlement research',
      'Studied only at the main settlement, and it helps the whole village. You can hold ' +
        limits[0] +
        ' buildings to begin with, and Expansion raises that to ' +
        limits.at(-1) +
        '. If home moves, everything learned comes too.',
      Object.values(charter).map((c) => [
        c.title,
        c.gives(1) + ' at first, then ' + c.gives(4).toLowerCase(),
      ]),
    ),
    card(
      'Crews',
      'Post people to a specialist building, under Crew, and everything done there goes faster. Each one counts while they are there and well, up to ' +
        percent(MOST_BOOST) +
        ' between them.',
      [
        ['Anyone', percent(0.05) + ', and ' + percent(0.03) + ' for each rank in its trade'],
        ['Their own trade', percent(0.06) + ' more'],
        ['Places', 'Three at rank I, and one more for each rank'],
      ],
    ),
    card(
      'Food, water and health',
      'Everyone needs one food and one water every ' +
        minutes(MEAL) +
        ' minutes, and a ration lasts twice as long as fresh food. They eat at any base within ' +
        TABLE +
        ' metres that has some, so one well-stocked base feeds its neighbours. A minute late and hungry people work at half speed, and thirst slows them by a fifth more. Each person has a food bar and a water bar. When one is empty they slowly lose health until they eat or drink, or die. Anyone free with nothing in reach walks to a base that has some.',
    ),
    card(
      'Groups',
      'Survivors, then Groups, puts people together. Plus and minus there add and remove groups, up to twenty. They move, run and shelter as one. When a member has a job, whoever is free goes along, and each helper adds half as much work again.',
    ),
    card(
      'Scavenging',
      'Open a survivor or a group and choose Go and scavenge. By day they go through the buildings within 60 metres of your bases, one after another, and carry home what they find once a base has walls. A group does each building together. They keep out of any with zombies inside, and stop when everything close is searched or you give them another order.',
    ),
    card(
      'Who is where',
      'People who go into a building leave the map. The number over a roof is how many are inside, and the bar under it is how strong the walls are.',
    ),
    card(
      'Work and deliveries',
      'One team works in a building at a time, and up to 16 jobs can wait there. Ask for a number of batches, a job that repeats, or a level to keep in stock. Essential work goes first. Couriers carry ' +
        load({ xp: {} }) +
        ' units, and more with experience, a better warehouse or a vehicle. By hand, anything over ' +
        LIGHT +
        ' slows them a little. Keep something in reserve to stop the last of it being sent away. If a courier is killed, the load stays in the road until someone fetches it.',
    ),
    card(
      'Stock rules',
      'Settlement, then Stores, then any goods, then Stock rule. Say how many to keep at the main settlement, and couriers send the rest to whichever outpost has least. When home runs low it asks for some back. Reserves and planned jobs are never touched.',
    ),
    card(
      'Dangerous roads',
      'Every route shows how risky it is. Trips under ' +
        SHORT +
        ' metres are safe. Longer ones can be ambushed by two or three zombies, more often after dark or with zombies near the way. Open a route to give it a group as an escort. They walk with the courier, who waits for them, and are set upon less than half as often.',
    ),
    card(
      'Food that goes off',
      'A building keeps up to ' +
        KEEPS +
        ' fresh food without trouble. Of anything over that, ' +
        percent(ROT) +
        ' is lost each minute. A Warehouse with good storage racks, or a farm with good produce storage, slows that down and stops it altogether at rank V. Rations never spoil.',
    ),
    card(
      'What things are worth',
      'Each kind of goods has a worth, shown when you open it in Stores. It doubles when you have none and halves when there is far more than you need. Couriers see to the scarcest goods first, and traders set their prices by it.',
    ),
    card(
      'Visiting traders',
      'Once the main settlement has walls, another camp calls by day now and then, and stays about ' +
        STAY / 600 +
        ' minutes. A cart stands at the gate and an alert says so. Each brings up to four swaps, and each swap can be made twice. They want what you have plenty of. Good workshop goods are rare and dear, and the best are never for sale.',
    ),
    card('Storage and electricity', 'Advanced work needs power as well as space.', [
      ['Base storage', '100, and 60 more for each building rank'],
      ['Warehouse', '220 more for each building rank, and 60 for each rack rank'],
      ['Storage crate', '40 more'],
      ['Power', 'Ranks III, IV and V need 1, 2 and 3 kW'],
      ['Gates and lights', '1 kW each'],
    ]),
    card(
      'Gathering',
      'Trees, rocks, crops and the rest are out on the map, in the village and further out. Press one, and somebody free goes to it, works, and carries what they get to your nearest base. Press it again to call them off. Up to ' +
        WANTED +
        ' can be marked at once. Each is used up, leaves something behind, and grows back in a game day. Crops are the exception. Once picked they are gone for good, and traders bring no food, so build a farm before they run out.',
    ),
    ...Object.values(kinds).map((k) =>
      card(
        k.title,
        '',
        [
          ['Gives', k.n + ' ' + k.good.toLowerCase()],
          ['Takes', seconds(k.sec) + ', and the walk there and back'],
          ['Leaves', k.rest],
          ['Back in', k.once ? 'Never' : 'One game day'],
        ],
        'On the map',
      ),
    ),
  ],
)
section(
  'upgrades',
  'Buildings and workstations',
  'A new workplace starts at rank I, and so does every workstation in it. Each upgrade raises one of them by one rank. A workstation can never outrank its building. Times are at normal speed, before travel, hunger, skill and tools.',
  ranks.slice(1).map((name, i) => {
    const n = i + 1
    if (!i)
      return card(
        rank(n),
        'Choose what a walled building becomes. The materials are listed with each kind of workplace. It takes 10 seconds, and the workstations are included.',
      )
    return card(rank(n), '', [
      ['Building uses', bag(nextCosts[n])],
      [
        'Building takes',
        seconds([0, 0, 14, 24, 40, 65][n]) +
          ', by a Builder ' +
          roman[i] +
          ', after study ' +
          (n - 1) +
          ' of its own research',
      ],
      ['Workstation uses', bag(benchCosts[n])],
      ['Workstation takes', seconds(6 * n) + ', by someone of the right trade at rank ' + roman[i]],
    ])
  }),
)
const about = [
  'Cuts timber, makes walls, beds and storage. Its research unlocks stronger walls and defences.',
  'Makes fittings and plates, then steel, reinforcement and heavy armour. Leave some metal for a Power Station.',
  'Hurt people come here to be treated. Better beds, trained staff and medicine all shorten the wait. Families need one with a doctor or nurse.',
  'Grows the food your survivors eat. Send some to homes, clinics and barracks, and turn the rest into rations.',
  'Makes weapons and ammunition. Its research makes guns reach further. Free people come and collect what they need.',
  'Makes the notes, circuits and data that every other building needs for its later studies.',
  'Adds beds and teaches trades. Post someone here before choosing their course.',
  'Holds bulk goods, sorts scrap and speeds up deliveries. Each loading bay rank lets couriers carry two more.',
  'A generator makes 4 kW for each rank and burns fuel. A turbine adds 4 kW and needs none. Batteries hold up to 200 for each rack rank. Power reaches 26 metres, and 14 more for each switchboard rank, until a regional grid removes the limit.',
  'Collects rain and cleans it. Send the water where people live and work. Each clean tank rank adds 30 storage.',
  'Couriers pick up a vehicle here before a trip. Carts lose 3 condition a trip. Vans and trucks lose 6 and use one fuel. Service them before they reach zero.',
  'Radio brings new survivors when you have beds. Now and then someone turns up without it, if there is a bed, food and water for them. Find a distress signal before sending a rescue. Reconnaissance shows zombies nearby, and a powered relay shares it across town.',
  'Gives timed orders that speed up everything within 48 metres, or the whole settlement with a powered relay.',
]
for (const f of sectors)
  section('facility-' + f.id, f.title, about[f.id], [
    card(
      'Setting one up',
      '',
      [
        ['Uses', bag(f.cost)],
        ['Takes', seconds(10) + ', by a Builder I'],
        ['Ranks', f.tiers.map((v, i) => roman[i + 1] + ' ' + v).join(', ')],
      ],
      'Building',
    ),
    card(
      'Workstations',
      '',
      [
        ['Has', list(f.stations)],
        ['Improved by', f.role],
        [
          'Studies',
          f.tiers
            .slice(1)
            .map((_, i) => roman[i + 2] + ' ' + studies[f.branch + (i + 2)].label)
            .join(', '),
        ],
      ],
      'Equipment',
    ),
    ...[...f.recipes]
      .sort((a, b) => a.rank - b.rank)
      .map((r) =>
        card(
          r.label,
          '',
          [
            ['Uses', bag(r.cost)],
            [describe(r.out) ? 'Makes' : 'Result', result(r)],
            ['Takes', seconds(r.sec)],
            ['At', f.stations[r.station] + ' ' + roman[r.rank]],
            ['Needs', r.role + ' ' + roman[r.level]],
            ['Study first', studyNames(r.tech)],
          ],
          'Rank ' + roman[r.rank],
        ),
      ),
  ])
section(
  'forts',
  'Taking over and defending',
  'Walled buildings within ' +
    JOIN +
    ' metres of each other share one fence, with a yard inside. It runs across roads if it has to, with a gate wherever it does. Survivors use the gates, and zombies cannot. When a wall falls to nothing, repair it with a repair kit, or 3 wood and 1 stone.',
  [
    card('Taking a building', 'Clear it, search it for supplies, then make it yours.', [
      [
        'Clear',
        '4 seconds, and 4 more for each zombie inside, by a Guard I. Without a weapon it is slower, and twice as likely to end in a bite',
      ],
      ['Scavenge', seconds(6) + ', and 18 more to search every room'],
      ['Take over', seconds(6)],
      ['Hide', 'Anyone can shelter in a cleared building until you call them back'],
    ]),
    ...defences.map(([name, cost, , sec], i) =>
      card(
        name,
        i ? '' : 'Joining the walls next door takes 4 seconds more.',
        [
          ['Strength', String([150, 350, 700, 1250][i])],
          ['Uses', bag(cost)],
          ['Takes', seconds(sec) + ', by a Builder ' + roman[Math.max(i, 1)]],
          ['Study first', i && studies['construction' + (i + 1)].label],
        ],
        wallNames[i + 1] + ' walls',
      ),
    ),
    ...Object.entries(installations).map(([k, [label, r, hp]]) =>
      card(
        label,
        '',
        [
          ['Adds', hp + ' strength'],
          ['Uses', describe({ [k]: 1 })],
          ['Takes', seconds(6 * r) + ', by a Builder ' + roman[Math.max(1, r - 1)]],
          ['Study first', r > 1 && studies['construction' + r].label],
        ],
        'Defences',
      ),
    ),
    card(
      'Standing guard',
      'A guard halves the damage to a wall and fights back faster than anyone else inside. Towers, alarms, guard positions and powered defences widen what they can cover. Keep weapons and ammo in store so they can shoot. They stay until you stand them down.',
    ),
  ],
)
for (const [key, [title]] of Object.entries(branches)) {
  const items = Object.values(studies).filter((r) => r.branch === key)
  const f = sectors.find((a) => a.branch === key)
  section(
    'tech-' + key,
    title + ' research',
    'Four studies at a ' +
      f.title +
      ', one after another. Each one makes all the work there ' +
      percent(LEARNED) +
      ' faster.',
    items.map((r) => {
      const n = r.rank + 1,
        unlocks = [f.title + ' and its workstations to rank ' + roman[n]]
      unlocks.push(...f.recipes.filter((a) => a.rank === n).map((a) => a.label))
      if (key === 'construction')
        unlocks.push(
          ...(n < 5 ? [wallNames[n] + ' walls'] : []),
          ...Object.values(installations)
            .filter((a) => a[1] === n)
            .map((a) => a[0]),
        )
      if (key === 'training') unlocks.push('Training to rank ' + roman[n])
      if (key === 'equipment' && n < 5) unlocks.push('Longer reach for guns')
      if (r.key === 'medicine2') unlocks.push('A lower chance of infection')
      return card(
        r.label,
        '',
        [
          ['Uses', bag(r.cost)],
          ['Takes', seconds(r.sec)],
          ['At', f.stations[0] + ' ' + roman[r.rank]],
          ['Needs', f.role + ' ' + roman[r.level]],
          ['Study first', studyNames(r.tech)],
          ['Unlocks', list(unlocks)],
        ],
        'Rank ' + roman[n],
      )
    }),
  )
}
section(
  'families',
  'Families',
  'Adults decide for themselves whether to have children. Everything is measured in game time, and newcomers and births share the same beds.',
  [
    card('A home', 'Use a Barracks, or add a residential wing to any walled building.', [
      ['Residential wing', '6 wood and 2 cloth, 14 seconds'],
      ['Nursery', '1 bed, 2 cloth and 4 wood, 18 seconds, by a Nurse I'],
      ['Schoolroom', '3 planks and 3 notes, 20 seconds, by a Researcher I'],
      ['Extra beds', 'Up to three in each building, 6 seconds each'],
    ]),
    card(
      'Safe and well',
      'Homes are looked at every six game hours. Each needs spare beds, walls of at least 40 strength, and 4 food and 4 water in store. There must also be a Medical Facility with walls, medicine and a doctor or nurse. A pregnancy uses 2 food and 2 water from the home, and 1 medicine from the clinic.',
    ),
    card(
      'Growing up',
      'Pregnancy lasts one to two game days. A newborn becomes a child after a day, a teenager after two more, and an adult two days after that. The nursery uses food and water. Lessons in a schoolroom give a new adult a head start in their trade.',
    ),
    card(
      'Settings',
      'Options, then Families, sets whether there are children at all, how likely they are, how fast they grow up, and how many people can live here, up to ' +
        SURVIVORS +
        '. How many you begin with is on the New game page. Lowering a limit never removes anyone.',
    ),
  ],
)
section(
  'outbreak',
  'How zombies get stronger',
  'Each dawn adds a share of the strength they started with. With the usual settings that is 5% more health and damage and 3% more speed for every day, up to twice the health and damage and 60% more speed.',
  [
    ...Object.entries(levels).map(([k, a]) =>
      card(k, '', [
        ['Survivors', String(a.people)],
        ['Zombies at the start', String(a.zombies)],
        ['Speed', '×' + a.speed],
        ['Damage', '×' + a.damage],
        ['See', a.sight + ' metres ahead, and 6 all round'],
        ['More each dawn', String(a.growth)],
        ['Come back by day', 'One every ' + Math.round(a.gap / 10) + ' seconds on day 1'],
        ['Streets full after dark', 'In about ' + Math.round(a.dusk / 600) + ' minutes'],
      ]),
    ),
    card(
      'At night',
      'From 20:00 to 06:00 every hit does twice the damage, on top of everything else. Zombies are drawn to the places where people live, and those that fell by day are soon replaced.',
    ),
    card(
      'Settings',
      'Options, then Zombie strength, changes how much faster, tougher and stronger they get each day, and where it stops. Settlement, then Outbreak, shows how strong they are today.',
    ),
  ],
)

const escape = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;')
const style = `
:root{color-scheme:dark}
*{box-sizing:border-box}
html{scroll-padding-top:92px}
body{margin:0;background:#0b181a;color:#eef2ea;font:16px/1.55 system-ui,sans-serif}
header,main,nav>div,footer{width:min(1160px,100% - 32px);margin:auto}
header{padding:52px 0 26px}
h1,h2{font:400 clamp(36px,6vw,60px)/1.05 Georgia,'Times New Roman',serif;letter-spacing:-.02em;margin:0 0 12px;text-wrap:balance}
h2{font-size:clamp(27px,3.4vw,36px);margin:0 0 6px}
p{margin:0;max-width:70ch;color:#bccfc8;text-wrap:pretty}
header p{font-size:18px;margin-bottom:20px}
a{color:#0a2622;background:#61edce;font-weight:650;text-decoration:none;padding:11px 18px;border-radius:9px;display:inline-block}
nav{position:sticky;top:0;background:#0b181af5;padding:12px 0;border-block:1px solid #2a4042;z-index:2}
nav>div{display:flex;gap:9px}
input,select{background:#152c2d;color:inherit;border:1px solid #47666a;border-radius:9px;min-width:0;height:48px;padding:0 14px;font:inherit;flex:1}
:focus-visible{outline:3px solid #61edce;outline-offset:2px}
section{padding:38px 0 6px}
section>div{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(330px,100%),1fr));gap:12px;margin-top:18px}
article{background:#10262a;padding:17px 18px 18px;border-radius:11px;overflow-wrap:anywhere;font-size:15px}
article p{font-size:15px}
h3{margin:0 0 7px;font-size:17px;line-height:1.3;color:#fff;display:flex;gap:12px;justify-content:space-between}
h3 span{color:#f5bf70;font-size:13px;font-weight:600;white-space:nowrap;padding-top:2px}
dl{margin:0;display:grid;grid-template-columns:auto 1fr;gap:4px 14px}
p+dl{margin-top:11px}
dt{color:#8fb3ab}
dd{margin:0}
#empty{padding:44px 0}
footer{padding:60px 0;color:#8fb3ab}
@media(max-width:480px){dl{grid-template-columns:1fr;gap:0}dd{margin-bottom:7px}}
@media print{nav,header a{display:none}article{break-inside:avoid;border:1px solid #999}*{color:#111!important;background:#fff!important}}`
const draw = ({ title, body, facts, tag }) =>
  `<article><h3>${escape(title)}${tag ? `<span>${escape(tag)}</span>` : ''}</h3>${body ? `<p>${escape(body)}</p>` : ''}${
    facts.length
      ? `<dl>${facts.map(([k, v]) => `<dt>${escape(k)}</dt><dd>${escape(v)}</dd>`).join('')}</dl>`
      : ''
  }</article>`
const workstations = sectors.reduce((n, f) => n + f.stations.length, 0),
  projects = Object.keys(studies).length + 4 * Object.keys(charter).length
const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#0b181a">
<title>Alderwick settlement handbook</title>
<style>${style}</style>
</head>
<body>
<header>
<h1>Settlement handbook</h1>
<p>Everything in Alderwick: ${sectors.length} workplaces, ${workstations} workstations, ${resources.length} kinds of goods, ${recipes.length} jobs and ${projects} studies.</p>
<a href="./">Play Alderwick</a>
</header>
<nav aria-label="Handbook"><div><input type="search" aria-label="Search the handbook" placeholder="Search"><select aria-label="Go to a chapter"><option value="">Chapters</option>${sections
  .map((x) => `<option value="${x.id}">${escape(x.title)}</option>`)
  .join('')}</select></div></nav>
<main>
<p id="empty" hidden>Nothing matches that. Try the name of a building, a job or something you need.</p>
${sections
  .map(
    (x) =>
      `<section id="${x.id}"><h2>${escape(x.title)}</h2><p>${escape(x.lead)}</p><div>${x.items.map(draw).join('')}</div></section>`,
  )
  .join('\n')}
</main>
<footer>Alderwick, village survival in the West Country</footer>
<script>
const input=document.querySelector('input'),select=document.querySelector('select')
const chapters=[...document.querySelectorAll('section')].map(s=>({s,title:s.querySelector('h2').textContent.toLowerCase(),cards:[...s.querySelectorAll('article')].map(a=>({a,words:a.textContent.toLowerCase()}))}))
function search(){
 const words=input.value.trim().toLowerCase()
 let found=false
 for(const {s,title,cards} of chapters){
  const all=title.includes(words)
  let some=false
  for(const c of cards){
   c.a.hidden=!all&&!c.words.includes(words)
   some||=!c.a.hidden
  }
  s.hidden=!some
  found||=some
 }
 document.querySelector('#empty').hidden=found
}
input.oninput=()=>{search();scrollTo(0,document.querySelector('header').offsetHeight)}
select.onchange=()=>{input.value='';search();if(select.value)document.getElementById(select.value).scrollIntoView();else scrollTo(0,0)}
</script>
</body>
</html>
`
writeFileSync(process.argv[2] || '../handbook.html', page)
