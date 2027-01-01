# Alderwick technical notes

The game is one self-contained HTML file with no network requests after it loads. To rebuild it and the handbook, run `npm install` and `npm run bundle` in this folder. Always rebuild the two together, because both read the same catalogue. Immersive sessions need HTTPS.

## How it fits together

The village runs in a worker. The page only draws and listens.

- `worker.mjs` owns the clock (100 ms a tick), care, arrivals and saves. `sim.mjs`, `layout.mjs` and `motion.mjs` move the crowd along the road graph.
- `behaviour.mjs` and `navigation.mjs` decide where survivors and zombies go. Survivors see 34 m. Someone on an errand goes round zombies, and runs only when one is within 6 m, or within 10 m and after them. At work outdoors that is 11 m and 22 m, and with nothing to do 20 m and 22 m. They run to a base they know, into the nearest house (`house`) or to an armed friend (`ally`), whichever is best. Armed people stand while the odds are fair and their mindset allows it (`brave`). When every way out is blocked (`cornered`), everyone there may make a last stand. Each choice is made once per encounter, kept in `agent.mood`, and shared by those side by side (`decide`). Armed people with nothing to do go to help a friend in trouble, and keep builders and each other company (`company`).
- Groups are lists of people in `s.groups`. A free member follows whoever in the group has a job, or else the lowest numbered (`leader`), heads for the same shelter (`follow`), and speeds the job up in `town.advance`.
- `trade.mjs` holds the sums for trade: `worth` and `scarcity`, `danger` for a route, `burden` for a load, `spoils` for a store of food, and `bargain` for what traders offer. `town.mjs` puts them to use in `shareOut` (stock rules, in `s.rules`), `roads` (route risk and ambushes), `rot`, `traders` and `swap` (`s.trader`). `ambush` in `worker.mjs` brings the zombies up. An escort is `escort`, a group's key, on a route and then on its deliveries.
- `layout.mjs` holds the size of the map and its roads. The first `old.nodes` and `old.edges` are the village as it always was, so never change their order. `zones.mjs` lists the places round it, their buildings (`places`, numbered on from the village), water, rock faces and signposts, and `scenery.mjs` draws them. A building's zombies, the people hiding in it and its beds are in `places`.
- `crews` in `town.mjs` keeps `s.crews[zone]` people gathering in a zone by marking the spots the village needs most. `comeOut` brings people out of a building once it has been searched, and `waiting` asks again when there are beds.
- `field.mjs` holds the rules for the open field, and the village and the page both work from it: where a piece fits (`problem`), what it costs, and which walls close a ring (`pens`). `s.field.pieces` is keyed by place, such as `h3,4` for a wall that runs east from corner 3,4. In `town.mjs`, `raiseWalls` sends builders out as `raise` jobs. In `worker.mjs`, `camps` turns rings into yards, `shelter` gives cabins their walls and counts tents, and `besiege` brings zombies up to them. `combat.mjs` wears down the very piece that is hit.
- A cabin in the field is a building with a number kept for it (`PLOT` onwards). Until it is built its site is `absent`, so skip those in any list of buildings.
- `harvest.mjs` lists what can be gathered. `board.mjs` places every spot from fixed seeds, trees first, and saves refer to spots by number, so never change their order. `s.cut` holds when each was used and `s.wanted` what the player has marked. `gather` in `town.mjs` sends people, `reap` does the work, and the load goes home as an ordinary delivery. The page draws them as one mesh (`growing`) and rewrites only the points of a spot that has changed.
- `boost` in `rules.mjs` is what one posted person adds to a specialist building, `present` whether they are there to add it, and `efficiency` the total, which `advance` in `town.mjs` applies to every job there.
- `yards.mjs` works out the fences: a hull round each joined group, as roomy as houses and the river allow, with a gate wherever a road crosses. `enclose` in `worker.mjs` puts them up whenever a building gains or loses its walls. `fence` in `navigation.mjs` marks them on the grid, 1 for fence and 2 for gate, and adds gates until every door can be reached. `clear` lets people through gates, and `shut` is the same check for zombies. `s.yards` is what the page draws.
- `s.hub` is the main settlement, or -1, and `homeOf(s)` the same while its walls stand. Only the player sets it, with the order `hub` and either an `id` or a point `at` inside a ring of walls in the open field. `choices` in `homes.mjs` lists every place that will do, for the menu and for the map. Where there is no cabin in the ring, `encamp` in `town.mjs` pitches a camp: a cabin with `camp` set, which does not count as a building until it is given other work. `s.habits` holds what the player has asked of people there.
- `branches` in `catalog.mjs` has one tree for each kind of building, and `studies` its four steps, ordered as `study:` at that building only. A study opens the same rank of building, workstations and recipes. `migrate` moves research from older saves across.
- `charter` in `rules.mjs` is the research done only at the main settlement, as orders named `town:`. `s.charter` holds how far each has got. `limits` is the most buildings at each stage of Expansion, and `lock` refuses a claim beyond it.
- `provide` in `town.mjs` runs when a request finds no stock anywhere. It queues the recipe that makes the goods, or marks a spot that gives them. Those orders carry `helper`.
- Noise is `sim.noise`. Shots carry `SHOT_HEARD` metres and anyone faster than `QUIET` is heard at `STEPS_HEARD`. A zombie that hears something goes to look, unless it can already see someone. People slow down to `QUIET` near a zombie that has not noticed them, and `quietly` in `combat.mjs` decides between a gun and a melee weapon.
- Going indoors: `building` in `worker.mjs` says which building each person is in, once a tick. `s.inside` is the count for each building. `s.loose` lists anyone who has died indoors and is up again, and `shutIn` in `combat.mjs` fights it out.
- Food and water: `fed` in `economy.mjs` turns the time of the next meal into a bar. `starve` in `town.mjs` takes health once it is empty, and `fetchMeals` sends free people to where there is some.
- A bitten person who gets home among others hides it with a chance of `HIDES`, unless somebody in their group was within `WITNESS` metres of the bite (`witnessed` in `combat.mjs`). `care.hidden` means nobody is looking after them, so use `unwell` to ask whether somebody is out of action. From `SICKLY` health down, every ten points lost gives anyone with them a chance of `NOTICES` to see it. The player can also tell them (`check`).
- Zombies see as far as `levels[].sight` ahead, or 6 m all round. They move at `RUN` with someone in sight and `SHAMBLE` otherwise, and go on to where they last saw someone. After dark, just over half their wandering leads to a base (`beckon`).
- `mindset.mjs` is what the village has learned from its fights. `s.mind` holds the chance of standing `alone` and `together`. `mourn` is called when somebody armed is killed, and `win` when a zombie is beaten in the open.
- `combat.mjs` holds bites, blows, shots and sieges, and `kit.mjs` what each survivor carries. A kit lives on the crew record, so stock totals leave it out.
- A job that is interrupted keeps its progress, materials and cargo. If the builder of a wall has been chased off, a free person at the gate takes over (`handOver`).
- `town.mjs`, `rules.mjs`, `economy.mjs`, `catalog.mjs` and `chronicle.mjs` hold the settlement: jobs, stores, studies, power, routes and families. Goods live in buildings. The town totals are worked out from them, so never spend from the totals.
- `sim.mjs`, `combat.mjs` and `behaviour.mjs` keep whoever is out of doors in short arrays, and look people up by the square they are in, so that 200 survivors and 400 zombies cost about as much as 36 and 300 used to. `about` in `behaviour.mjs` remembers what each person can see for a few ticks, and `stir` forgets it.
- A new village starts with everyone near the chapel and no zombie within 55 m of them (`SAFE_START`).

