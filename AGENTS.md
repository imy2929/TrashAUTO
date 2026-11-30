# オート・スカベンジャー (Auto Scavenger)

片付け×自動化の3Dシミュレーション。超巨大なゴミ山に紛れた宝物（妹のおばあちゃんの形見の指輪）を取り戻すとクリア。
その後ゴミ山を爆破して ED（オリジナル曲）を流しながら退勤する。1人用、server.js なし。

## Design principles (owner feedback, 2026-11-29)
- The player decides where every device stands and what it carries where. Never go back to fixed slots or automatic wiring;
  only the auto carrier's "sorted automatically" destination chooses by itself, and that is optional.
- Mountains must look huge next to the player; the mega mountain is the landmark on the horizon.
- A new game opens with the story (five pictures: the sister's ring ends up in a garbage truck) and a fly-over. Keep both skippable.
- Mountains open in three steps and closed ones are not shown at all: 1 mountain at the start; clearing it (<= 5% left) shows 3 more;
  clearing those shows the rest (stage 3), which also brings oil junk, the refinery and the production line.
- The conveyor belt is offered only after the first robo vac. Late game should grow in line complexity (Factorio-like), not just in numbers.
- Drones are autonomous (owner, 2026-11-30): never give them a destination; they find waiting items and machines with room by themselves.
- Junk launchers and sorting hoppers (plain and advanced, plain and long-range) cannot be moved once placed (SPEC `anchored`); they can still be removed.
- Owner's balance (2026-11-30): plain launcher reaches 30 m (about one mountain), the long-range one anything. Used robo vac holds 4,
  super robo vac 48 at twice the speed. No battery. Oil cannot be held by hand; only the refinery makes oil cans; gear = silver block +
  oil can, circuit = copper block + plastic block + oil can, core = gear + circuit. Gears / circuits pay for super jet boots, the big
  vacuum pack, the advanced hopper, the big crane and the long-range launcher.
- Oil is never stocked (owner, 2026-11-30): depots do not take oil cans, spilled / credited oil is lost, the furnace yields no oil.
  Surplus oil goes to the oil disposal plant (`disposer`: oil cans only, never oil junk; holds 10, one per 0.1 s, drone tier last).
  Up to 10 refineries.
  Assemblers also make molotovs from 2 oil cans; depots stock them in slot 6; R (or the 🔥 touch button) throws one at the nearest
  open mountain within 14 m and blows 30 items away (`throwMolotov`, a small blast without materials).
- Robo vacs move on to the nearest open mountain by themselves when theirs runs out of what they collect.
- Throughput targets (owner, 2026-11-30), measured with one device over about 20 m: crane about 184 items/min; a launcher fed by a
  crane must keep up (volleys: `batch` 4, long-range 6, every 0.6 s); one drone about twice a crane (vcap 24, speed 20, `load` 0.025 s
  per item, about 384/min). Belts run at a quarter of the old speed (0.875 m/s, about 1.2 items/s).
- A clogged hopper shows a big pulsing red sign "油でつまった！油抽出機で吸い出そう！" (`.label.alarm`, kept inside the screen) and
  a one-time toast when it clogs.
- Prefer more kinds of devices and visible spectacle (belts, cranes, flying junk, blasts) over menus and numbers.

## Art direction
- Style line: chunky toy-diorama low poly, hand-painted flat colours with soft gradients, rounded bevels, warm golden-hour rim light, miniature junkyard
- Palette: #22303a asphalt teal-black, #f2a541 sunset amber, #f4ead2 cream, #c3ccd6 silver, #c8703a copper, #35b8ac plastic teal, #e5484d alarm red, #ffd166 highlight gold
- Material colour code (rules, never break): 銀 = cool grey #c3ccd6, 銅 = orange-brown #c8703a, プラスチック = teal #35b8ac
- Camera: isometric-style follow camera, about 52° down, damped, wheel / pinch zoom
- Light and mood: the workday moves from morning to golden hour as mountains are cleared; long soft shadows, warm haze
- Type: "Dela Gothic One" titles, "M PLUS Rounded 1c" body (Google Fonts, both have Japanese glyphs)
- Sound: 80s city-pop / synth-funk around 112 BPM; chunky plastic and metal clacks, soft rounded SFX, no harsh highs
- Junk items in the piles are deliberate procedural low-poly shapes (small repeated details, thousands of instances);
  characters, machines, stalls and set dressing are generated models finished in Blender (tools/finish_glb.py).

## Layout
- `index.html`, `css/style.css`
- `js/sim.js`: pure simulation (no three.js, also runs in node: `node tools/simtest.mjs`)
- `js/data.js`: constants, costs (`BUILDS`), device specs (`SPEC`), item types, world layout
- `js/i18n.js`: complete ja / en dictionaries (palcade.i18n.create)
- `js/world.js`: three.js scene, piles, device views, ghost / links, effects
- `js/ui.js`: HUD, build menu, device card, manage panel, story / pause / result; `js/audio.js`: Web Audio mixer
- `js/main.js`: boot, Palcade SDK, input, placing and wiring tools, opening, loop, save, ending
- `assets/` models, images, `assets/icons/` build-menu pictures, `assets/story1-5.jpg` opening pictures; `audio/` music and SFX
- `reference/` concept images and `tools/` Blender finishing and test scripts (not loaded by the game)

## World
- The camera looks north (-z). Factory floor (decomposers and furnaces only go here) in the south, the three dealer stalls north of it
  facing south with their hand-over rings beside them, the ten mountains north of the stalls, the mega mountain farthest north.
- A pile is a textured mound with junk instances on its surface. Its radius follows sqrt(remaining / n), so the cover stays even.

## Rules of the game (keep in sync with js/data.js and js/sim.js)
- Items contain 銀/銅/プラ in different amounts. A dealer extracts only their own material at 50%; processed materials go straight to stock.
  Decomposers (per material) extract their material at 100%. The omni furnace extracts everything.
- Devices are placed freely (build menu -> click the ground), can be moved for free (except anchored launchers and hoppers) and removed for a full refund.
- "Inlets" take junk in: dealers, decomposers, furnaces, carrier / drone pads, belt starts, hoppers, launchers. The player hands junk
  over by standing in an inlet's zone.
- Every mover has a destination (`to`) and a material filter chosen by the player. What an inlet accepts (`acc`) follows from the chain
  behind it (`refreshAccepts`), so junk never enters a route that cannot process it; junk left without a route is sold at dealer rate.
  - Carrier / auto carrier: pad -> destination. The auto carrier may also be set to sort every item by itself.
  - Drone (`stepDrone`, `to` is always AUTO): picks up from drone pads, hoppers and machine outputs (`obuf`) and delivers to consumers
    (dealers, decomposers, refinery, furnace, machines, depots) that take the item and have room, reserving room with `inc`. Machines without a
    destination keep their output for drones (`waitPickup`). Its filter only limits junk materials.
  - Belt: start -> end, wired by position (start on a hopper pulls from it; end on an inlet delivers to it). Priced by length.
  - Sorting hopper: takes anything; belts that start on it pull out the materials of their filter. A plain hopper also swallows oil but
    belts and drones cannot take oil out of it; 12 oil junk clog it (`clogged`, takes nothing). An oil extractor within 4.5 m (`d.src`)
    pulls the oil out into its own buffer; belts start on it (or drones pick it up). The advanced hopper (`hopper2`) passes oil on normally.
  - Crane: stands within reach (11 m; big crane 22 m, 20 per grab) of a mountain and of its destination. Junk launcher: 8-30 m;
    long-range launcher: unlimited. Use `isCrane` / `isCannon` / `isHopper` from data.js for kind checks.
  - Robo vac: one mountain, filter, destination; moves on by itself when the mountain runs out (`retarget`). Omni vac: bigger, same behaviour.
  - Blasting drum: removes 160 items of a mountain without giving materials. Jet boots, vacuum and turbo are upgrades.
- Stages (`sim.stage`): 1 = mountain 1 only; 2 = mountains 2-4 (grp 1); 3 = mountains 5-10 (grp 2). Locked mountains are invisible, have no
  collision and block building on their footprint (`why_locked`). Clearing a mountain pays a bonus.
- Stock `sim.mats` has 8 slots: silver, copper, plastic, oil (always 0; #c9a227 amber is still the oil colour), then goods (gear, circuit, molotov, core). Item categories (`NC`=12): 0-3 junk by main
  material, 4-7 goods, 8-11 blocks. `acc` of every inlet is per category; the player and collectors only pick oil junk once something accepts it.
- Production line (stage 3, floor only): Press (4 junk -> silver, plastic or copper block; recipe order [0, 2, 1] keeps old saves), Refinery (`decL`, a machine: oil junk -> oil can; model recoloured
  amber), Assembler (gear / circuit / core / molotov), Depot (goods -> stock), Oil disposal plant (anywhere, not only on the floor). Presses and assemblers hand results to their destination
  (`to`) within 18 m. Goods pay for omni vac, furnace and turbo (`BUILDS` costs 4-7). A belt that mixes items can deadlock a machine: that is intended.
- The treasure is deep in mountain 10. Picked by hand / vacuum: found at once. Picked by a machine: a dealer notices and brings it
  (also after 30 s in transit, so it cannot get lost).

## Notes for later work
- `node tools/simtest.mjs --units` checks belts, hoppers, launchers, drones, blasting, save / load, the unlock stages, oil, drones, anchored devices, robo vac moves and the production line;
  without flags a bot plays the whole game, now with a drone-served line (2 presses, 2 refineries, 2 assemblers, depot) and super robo vacs
  and up to 3 disposal plants (about 50 min; `--lazy`, never rearranging, about 64 min). `--late` logs the late-game devices. Run both after changing rules or costs.
- Models: sources are Palcade assets; finished with `blender -b --python tools/finish_glb.py -- in.glb out.glb` (AO + convex edge bake into base colour,
  1K JPEG textures, double sided; `--rigged` keeps skeleton and clips and only resizes textures). `MODELS` in js/world.js turns each
  model with `yaw` so its front faces +Z (crane 0, launcher PI, most Tripo props -PI/2, carrier PI/2).
- Piles are one InstancedMesh per mountain and item type (culled per mountain, fewer instances when far); removed items are zero-scaled;
  `layout(M)` lays the remaining ones out again when the pile has shrunk by more than about 1.4%.
- Reservations for items on their way are per category (`incC`, `reserve` / `unreserve` in sim.js). Never go back to one shared
  counter: it let one input block the others and stopped circuits (three inputs) from being made.
- Save format `v: 4` (8 stock slots, upgrades bt2 / pk2, devices with positions, filters, recipes and destinations by index). Older saves are ignored.
- The oil extractor and the disposal plant have no models of their own (generation credits were 0): tinted press / furnace (`VARIANT` in world.js);
  big crane, long-range launcher and advanced hopper are tinted, scaled copies too.
- Overlays: `#confirm` (start over?) must stay above `#title` (z-index 30) and the pause menu; it has z-index 45.
- When the save format version changes, bump both `toSave` (`v`) in sim.js and the check in main.js (`data.v === ...`).
- Audio: master gain 1.9 into a limiter (Palcade measured the mix about 6 dB under -24 LUFS).
- `window.__game` test hooks exist only on 127.0.0.1 / localhost (preview harness). Key presses reach the game only after a real click in its frame.
- Ending: red button (east of the stalls) -> ten blasts -> walk west along z = 17.2 with credits -> result (scores.submit time, order asc; save removed; gameservice.finish).
- The ED song (audio/ending.mp3) is an original track; do not replace it with an existing song.
