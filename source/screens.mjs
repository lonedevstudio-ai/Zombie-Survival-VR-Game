// The title, save, pause, settings and help menus. Settlement menus live in
// management.mjs. Both return the same description of a screen.
import { levels } from './economy.mjs'
import { modifiers } from './chronicle.mjs'
import { axes, hints, unit } from './readout.mjs'
import { plural } from './advice.mjs'
import { sheet } from './rows.mjs'
import { ending, causes, figures, reached, goals } from './goals.mjs'

const about = {
  Easy: 'A gentle start. They see poorly and are slow to come back.',
  Normal: 'More hands, three times the zombies, and nights to prepare for.',
  Hard: 'Zombies everywhere, faster and stronger. Expect to lose people.',
}
const percent = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]
const ago = (time) => {
  const m = Math.round((Date.now() - time) / 60000)
  return m < 1
    ? 'just now'
    : m < 60
      ? plural(m, 'minute') + ' ago'
      : m < 1440
        ? plural(Math.round(m / 60), 'hour') + ' ago'
        : new Date(time).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
}
const describe = (v) => v.when + '. ' + plural(v.people, 'survivor') + ', ' + plural(v.claimed, 'building')

// Short enough to read in a headset. Each entry is one screen.
const lessons = {
  start: [
    'First steps',
    'map',
    'Get one building safe, then grow from there.',
    [
      ['1. Search the chapel', 'It holds your first supplies.'],
      ['2. Take it over', 'It becomes your base.'],
      ['3. Build a barricade', 'Walls keep zombies out. Hurt people come here to be checked.'],
      ['4. Choose what it becomes', 'Start with a Construction Workshop.'],
      ['5. Arm people', 'Rough weapons take two wood. The first ones wear out in a few minutes.'],
      ['6. Feed everyone', 'Add an Agricultural Facility and somewhere to collect water.'],
    ],
    'Not sure what to do? Settlement always shows a next step.',
  ],
  zombies: [
    'Zombies and survivors',
    'zombie',
    'Zombies run at anyone they can see and shamble when they cannot.',
    [
      ['Stay out of sight', 'Survivors go the other way, to a base they know or into the nearest house.'],
      ['Stand or run', 'Armed people fight while the odds are fair. Everyone else runs.'],
      ['They grab', 'One zombie is easy to shake off. Several are not, unless a friend steps in.'],
      ['Clear streets by day', 'Fallen zombies are slow to come back while it is light.'],
      [
        'Beware the dark',
        'From 20:00 the streets fill up, zombies come to your walls and hit twice as hard.',
      ],
      ['Ring the bell', 'It draws them to the chapel for 18 seconds. Then it needs a minute to rest.'],
    ],
  ],
  weather: [
    'Weather and worse zombies',
    'rain',
    'An icon beside the clock shows when the sky makes a difference.',
    [
      ['Rain', 'Zombies see and hear less, so it is a good time to go out. Barrels at your bases fill up.'],
      ['Fog', 'Nobody sees far, zombies or people.'],
      ['Storms', 'Thunder draws zombies to wherever it strikes.'],
      ['Runners', 'Quick, but one good blow stops them.'],
      ['Brutes', 'They break walls and hardly feel a club. Shoot them.'],
      ['Screamers', 'Weak, but their screams call the others. Stop them first.'],
    ],
  ],
  country: [
    'The country outside',
    'map',
    'There is more beyond the village, and each place is good for something else.',
    [
      ['Building site', 'Girders, bricks, planks and tools, round a tower nobody finished.'],
      ['Forest and quarry', 'Plenty of wood and stone, with coal and sulfur in the rock.'],
      ['Farmland', 'The last big harvest. Once it is picked, food only comes from your own farms.'],
      ['Hospital and police station', 'Medicine, weapons and ammo, and a lot of zombies indoors.'],
      ['Marsh and mini city', 'Clean water and reeds. Scrap, wiring, and beds for a great many people.'],
      ['Send people there', 'Press a signpost on the map, and choose how many gather there.'],
      [
        'Somebody may be in there',
        'People are hiding in some buildings. Search one, and they join you if you have beds.',
      ],
    ],
    'Buildings, then Places to go, lists them all.',
  ],
  field: [
    'A base of your own',
    'site',
    'The open field is empty, so that you can build what you like on it.',
    [
      [
        'Put up walls',
        'Press the Open field signpost and choose Wall. Press for one, or hold and draw a row.',
      ],
      ['Close the ring', 'Walls keep zombies out once they go all the way round. Leave a gate to use.'],
      [
        'Move in',
        'Once the ring is closed you can make it your main settlement. A camp goes up inside, or build a cabin.',
      ],
      [
        'Tents and towers',
        'Tents inside the walls sleep four each. Towers let the people behind them reach further.',
      ],
      ['Stronger walls', 'Wood to begin with. Construction research adds stone, steel and bastions.'],
      ['Change your mind', 'Take away removes a plan. A finished piece gives back half of what it cost.'],
      ['Who builds it', 'Anybody free, with materials from your nearest base. They mend it too.'],
    ],
  ],
  groups: [
    'Groups and buildings',
    'people',
    'Put people together under Survivors, then Groups.',
    [
      ['Sticking together', 'A group moves, runs and shelters as one.'],
      ['Making more', 'Plus and minus on the Groups page add and remove groups, up to twenty.'],
      ['Scavenging', 'Tell one person or a group. They search building after building close by.'],
      ['Working together', 'Give one of them a job, and whoever is free goes along and helps.'],
      ['Going inside', 'People indoors leave the map. The number over the roof is how many are in there.'],
      ['How the walls are doing', 'The bar under the number. Green is sound, then amber, then red.'],
      [
        'Hidden bites',
        'Somebody bitten may keep it quiet, unless their group saw. Open them to tell the others.',
      ],
    ],
  ],
  weapons: [
    'Weapons and wounds',
    'weapon',
    'Everyone carries their own weapon and armour.',
    [
      ['Making them', 'Rough weapons at a Construction Workshop. Better ones at a Weapons Workshop.'],
      ['Picking them up', 'Free people collect the best thing in your stores. Nothing to hand out.'],
      ['They wear out', 'So keep a few spare. Guns also need ammo.'],
      ['Noise', 'A shot brings zombies from 35 metres, and running feet from 9.'],
      ['Keeping quiet', 'People know it. They go softly, and use a melee weapon when it gives better odds.'],
      ['Looking after builders', 'Armed people with nothing to do stand guard over anyone working on walls.'],
      ['Bites', 'The bitten go home to be checked. Until it is treated, an infection keeps doing harm.'],
      ['Medicine', 'It cures an infection three times as fast. A clinic is quicker still.'],
    ],
  ],
  mindset: [
    'Mindset',
    'heart',
    'Armed people remember how their fights have gone.',
    [
      ['At first', 'Anyone with a weapon will stand and fight, even alone.'],
      ['One dies alone', 'The others learn. They run to somebody else who is armed, and stand together.'],
      ['Two die side by side', 'Then it is an even chance whether they stay or run.'],
      ['Winning', 'Every zombie beaten in the open brings back a little nerve.'],
      ['Cornered', 'With nowhere left to run, everyone there may turn and fight, armed or not.'],
      ['How they feel now', 'Look in Settlement, under Survivors, then Weapons and armour.'],
    ],
  ],
  scavenging: [
    'Scavenging',
    'scavenge',
    'What a building holds depends on what it was.',
    [
      ['Farmhouses and stores', 'Food and water, and sometimes rations or medical kits.'],
      ['Garages and mills', 'Metal, scrap and planks, and sometimes tools or steel.'],
      ['Lodges and manors', 'Weapons, ammo and cloth, and sometimes a gun.'],
      ['Zombies inside', 'Half as much again to find, because nobody else has dared.'],
      ['Search every room', 'A slower second look, for more of the same and perhaps something rare.'],
      ['Bringing it home', 'Free people carry finds back to your nearest base.'],
    ],
  ],
  gathering: [
    'Gathering',
    'wood',
    'Trees, rocks, crops and springs are out on the map.',
    [
      ['Press one', 'Somebody free goes, and brings back what they get. Press again to call them off.'],
      ['It is used up', 'A tree leaves a stump. Point at it to see how long until it is back.'],
      [
        'It grows back',
        'After one game day, which is 17 minutes. Crops never do, so build a farm before they run out.',
      ],
      ['It is out in the open', 'Armed people with nothing to do go along to keep watch.'],
      ['Further out', 'Fuel, coal, sulfur, medicine, ammo and wiring are only found outside the village.'],
    ],
  ],
  supplies: [
    'Supplies',
    'stores',
    'Goods stay in the building where they were made.',
    [
      ['Work uses local stock', 'If something is missing, couriers bring it from your other buildings.'],
      ['Supply routes', 'Keep a building stocked, or move goods once.'],
      ['Meals', 'Everyone needs one food and one water every two minutes. A ration lasts twice as long.'],
      ['A table for everyone', 'People eat at any base within 45 metres that has something.'],
      ['Going without', 'Everyone has a food bar and a water bar. When one is empty, they slowly die.'],
      ['Dropped loads', 'Orange crates mark cargo left behind. Someone is sent to fetch it.'],
    ],
  ],
  controllers: [
    'Quest controllers',
    'headset',
    'Point with either hand. The dot shows where you are aiming.',
    [
      ['Choose', 'Pull the trigger, or touch with a fingertip', 'Trigger'],
      ['Pick up the map', 'Squeeze near it. Use both hands to resize', 'Grip'],
      ['Gather', 'Point at a tree, rock or crop and pull', 'Trigger'],
      ['Build in the open field', 'Choose a piece, then pull. Hold to draw a row', 'Trigger'],
      ['Turn and zoom the map', 'Turns a page when a menu is open', 'Right stick'],
      ['Slide the map', '', 'Left stick'],
      ['Ring the bell', '', 'A'],
      ['Open the menu, or go back', '', 'B'],
      ['Orders for people and groups', '', 'Y'],
      ['Bring everything back in front', '', 'X'],
    ],
  ],
  hands: [
    'Bare hands',
    'hand',
    'Put the controllers down and the headset follows your hands.',
    [
      ['Choose', 'Point and pinch, or touch with a fingertip', 'Pinch'],
      ['Build in the open field', 'Choose a piece, then draw on the table with a finger', 'Touch'],
      ['Pick up the map', 'Close your hand near it. Use both to resize', 'Fist'],
      ['Open the menu', 'Touch your watch, or the sign above the map', 'Watch'],
    ],
  ],
  screen: [
    'Phone, mouse and keyboard',
    'options',
    'Choose any roof to see what you can do there.',
    [
      ['Gather', 'Choose a tree, rock, crop or spring'],
      ['Build in the open field', 'Choose a piece, then press, or hold and draw a row'],
      ['Move the map', 'Drag it, or use two fingers while you have a piece in hand'],
      ['Zoom', 'Pinch, or scroll the wheel'],
      ['Turn the map', 'Hold Shift and drag, or use two fingers'],
      ['Pause', '', 'Space'],
      ['Settlement', '', 'M'],
      ['Orders for people and groups', '', 'Y'],
      ['Ring the bell', '', 'B'],
      ['Game speed', '', '1 to 4'],
      ['Go back', '', 'Esc'],
    ],
  ],
}