## Balance

The numbers were set by playing villages automatically, in different ways: a careful player who gives three orders every 20 seconds, works outside by day and mends walls before dark, a careless one who gives an order a minute and never looks at the walls, and one who stops after five minutes. These are the results to keep to after a change, over ten days:

| Level | Careful | Careless | Stops after five minutes |
| --- | --- | --- | --- |
| Easy | Nobody lost, 10 to 15 people | About ten lost, one village in three falls | Gone on day 6 or 7 |
| Normal | One to three lost, 11 to 20 people | Gone between days 6 and 8 | Gone on day 2 to 4 |
| Hard | About 20 lost and as many joined. Half the villages of a good player are still there | Gone between days 3 and 5 | Gone on day 2 or 3 |

Every level should have its first walls up within two minutes, and nobody should go hungry while the farm is worked. Somebody armed should die alone now and then, or the mindset has nothing to learn from.

Nobody sets out on an errand of their own accord after dark (`late` in `town.mjs`). It was the couriers and gatherers of the small hours that most villages lost.

- `levels` in `economy.mjs` sets the numbers for each difficulty: how many zombies, how far they see, how quickly they return by day (`gap`) and after dark (`dusk`), and how many people start armed.
- A job's worth is judged by the seconds of work it saves. No recipe should cost more than gathering the same goods by hand, and each rank should beat the one below it.
- Standing alone has to be worth it. One person with a club should beat one zombie, and come away unhurt about seven times in ten. People leave when about two more bites would kill them (`bite` in `behaviour.mjs`). Without that rule deaths double.
- A last stand should be a gamble. With six zombies all round them, two people with clubs should beat most of them and lose somebody about half the time. Bare hands hardly ever save anyone on their own.
- `finds` in `economy.mjs` is what each kind of building holds. `loot` scales it by size, by whether zombies are inside, and by `s.salt`, which differs for each village.

