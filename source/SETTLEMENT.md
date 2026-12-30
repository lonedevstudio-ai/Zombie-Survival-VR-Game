# Alderwick technical notes

The game is one self-contained HTML file with no network requests after it loads. To rebuild it and the handbook, run `npm install` and `npm run bundle` in this folder. Always rebuild the two together, because both read the same catalogue. Immersive sessions need HTTPS.

## How it fits together

The village runs in a worker. The page only draws and listens.

- `worker.mjs` owns the clock (100 ms a tick), care, arrivals and saves. `sim.mjs`, `layout.mjs` and `motion.mjs` move the crowd along the road graph.
- `behaviour.mjs` and `navigation.mjs` decide where survivors and zombies go. Survivors see 34 m. Someone on an errand goes round zombies, and runs only when one is within 6 m, or within 10 m and after them. At work outdoors that is 11 m and 22 m, and with nothing to do 20 m and 22 m. They run to a base they know or into the nearest house (`house`), whichever is better. Two armed survivors within 10 m of each other stand and fight while the odds are fair (`backedUp`). Armed people with nothing to do keep builders and each other company (`company`).
- Zombies see as far as `levels[].sight` ahead, or 6 m all round. They move at `RUN` with someone in sight and `SHAMBLE` otherwise, and go on to where they last saw someone. After dark, just over half their wandering leads to a base (`beckon`).
- `combat.mjs` holds bites, blows, shots and sieges, and `kit.mjs` what each survivor carries. A kit lives on the crew record, so stock totals leave it out.
- A job that is interrupted keeps its progress, materials and cargo. If the builder of a wall has been chased off, a free person at the gate takes over (`handOver`).
- `town.mjs`, `rules.mjs`, `economy.mjs`, `catalog.mjs` and `chronicle.mjs` hold the settlement: jobs, stores, studies, power, routes and families. Goods live in buildings. The town totals are worked out from them, so never spend from the totals.
- A new village starts with everyone near the chapel and no zombie within 55 m of them (`SAFE_START`).

## Balance

The numbers were set by playing hundreds of villages automatically, with a quick player, a slow one who gives three orders every 20 seconds, and one who never makes weapons. These are the results to keep to after a change:

| Slow player | First five days | Ten days |
| --- | --- | --- |
| Easy | Nobody lost, 12 people | Almost nobody lost, 16 people |
| Normal | Almost nobody lost, 17 people | About ten lost and 17 joined |
| Hard | Two or three lost, 19 people | About two villages in three fall |

A quick player should hold Hard for ten days. Without weapons, Normal should shrink to a handful in six days and Hard should fall. Every level should have its first walls up within two minutes, and nobody should go hungry while the farm is worked.

- `levels` in `economy.mjs` sets the numbers for each difficulty: how many zombies, how far they see, how quickly they return by day (`gap`) and after dark (`dusk`), and how many people start armed.
- A job's worth is judged by the seconds of work it saves. No recipe should cost more than gathering the same goods by hand, and each rank should beat the one below it.
- `finds` in `economy.mjs` is what each kind of building holds. `loot` scales it by size, by whether zombies are inside, and by `s.salt`, which differs for each village.

## Messages from the village

A headset draws a frame every 14 ms, so what crosses to the page stays small.

- Positions come every tick in two buffers that the page hands back to be filled again.
- The full state `s` comes a few times a second, and at once after an order or an event.
- `events` lists the blows, shots and bites since the last picture, for sound. `arms` says who is carrying what, and comes only when that changes.
- A save is a finished JSON string, made in the worker every 12 seconds, when asked, and when play stops. In a headset the page writes it to storage after the picture has been drawn.

## Menus

`management.mjs` (the settlement) and `screens.mjs` (title, saves, options, help) describe each menu as plain rows, defined in `rows.mjs`. `panel.mjs` draws them on the page and `hologram.mjs` paints them on glass, so both always offer the same controls. `advice.mjs` works out the warnings and the next step. `glyphs.mjs` holds every icon once.

To add a menu, add a `case` that fills in rows. `tests/menus.mjs` will find it, press everything on it and check that the village accepts the orders.

## In the headset

- `xr.mjs` places the menu, the sign beyond the map's far edge, the name tag and the watch. The menu sits 1 m away, or 0.45 m with **Within reach**. Both follow Meta's guidance, which advises against 0.5 to 0.8 m. It lowers the map whenever the map would cover the menu.
- `laser.mjs` turns a hand into a dot. One intersection serves the dot, the highlight, the trigger, touch and holding still.
- A held-still dot opens a building only after the hand itself has moved. A tap on a roof counts when the finger lifts straight off, so reaching in to grab the map opens nothing.
- `controls.mjs` reads controllers and bare hands. `hands.mjs` draws the gloves and tells a fist from a pointing hand by the index finger.
- `quality.mjs` watches frame times. When more than one in ten is late it raises foveation, then lowers the viewport scale. It climbs back slowly, and remembers a lighter starting point for next time.
- `habitat.mjs` is the moor, in three draws. `marks.mjs` draws health, work and warning pulses. Walls are boxes shaped by the graphics card (`Blocks` in `board.mjs`), so putting them all up again takes about a millisecond.
- While a session is running, the hidden page is left alone.

## The 2D map

If the browser cannot start WebGL 2, `flat.mjs` draws the same village on a 2D canvas, with the same menus and saves. Add `?map=2d` to the address to force it. The 2D map cannot enter VR.

## Sound

`synth.mjs` makes a bank of short sounds in a worker after the first press. `sound.mjs` mixes them, places them around the listener and rings the chapel bell. Voices and groans play only when the map is fully zoomed in. Sound never changes the village.

## Saves

Five slots, `alderwick-v4-1` to `-5`, keep their names and contents from earlier versions, and older saves still open. `alderwick-v4-index` holds a line about each for the load menu, and is rebuilt whenever it is missing or out of date. `alderwick-prefs` holds options. Keep the order of workplaces and recipes in `catalog.mjs`, because saves refer to them by number.

## Checks

- `npm test` runs the village, the menus, pointing, hands, saves and picture control in Node 22 or later.
- `npm run browser` needs `npm run bundle` and `npx playwright install chromium` first. It plays the real page on several screen sizes, listens to the sound mix, and plays through a pretend Quest 3 in Meta's emulator with controllers, bare hands and passthrough.

The emulator checks that everything can be reached and pressed. It cannot show how a real headset feels, how well it tracks, or its true frame rate.