// What a left-handed player finds on the other controller.
const swapped = { A: 'X', B: 'Y', X: 'A', Y: 'B', 'Left stick': 'Right stick', 'Right stick': 'Left stick' }

export function screens(game) {
  const { prefs, saves, go } = game
  return function render(mode) {
    const ui = sheet(),
      { s } = game
    let title = 'Alderwick',
      desc = '',
      foot = '',
      icon,
      link = false
    const page = (label, mode, extra) => ui.link(label, () => go(mode), extra)
    switch (mode) {
      case 'home': {
        const last = saves.latest()
        desc = 'Village survival in the West Country'
        if (last)
          ui.act('Continue', () => game.load(last.k), {
            icon: 'play',
            style: 'primary',
            sub: last.v.level + '. ' + describe(last.v),
          })
        page('New game', 'new', { icon: 'plus', style: last ? '' : 'primary' })
        if (last || saves.keys.some(saves.summary)) page('Load game', 'load', { icon: 'save' })
        page('Options', 'options', { icon: 'options' })
        page('How to play', 'guide', { icon: 'book' })
        if (game.presenting)
          ui.act(game.mixed && game.around === 'room' ? 'Leave AR' : 'Leave VR', game.leave, { icon: 'exit' })
        if (!game.headset) foot = 'To play in VR, open this page in the browser on a Meta Quest.'
        break
      }
      case 'new': {
        title = 'New game'
        const slot = saves.free()
        if (!slot) {
          desc = 'All five save slots are full. Delete a game to make room.'
          page('Manage saved games', 'load', { icon: 'save' })
          break
        }
        desc = 'How hard should it be?'
        const party = game.scenario.start
        for (const [level, v] of Object.entries(levels))
          ui.act(level, () => game.start(level, slot), {
            icon: { Easy: 'farm', Normal: 'shield', Hard: 'zombie' }[level],
            sub: (party.people || v.people) + ' survivors, ' + v.zombies + ' zombies. ' + about[level],
          })
        ui.dial(
          'Survivors to begin with',
          party.people,
          [0, 10, 20, 30, 40, 60, 80, 100, 125, 150, 175, 200],
          (n) => game.setScenario(party, 'people', n),
          {
            icon: 'people',
            text: party.people ? String(party.people) : 'Usual',
            sub: 'More of them need more food, and draw more zombies',
          },
        )
        break
      }
      case 'load':
        title = 'Load game'
        icon = 'save'
        saves.keys.forEach((k, i) => {
          const v = saves.summary(k)
          if (v)
            ui.link(v.level + ', ' + v.when, () => game.inspect(k), {
              icon: v.people ? 'save' : 'zombie',
              tag: 'Slot ' + (i + 1),
              sub:
                (v.people
                  ? plural(v.people, 'survivor') + ', ' + plural(v.claimed, 'building')
                  : 'Everyone was lost') +
                '. Saved ' +
                ago(v.time),
            })
          else if (saves.damaged(k))
            ui.link('Damaged game', () => game.inspect(k), {
              icon: 'danger',
              tag: 'Slot ' + (i + 1),
              sub: 'It cannot be opened, but it still takes up a slot',
            })
        })
        desc = ui.rows.length
          ? 'Games are kept in this browser, on this device.'
          : 'No saved games in this browser yet.'
        if (!game.presenting)
          ui.act('Bring in a saved file', game.importSave, {
            icon: 'plus',
            sub: 'From another phone, computer or headset',
          })
        break
      case 'slot':
      case 'delete': {
        const v = saves.summary(game.slot)
        if (!v && !saves.damaged(game.slot)) {
          title = 'Load game'
          desc = 'That game is no longer here.'
          break
        }
        title = mode === 'slot' ? 'Slot ' + (saves.keys.indexOf(game.slot) + 1) : 'Delete this game?'
        icon = mode === 'slot' ? 'save' : 'trash'
        desc = v
          ? v.level + '. ' + describe(v) + '. Saved ' + ago(v.time) + '.'
          : 'This game is damaged and cannot be opened. If you have a copy saved as a file, delete this one and bring the copy in.'
        if (mode === 'slot') {
          if (v) ui.act('Load game', () => game.load(game.slot), { icon: 'play', style: 'primary' })
          if (v && !game.presenting)
            ui.act('Save a copy as a file', () => game.exportSave(game.slot), {
              icon: 'save',
              sub: 'To keep safe, or to play on another device',
            })
          page('Delete game', 'delete', { icon: 'trash', style: 'danger' })
        } else {
          ui.act('Delete it', () => game.erase(game.slot), {
            icon: 'trash',
            style: 'danger',
            sub: 'This cannot be undone',
          })
          page('Keep it', 'slot', { icon: 'back' })
        }
        break
      }
      case 'pause':
        title = 'Paused'
        icon = 'pause'
        desc = s.level + ', ' + game.when + '. ' + game.saved
        ui.act('Resume', game.resume, { icon: 'play', style: 'primary' })
        if (s.sleeping || game.night)
          ui.act(s.sleeping ? 'Wake up' : 'Sleep until dawn', game.sleep, {
            icon: s.sleeping ? 'sun' : 'moon',
            sub: 'Time runs 30 times faster. Work and fighting carry on',
          })
        ui.pick('Game speed', game.speeds, prefs.speed, game.setSpeed, { icon: 'clock' })
        page('Options', 'options', { icon: 'options' })
        page('How to play', 'guide', { icon: 'book' })
        ui.act('Save now', game.save, { icon: 'save' })
        if (game.presenting)
          ui.act(game.mixed && game.around === 'room' ? 'Leave AR' : 'Leave VR', game.leave, {
            icon: 'headset',
            sub: 'Carry on in the browser window',
          })
        ui.act('Save and quit to title', game.quit, { icon: 'exit' })
        break
      case 'lost': {
        const { says, lesson } = ending(s),
          nights = s.evolution.days,
          back = game.dawn
        title = 'Alderwick has fallen'
        icon = 'zombie'
        desc =
          says +
          ' You held out ' +
          (nights ? 'for ' + plural(nights, 'night') : 'until ' + game.when.replace(', ', ' at ')) +
          ', and reached ' +
          reached(s).length +
          ' of ' +
          goals.length +
          ' milestones.'
        if (lesson) {
          ui.stat('What brought you down', { icon: 'danger', style: 'wide', sub: causes(s) })
          ui.note(lesson, { icon: 'book' })
        }
        if (back)
          ui.act('Go back to ' + back.when.toLowerCase(), game.rewind, {
            icon: 'back',
            style: 'primary',
            sub: 'There were ' + plural(back.people, 'survivor') + '. Do it differently this time',
          })
        ui.act('Start again', game.again, {
          icon: 'play',
          style: back ? '' : 'primary',
          sub: 'A new village on ' + s.level + ', in place of this one',
        })
        ui.act('Look around', () => go(''), { icon: 'map' })
        ui.act('Return to title', game.quit, { icon: 'exit' })
        ui.head('What you did')
        for (const [label, icon, n] of figures(s)) ui.stat(label, { icon, tag: String(n) })
        break
      }
      case 'options':
        title = 'Options'
        icon = 'options'
        ui.pick('Game speed', game.speeds, prefs.speed, game.setSpeed, {
          icon: 'clock',
          sub: 'At 1× a day lasts 17 minutes',
        })
        page('Comfort and access', 'comfort', {
          icon: 'heart',
          sub: 'Text size, contrast, captions and less movement',
        })
        page('Sound', 'sound', {
          icon: 'sound',
          sub: prefs.audio.master ? 'Volume ' + prefs.audio.master + '%' : 'Muted',
        })
        page('Headset', 'headset', { icon: 'headset', sub: 'Menu distance, surroundings and picture' })
        page('Zombie strength', 'difficulty', { icon: 'zombie', sub: 'How much worse each dawn gets' })
        ui.toggle(
          'Rain, fog and storms',
          game.scenario.weather,
          (on) => game.setScenario(game.scenario, 'weather', on),
          { icon: 'rain', sub: 'They change what people and zombies see and hear' },
        )
        page('Families', 'population', { icon: 'family', sub: 'Children, growing up and population limits' })
        page('How to play', 'guide', { icon: 'book' })
        break
      case 'comfort': {
        const choose = (k, label, icon, sub) =>
          ui.toggle(label, !!prefs[k], (v) => game.prefer(k, v), { icon, sub })
        title = 'Comfort and access'
        icon = 'heart'
        ui.pick(
          'Text size',
          [
            [1, 'Normal'],
            [1.25, 'Large'],
            [1.5, 'Largest'],
          ],
          prefs.text,
          (v) => game.prefer('text', v),
        )
        choose(
          'contrast',
          'Stronger contrast',
          'sun',
          'Black behind brighter words, and a line round every button',
        )
        choose(
          'colours',
          'Colours for red and green blindness',
          'options',
          'Blue is good, yellow is a warning and orange is trouble',
        )
        if (game.still)
          ui.stat('Less movement', {
            icon: 'turn',
            style: 'wide',
            tag: 'On',
            sub: 'This device asks for it. Change it in the settings of the device',
          })
        else choose('calm', 'Less movement', 'turn', 'No lightning flashes, sliding, swaying or pulsing')
        choose('captions', 'Captions for sounds', 'sound', 'Says what there is to hear, and where')
        choose('hold', 'Pause while a menu is open', 'pause', 'You can still give orders')
        ui.pick(
          'Messages stay',
          [
            [1, 'Briefly'],
            [2, 'Longer'],
            [4, 'Longest'],
          ],
          prefs.patience,
          (v) => game.prefer('patience', v),
        )
        foot = 'Works the same on a page and in a headset.'
        break
      }
      case 'sound':
        title = 'Sound'
        icon = 'sound'
        desc = 'Voices and groans play when the map is fully zoomed in.'
        ui.toggle(
          'Sound on',
          prefs.audio.master > 0,
          (on) => game.setVolume('master', on ? prefs.audio.kept || 75 : 0),
          { icon: 'sound' },
        )
        for (const [k, label] of Object.entries({
          master: 'Everything',
          effects: 'Bell, work and buttons',
          people: 'Survivor voices',
          zombies: 'Zombies',
          ambience: 'Weather and wildlife',
          music: 'Music',
        }))
          ui.dial(label, prefs.audio[k], percent, (v) => game.setVolume(k, v), {
            text: prefs.audio[k] ? prefs.audio[k] + '%' : 'Off',
          })
        ui.act('Test the bell', game.testBell, { icon: 'bell', sub: 'Zombies will not hear it' })
        foot =
          !prefs.audio.effects && prefs.audio.master
            ? 'The bell and buttons are switched off'
            : game.audioStatus()
        break
      case 'headset':
        title = 'Headset'
        icon = 'headset'
        ui.pick(
          'Menus',
          [
            [false, 'Further away'],
            [true, 'Within reach'],
          ],
          prefs.near,
          (v) => game.prefer('near', v),
          { sub: prefs.near ? 'Close enough to touch with a finger' : 'Easier on the eyes. Point and press' },
        )
        if (game.mixed)
          ui.pick(
            'Around you',
            [
              ['room', 'Your room'],
              ['hell', 'Hellscape'],
            ],
            game.around,
            game.surround,
            { sub: 'Changes straight away' },
          )
        else if (game.passthrough)
          ui.stat('Play in your own room', {
            icon: 'shelter',
            style: 'wide',
            sub: game.presenting
              ? 'Leave VR, then choose Enter AR'
              : 'Choose Enter AR at the top of the page',
          })
        ui.pick(
          'Picture',
          [
            ['auto', 'Automatic'],
            ['sharp', 'Sharpest'],
            ['light', 'Lightest'],
          ],
          prefs.picture,
          (v) => game.prefer('picture', v),
          { sub: 'Automatic protects a steady 72 frames a second' },
        )
        ui.toggle('Open buildings by holding still', prefs.dwell, (v) => game.prefer('dwell', v), {
          icon: 'locate',
          sub: 'Keep the dot on a roof for 0.6 seconds',
        })
        ui.toggle('Left-handed', prefs.lefty, (v) => game.prefer('lefty', v), {
          icon: 'hand',
          sub: 'Swaps the sticks and buttons of the two controllers',
        })
        ui.toggle('Controller vibration', prefs.vibration, (v) => game.prefer('vibration', v), {
          icon: 'hand',
        })
        break
      case 'difficulty': {
        const e = game.scenario.evolution,
          m = modifiers(e, s?.evolution?.days || 0),
          set = (obj, k) => (v) => game.setScenario(obj, k, v)
        title = 'Zombie strength'
        icon = 'zombie'
        desc = s
          ? 'Today: speed ×' +
            m.speed.toFixed(2) +
            ', health ×' +
            m.health.toFixed(2) +
            ', damage ×' +
            m.damage.toFixed(2) +
            '.'
          : 'How much stronger zombies get each dawn.'
        ui.toggle('Stronger every dawn', e.enabled, set(e, 'enabled'), { icon: 'sun' })
        if (e.enabled)
          for (const [k, label, icon] of [
            ['speed', 'Speed', 'fast'],
            ['health', 'Health', 'heart'],
            ['damage', 'Damage', 'danger'],
          ]) {
            ui.dial(
              label + ' each day',
              e[k][0],
              [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 15, 20, 25],
              set(e[k], 0),
              { icon, text: '+' + e[k][0] + '%' },
            )
            ui.dial(label + ' at most', e[k][1], [0, 25, 50, 75, 100, 125, 150, 175, 200], set(e[k], 1), {
              icon,
              text: '+' + e[k][1] + '%',
            })
          }
        foot = 'Saved with this game and used for new ones.'
        break
      }
      case 'population': {
        const z = game.scenario.family,
          set = (k) => (v) => game.setScenario(z, k, v)
        title = 'Families'
        icon = 'family'
        desc = 'Only adults who choose to. Pregnancy lasts one to two game days.'
        ui.toggle('Allow children', z.growth, set('growth'), { icon: 'family' })
        if (z.growth) {
          ui.dial('Chance for each home', z.chance, [0, 10, 20, 30, 40, 50, 60, 75, 90, 100], set('chance'), {
            unit: '%',
          })
          ui.dial('Happiness needed', z.happiness, [50, 55, 60, 65, 70, 75, 80, 85, 90], set('happiness'), {
            unit: '%',
          })
          ui.dial('Spare beds needed', z.comfort, [1, 2, 3, 4], set('comfort'))
          ui.dial('Clinic bed rank needed', z.medical, [1, 2, 3, 4, 5], set('medical'))
        }
        ui.dial('Growing up', z.maturation, [0.5, 1, 1.5, 2, 3], set('maturation'), {
          text: z.maturation + '×',
          sub: 'Five game days to become an adult at 1×',
        })
        ui.dial(
          'Population limit',
          z.capacity,
          [5, 8, 12, 16, 20, 24, 30, 40, 60, 80, 100, 125, 150, 175, 200],
          set('capacity'),
          {
            icon: 'people',
          },
        )
        foot = 'Saved with this game and used for new ones.'
        break
      }
      case 'guide':
        title = 'How to play'
        icon = 'book'
        for (const [k, [label, icon, lead]] of Object.entries(lessons))
          if (k !== 'screen' || !game.presenting) ui.link(label, () => game.learn(k), { icon, sub: lead })
        link = !game.presenting
        break
      case 'lesson': {
        const [label, mark, lead, lines, last] = lessons[game.lesson] || lessons.start
        title = label
        icon = mark
        desc = lead
        for (const [text, sub, tag] of lines)
          ui.stat(text, { sub, tag: (prefs.lefty && swapped[tag]) || tag, style: 'wide' })
        foot = last || ''
        break
      }
      case 'adjust':
        title = 'Aim and watch'
        icon = 'locate'
        desc = 'Line the dot and the watch up with your own hands.'
        page('Aiming dot', 'laser', { icon: 'locate', sub: 'Where each finger points from' })
        page('Wristwatch', 'watch', { icon: 'clock', sub: 'Which wrist, and where it sits' })
        break
      case 'laser':
      case 'watch': {
        const beam = mode === 'laser',
          { lasers, watch, side, fine } = game.setup,
          values = beam ? lasers[side] : watch.v,
          by = (k) => (fine ? 1 : k < 3 ? 5 : 10)
        title = beam ? 'Aiming dot' : 'Wristwatch'
        icon = beam ? 'locate' : 'clock'
        ui.pick(
          beam ? 'Hand' : 'Wrist',
          [
            [0, 'Left'],
            [1, 'Right'],
          ],
          beam ? side : watch.side,
          (v) => game.tune((t) => (beam ? (t.side = v) : (t.watch.side = v))),
        )
        ui.pick(
          'Steps',
          [
            [true, 'Fine'],
            [false, 'Big'],
          ],
          fine,
          (v) => game.tune((t) => (t.fine = v)),
        )
        axes.forEach((name, k) => {
          const cap = k < 3 ? 90 : 180
          const move = (n) => () =>
            game.tune((t) => {
              const list = beam ? t.lasers[t.side] : t.watch.v
              t.axis = k
              list[k] = Math.max(-cap, Math.min(cap, list[k] + n * by(k)))
            })
          ui.step(
            hints[k],
            values[k] + unit(k),
            values[k] > -cap ? move(-1) : null,
            values[k] < cap ? move(1) : null,
          )
        })
        ui.act('Save', game.keepSetup, { icon: 'check', style: 'primary' })
        ui.act('Put back to normal', () => game.resetSetup(beam), { icon: 'back' })
        foot = game.setupChanged ? 'Not saved yet.' : 'Saved.'
        break
      }
    }
    return { title, desc, foot, icon, link, rows: ui.rows }
  }
}