- More people draw more zombies: `populationLimit` adds to each level's number for every survivor past the first few, up to `ZOMBIES`.
- With a few armed people inside, a ring of timber walls in the open field should hold through the first nights on any level, just as a house with a barricade does. Each strength should last about twice as long as the one below.
- `horde.mjs` has the kinds of zombie, the day each turns up and how common it gets. A new kind should be noticed, and never be a wall.
- `weather.mjs` works out the sky from the hour and `s.salt`, so nothing about it is saved. It changes how far zombies see and hear, and how far people notice them.
- `CALL` in `sim.mjs` is how far off a base draws wandering zombies after dark. Without it every zombie on the map ends up in the village.

## Messages from the village

A headset draws a frame every 14 ms, so what crosses to the page stays small.

- Positions come every tick in two buffers that the page hands back to be filled again. The fourth number is what each one is doing: -1 is dead, and below that is somebody indoors, who is drawn only when the roof is off.
- The full state `s` comes a few times a second, and at once after an order or an event.
- `events` lists the blows, shots and bites since the last picture, for sound. `arms` says who is carrying what, and comes only when that changes.
- A save is a finished JSON string, made in the worker every 12 seconds, when asked, and when play stops. In a headset the page writes it to storage after the picture has been drawn.

## Menus

`management.mjs` (the settlement) and `screens.mjs` (title, saves, options, help) describe each menu as plain rows, defined in `rows.mjs`. `panel.mjs` draws them on the page and `hologram.mjs` paints them on glass, so both always offer the same controls. `advice.mjs` works out the warnings and the next step. `glyphs.mjs` holds every icon once.

The five tabs along the top of the settlement pages are the `tabs` list in `management.mjs`. A tab starts its page afresh, so Back is never more than one press from Home.

To add a menu, add a `case` that fills in rows. `tests/menus.mjs` will find it, press everything on it and check that the village accepts the orders.

## In the headset

- `xr.mjs` places the menu, the sign beyond the map's far edge, the name tag and the watch. The menu sits 1 m away, or 0.45 m with **Within reach**. Both follow Meta's guidance, which advises against 0.5 to 0.8 m. It lowers the map whenever the map would cover the menu. Picking up the map with a menu open takes the menu along, and from then on both stay where the player puts them.
- `laser.mjs` turns a hand into a dot. One intersection serves the dot, the highlight, the trigger, touch and holding still.
- A held-still dot opens a building only after the hand itself has moved. A tap on a roof counts when the finger lifts straight off, so reaching in to grab the map opens nothing.
- `controls.mjs` reads controllers and bare hands. `as` in it swaps the sticks and buttons for a left-handed player, and `swapped` in `screens.mjs` swaps their names on the help pages. `hands.mjs` draws the gloves and tells a fist from a pointing hand by the index finger.
- `quality.mjs` watches frame times. When more than one in ten is late it raises foveation, then lowers the viewport scale. It climbs back slowly, and remembers a lighter starting point for next time.
- **Enter VR** starts an `immersive-vr` session with the hellscape (`habitat.mjs`, three draws). **Enter AR** starts an `immersive-ar` one with the player's own room, and there the two can be swapped at any time. Phones are not offered AR, because they have nothing to point with.
- `landmarks.mjs` draws the purpose-built place for each kind of work. `landmarks` in `board.mjs` hides the old house and keeps its shape for pointing at.
- `stations.mjs` draws what stands inside when the roof is off: one model for every workstation, by its name in `catalog.mjs`. A new workstation needs one there too, and `tests/catalogue.mjs` checks that it has.
- `tell` in `town.mjs` carries out the orders from the Y menu, whose pages are `quick` and `orders` in `management.mjs`. A page returns `lit`, the people `marks.follow` lights up.
- `badge` in `marks.mjs` picks the one badge shown over each person. `paintFeed` in `hologram.mjs` draws the alerts stacked over the map sign, from `warnings` in `advice.mjs`.
- `tips.mjs` is the one table of what everything is. `showTip` in `xr.mjs` and `hints.mjs` on the page both read it.
- `brush.mjs` puts pieces down in the open field. A mouse, a finger on a phone, a laser dot, a pinch and a fingertip on the table all go through its `hover`, `begin`, `move` and `end`. It is only on while the `field` page is open. `chooser` beside it answers to the same calls while the main settlement is being chosen (the `home` page), and `tool` in `main.mjs` says which of the two a press on the map goes to.
- `strike` in `board.mjs` finds cabins and signposts under a pointer. They are not in the grid that everything else is looked up in, because cabins come and go.
- `focus` in `controls.mjs` brings one part of the map in front of the player.
- After news from the village a headset does one of `chores` in `main.mjs` after each picture, so that no frame has to wait for all of them.
- In a headset `companion` in `main.mjs` finds the list to keep on the left, and `beside` in `management.mjs` draws it. `xr.mjs` paints the two as separate panes, each only when it changes. The resource bar is `paintBar` and the card at the wrist is `paintGlance`, both in `hologram.mjs`.
- Tones are `good`, `warn` and `bad` everywhere. A tone always comes with a word, an icon or a `!`.
- `marks.mjs` draws health, food and water, work, wall strength, the number of people in each building, and warning pulses. Walls are boxes shaped by the graphics card (`Blocks` in `board.mjs`), so putting them all up again takes about a millisecond.
- While a session is running, the hidden page is left alone.

## Milestones

`goals.mjs` has the list, what each one brings, and the story so far (`s.tale`). Everything is worked out from the saved state. Each milestone adds `HOPE` to the pace of all work, and the next step in `advice.mjs` leads on to them once nothing is urgent. Older saves are given whatever they have already reached, without the gifts.

## Stores

`stores.mjs` works out what there is of everything, where it is, how long it will last, what each place needs and what it can spare. The couriers and the menus both read from it, so they always agree.

## The 2D map

If the browser cannot start WebGL 2, `flat.mjs` draws the same village on a 2D canvas, with the same menus and saves. Add `?map=2d` to the address to force it. The 2D map cannot enter VR.

## Sound

`synth.mjs` makes a bank of short sounds in a worker after the first press. `sound.mjs` mixes them, places them around the listener (round the head itself in a headset) and rings the chapel bell. What matters comes first: when too much is going on at once, footsteps give way to a scream. Voices and groans play only when the map is fully zoomed in. `music.mjs` puts the music together from a few soft notes as it goes, by the time of day and by how much trouble there is. Sound never changes the village.

`captions.mjs` turns the same events into words, whether or not the sound is on.

## Saves

Five slots, `alderwick-v4-1` to `-5`, keep their names and contents from earlier versions, and older saves still open. The worker packs each save with gzip (`pack.mjs`), to about a fifth of its size, as `z1:<time>:<base64>`. Copies saved as files are plain text. `alderwick-v4-index` holds a line about each for the load menu, and is rebuilt whenever it is missing or out of date. `alderwick-prefs` holds options. Keep the order of workplaces and recipes in `catalog.mjs`, because saves refer to them by number.

## Checks

- `npm test` runs the village, the menus, pointing, hands, saves and picture control in Node 22 or later.
- `npm run browser` needs `npm run bundle` and `npx playwright install chromium` first. It plays the real page on several screen sizes, listens to the sound mix, and plays through a pretend Quest 3 in Meta's emulator with controllers, bare hands and passthrough.

The emulator checks that everything can be reached and pressed. It cannot show how a real headset feels, how well it tracks, or its true frame rate.
